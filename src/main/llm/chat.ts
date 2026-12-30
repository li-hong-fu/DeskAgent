import type { ChatOnceResult, ChatUsage } from '../../shared/ipc'
import type { DeepSeekEnv } from '../env'
import { hasApiKey } from '../env'
import { DESK_AGENT_SYSTEM_PROMPT } from './prompt'

type ChatCompletionResponse = {
    model?: string
    choices?: Array<{
        finish_reason?: string | null
        message?: {
            role?: string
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

function mapUsage(usage: ChatCompletionResponse['usage']): ChatUsage | null {
    if (!usage) return null

    return {
        promptTokens: usage.prompt_tokens ?? 0,
        completionTokens: usage.completion_tokens ?? 0,
        totalTokens: usage.total_tokens ?? 0
    }
}

function mapHttpError(status: number, apiMessage?: string): ChatOnceResult {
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

export async function chatOnce(env: DeepSeekEnv, userText: string): Promise<ChatOnceResult> {
    if (!hasApiKey(env.apiKey)) {
        return {
            ok: false,
            code: 'MISSING_API_KEY',
            message: '未配置 DEEPSEEK_API_KEY。请检查项目根目录的 .env 文件后重启应用。'
        }
    }

    const content = userText.trim()
    if (!content) {
        return {
            ok: false,
            code: 'BAD_REQUEST',
            message: '消息不能为空。'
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
                model: env.model,
                messages: [
                    {
                        role: 'system',
                        content: DESK_AGENT_SYSTEM_PROMPT
                    },
                    {
                        role: 'user',
                        content
                    }
                ],
                temperature: 0.7,
                thinking: { type: 'disabled' },
                stream: false
            })
        })

        const data = (await response.json()) as ChatCompletionResponse

        if (!response.ok) {
            return mapHttpError(response.status, data.error?.message)
        }

        const reply = data.choices?.[0]?.message?.content?.trim()
        if (!reply) {
            return {
                ok: false,
                code: 'UNKNOWN_ERROR',
                message: '模型已返回结果，但没有可用的文本内容。'
            }
        }

        return {
            ok: true,
            content: reply,
            model: data.model ?? env.model,
            finishReason: data.choices?.[0]?.finish_reason ?? null,
            usage: mapUsage(data.usage)
        }

    } catch (error) {
        const detail = error instanceof Error ? error.message : String(error)
        return {
            ok: false,
            code: 'NETWORK_ERROR',
            message: `网络错误：无法连接 DeepSeek。${detail}`
        }
    }
}