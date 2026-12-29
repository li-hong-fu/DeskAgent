import type {
    ChatDoneEvent,
    ChatOnceFailure,
    ChatRequestMessage,
    ChatStreamStartResult,
    ChatUsage
} from '../../shared/ipc'
import type { DeepSeekEnv } from '../env'
import { hasApiKey } from '../env'
import { DESK_AGENT_SYSTEM_PROMPT } from './prompt'

type StreamChunk = {
    choices?: Array<{
        finish_reason?: string | null
        delta?: {
            content?: string | null
        }
    }>
    usage?: {
        prompt_tokens?: number
        completion_tokens?: number
        total_tokens?: number
    }
    error?: {
        message?: string
    }
}

type StreamHandlers = {
    onStart: (requestId: string) => void
    onDelta: (text: string) => void
    onDone: (event: Omit<ChatDoneEvent, 'requestId'>) => void
    onError: (error: ChatOnceFailure) => void
}

function mapUsage(usage: StreamChunk['usage']): ChatUsage | null {
    if (!usage) return null

    return {
        promptTokens: usage.prompt_tokens ?? 0,
        completionTokens: usage.completion_tokens ?? 0,
        totalTokens: usage.total_tokens ?? 0
    }
}

function mapHttpError(status: number, apiMessage?: string): ChatOnceFailure {
    if (status === 401) {
        return {
            ok: false,
            code: 'UNAUTHORIZED',
            status,
            message: '认证失败：API Key 无效或已删除。请检查 .env 中的 DEEPSEEK_API_KEY。'
        }
    }

    if (status === 402) {
        return {
            ok: false,
            code: 'INSUFFICIENT_BALANCE',
            status,
            message: '余额不足：请前往 DeepSeek 开放平台充值后再试。'
        }
    }

    if (status === 429) {
        return {
            ok: false,
            code: 'RATE_LIMITED',
            status,
            message: '请求过于频繁：请稍后再试。'
        }
    }

    if (status === 400 || status === 422) {
        return {
            ok: false,
            code: 'BAD_REQUEST',
            status,
            message: apiMessage
                ? `请求参数错误：${apiMessage}`
                : '请求参数错误：请检查 model、messages 等字段。'
        }
    }

    return {
        ok: false,
        code: 'UNKNOWN_ERROR',
        status,
        message: apiMessage
            ? `DeepSeek 请求失败（HTTP ${status}）：${apiMessage}`
            : `DeepSeek 请求失败（HTTP ${status}）。`
    }
}

function createRequestId(): string {
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export async function chatStream(
    env: DeepSeekEnv,
    messages: ChatRequestMessage[],
    signal: AbortSignal,
    handlers: StreamHandlers
): Promise<ChatStreamStartResult> {
    if (!hasApiKey(env.apiKey)) {
        const error: ChatOnceFailure = {
            ok: false,
            code: 'MISSING_API_KEY',
            message: '未配置 DEEPSEEK_API_KEY。请检查项目根目录的 .env 文件后重启应用。'
        }
        handlers.onError(error)
        return error
    }


    if (!Array.isArray(messages) || messages.length === 0) {
        const error: ChatOnceFailure = {
            ok: false,
            code: 'BAD_REQUEST',
            message: '消息不能为空。'
        }
        handlers.onError(error)
        return error
    }

    const requestId = createRequestId()
    handlers.onStart(requestId)
    const url = `${env.baseUrl.replace(/\/$/, '')}/chat/completions`
    const timeoutController = new AbortController()
    const timer = setTimeout(() => timeoutController.abort(), 45_000)
    const requestSignal = AbortSignal.any([signal, timeoutController.signal])

    try {
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${env.apiKey}`
            },
            body: JSON.stringify({
                model: env.model,
                messages: [
                    {
                        role: 'system',
                        content: DESK_AGENT_SYSTEM_PROMPT
                    },
                    ...messages
                ],
                temperature: 0.7,
                thinking: { type: 'disabled' },
                stream: true
            }),
            signal: requestSignal
        })

        if (!response.ok) {
            let apiMessage: string | undefined
            try {
                const data = (await response.json()) as StreamChunk
                apiMessage = data.error?.message
            } catch {
                apiMessage = undefined
            }

            const error = mapHttpError(response.status, apiMessage)
            handlers.onError(error)
            return error
        }

        if (!response.body) {
            const error: ChatOnceFailure = {
                ok: false,
                code: 'UNKNOWN_ERROR',
                message: 'DeepSeek 已响应，但没有返回可读的流。'
            }
            handlers.onError(error)
            return error
        }

        const reader = response.body.getReader()
        const decoder = new TextDecoder('utf-8')
        let buffer = ''
        let fullText = ''
        let finishReason: string | null = null
        let usage: ChatUsage | null = null

        while (true) {
            const { done, value } = await reader.read()
            if (done) break

            buffer += decoder.decode(value, { stream: true })
            const lines = buffer.split(/\r?\n/)
            buffer = lines.pop() ?? ''

            for (const rawLine of lines) {
                const line = rawLine.trim()
                if (!line.startsWith('data:')) continue

                const payload = line.slice(5).trim()
                if (!payload) continue

                if (payload === '[DONE]') {
                    handlers.onDone({
                        content: fullText,
                        finishReason,
                        usage
                    })
                    return { ok: true, requestId, content: fullText }
                }

                let chunk: StreamChunk
                try {
                    chunk = JSON.parse(payload) as StreamChunk
                } catch {
                    continue
                }

                const deltaText = chunk.choices?.[0]?.delta?.content ?? ''
                if (deltaText) {
                    fullText += deltaText
                    handlers.onDelta(deltaText)
                }

                if (chunk.choices?.[0]?.finish_reason) {
                    finishReason = chunk.choices[0].finish_reason ?? null
                }

                if (chunk.usage) {
                    usage = mapUsage(chunk.usage)
                }
            }
        }

        handlers.onDone({
            content: fullText,
            finishReason,
            usage
        })
        return { ok: true, requestId, content: fullText }
    } catch (error) {
        if (!signal.aborted && timeoutController.signal.aborted) {
            const timeoutError: ChatOnceFailure = {
                ok: false,
                code: 'NETWORK_ERROR',
                message: '请求超时：DeepSeek 在 45 秒内没有完成响应。'
            }
            handlers.onError(timeoutError)
            return timeoutError
        }

        if (signal.aborted || (error instanceof Error && error.name === 'AbortError')) {
            const aborted: ChatOnceFailure = {
                ok: false,
                code: 'ABORTED',
                message: '已取消本次流式请求。'
            }
            handlers.onError(aborted)
            return aborted
        }

        const detail = error instanceof Error ? error.message : String(error)
        const networkError: ChatOnceFailure = {
            ok: false,
            code: 'NETWORK_ERROR',
            message: `网络错误：无法连接 DeepSeek。${detail}`
        }
        handlers.onError(networkError)
        return networkError
    } finally {
        clearTimeout(timer)
    }
}