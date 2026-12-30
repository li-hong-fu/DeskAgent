import type { ChatOnceFailure } from '../../shared/ipc'
import type { DeepSeekEnv } from '../env'
import { hasApiKey } from '../env'

export type LlmToolCall = {
    id: string
    type: 'function'
    function: {
        name: string
        arguments: string
    }
}

export type LlmMessage =
    | {
        role: 'system' | 'user' | 'assistant'
        content: string
        tool_calls?: LlmToolCall[]
    }
    | {
        role: 'tool'
        tool_call_id: string
        content: string
    }

export type CompleteSuccess = {
    ok: true
    finishReason: string | null
    message: {
        role: 'assistant'
        content: string
        tool_calls: LlmToolCall[]
    }
}

export type CompleteResult = CompleteSuccess | ChatOnceFailure

type CompleteResponse = {
    choices?: Array<{
        finish_reason?: string | null
        message?: {
            content?: string | null
            tool_calls?: Array<{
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

export async function completeChat(
    env: DeepSeekEnv,
    body: Record<string, unknown>,
    signal?: AbortSignal
): Promise<CompleteResult> {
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
            body: JSON.stringify(body),
            signal
        })

        const data = (await response.json()) as CompleteResponse

        if (!response.ok) {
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
                message: data.error?.message
                    ? `DeepSeek 请求失败（HTTP ${response.status}）：${data.error.message}`
                    : `DeepSeek 请求失败（HTTP ${response.status}）。`
            }
        }

        const toolCalls: LlmToolCall[] = (data.choices?.[0]?.message?.tool_calls ?? [])
            .filter((item) => item.id && item.function?.name)
            .map((item) => ({
                id: item.id as string,
                type: 'function',
                function: {
                    name: item.function?.name as string,
                    arguments: item.function?.arguments ?? ''
                }
            }))

        return {
            ok: true,
            finishReason: data.choices?.[0]?.finish_reason ?? null,
            message: {
                role: 'assistant',
                content: data.choices?.[0]?.message?.content ?? '',
                tool_calls: toolCalls
            }
        }
    } catch (error) {
        if (signal?.aborted) {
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