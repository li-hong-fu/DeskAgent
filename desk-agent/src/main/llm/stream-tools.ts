import type { ChatOnceFailure } from '../../shared/ipc'
import type { DeepSeekEnv } from '../env'
import { hasApiKey } from '../env'
import type { LlmMessage, LlmToolCall } from './complete'

export type StreamToolsSuccess = {
    ok: true
    content: string
    toolCalls: LlmToolCall[]
    finishReason: string | null
}

export type StreamToolsResult = StreamToolsSuccess | ChatOnceFailure

type StreamChunk = {
    choices?: Array<{
        finish_reason?: string | null
        delta?: {
            content?: string | null
            tool_calls?: Array<{
                index?: number
                id?: string
                type?: string
                function?: {
                    name?: string
                    arguments?: string
                }
            }>
        }
    }>
    error?: {
        message?: string
    }
}

type ToolCallDraft = {
    id: string
    name: string
    arguments: string
}

export async function completeChatStream(
    env: DeepSeekEnv,
    body: Record<string, unknown>,
    signal: AbortSignal,
    onTextDelta: (text: string) => void
): Promise<StreamToolsResult> {
    if (!hasApiKey(env.apiKey)) {
        return {
            ok: false,
            code: 'MISSING_API_KEY',
            message: '未配置 DEEPSEEK_API_KEY。请检查项目根目录的 .env 文件后重启应用。'
        }
    }

    const url = `${env.baseUrl.replace(/\/$/, '')}/chat/completions`

    try {
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${env.apiKey}`
            },
            body: JSON.stringify({
                ...body,
                stream: true
            }),
            signal
        })

        if (!response.ok) {
            let apiMessage: string | undefined
            try {
                const data = (await response.json()) as StreamChunk
                apiMessage = data.error?.message
            } catch {
                apiMessage = undefined
            }

            if (response.status === 401) {
                return {
                    ok: false,
                    code: 'UNAUTHORIZED',
                    status: 401,
                    message: '认证失败：API Key 无效或已删除。请检查 .env 中的 DEEPSEEK_API_KEY。'
                }
            }

            if (response.status === 402) {
                return {
                    ok: false,
                    code: 'INSUFFICIENT_BALANCE',
                    status: 402,
                    message: '余额不足：请前往 DeepSeek 开放平台充值后再试。'
                }
            }

            return {
                ok: false,
                code: 'UNKNOWN_ERROR',
                status: response.status,
                message: apiMessage
                    ? `DeepSeek 请求失败（HTTP ${response.status}）：${apiMessage}`
                    : `DeepSeek 请求失败（HTTP ${response.status}）。`
            }
        }

        if (!response.body) {
            return {
                ok: false,
                code: 'UNKNOWN_ERROR',
                message: 'DeepSeek 已响应，但没有返回可读的流。'
            }
        }

        const reader = response.body.getReader()
        const decoder = new TextDecoder('utf-8')
        let buffer = ''
        let content = ''
        let finishReason: string | null = null
        const drafts = new Map<number, ToolCallDraft>()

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
                if (!payload || payload === '[DONE]') continue

                let chunk: StreamChunk
                try {
                    chunk = JSON.parse(payload) as StreamChunk
                } catch {
                    continue
                }

                const deltaText = chunk.choices?.[0]?.delta?.content ?? ''
                if (deltaText) {
                    content += deltaText
                    onTextDelta(deltaText)
                }

                for (const item of chunk.choices?.[0]?.delta?.tool_calls ?? []) {
                    const index = item.index ?? 0
                    const current = drafts.get(index) ?? { id: '', name: '', arguments: '' }
                    if (item.id) current.id = item.id
                    if (item.function?.name) current.name += item.function.name
                    if (item.function?.arguments) current.arguments += item.function.arguments
                    drafts.set(index, current)
                }

                if (chunk.choices?.[0]?.finish_reason) {
                    finishReason = chunk.choices[0].finish_reason ?? null
                }
            }
        }

        const toolCalls: LlmToolCall[] = [...drafts.entries()]
            .sort((a, b) => a[0] - b[0])
            .map(([, draft]) => draft)
            .filter((draft) => draft.id && draft.name)
            .map((draft) => ({
                id: draft.id,
                type: 'function',
                function: {
                    name: draft.name,
                    arguments: draft.arguments
                }
            }))

        return {
            ok: true,
            content,
            toolCalls,
            finishReason
        }
    } catch (error) {
        if (signal.aborted || (error instanceof Error && error.name === 'AbortError')) {
            return {
                ok: false,
                code: 'ABORTED',
                message: '已停止生成。'
            }
        }

        const detail = error instanceof Error ? error.message : String(error)
        return {
            ok: false,
            code: 'NETWORK_ERROR',
            message: `网络错误：无法连接 DeepSeek。${detail}`
        }
    }
}

export type { LlmMessage }