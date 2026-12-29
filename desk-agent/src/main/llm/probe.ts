import type {
    ObservedToolCall,
    ProbeToolCallResult,
    ToolChoice
} from '../../shared/ipc'
import type { DeepSeekEnv } from '../env'
import { hasApiKey } from '../env'
import { DESK_AGENT_SYSTEM_PROMPT } from './prompt'
import { GET_CURRENT_TIME_TOOL } from './tools'

type ProbeResponse = {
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

function redactRequestForLog(body: unknown): string {
    return JSON.stringify(body, null, 2)
}

export async function probeToolCall(
    env: DeepSeekEnv,
    userText: string,
    toolChoice: ToolChoice
): Promise<ProbeToolCallResult> {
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

    const requestBody = {
        model: env.model,
        messages: [
            {
                role: 'system',
                content: `${DESK_AGENT_SYSTEM_PROMPT}

如果用户询问当前时间，并且工具可用，请调用 get_current_time，不要猜测。`
            },
            {
                role: 'user',
                content
            }
        ],
        tools: [GET_CURRENT_TIME_TOOL],
        tool_choice: toolChoice,
        thinking: { type: 'disabled' },
        stream: false
    }

    const url = `${env.baseUrl.replace(/\/$/, '')}/chat/completions`

    console.log('[desk-agent] probe request JSON:')
    console.log(redactRequestForLog(requestBody))

    try {
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${env.apiKey}`
            },
            body: JSON.stringify(requestBody)
        })

        const data = (await response.json()) as ProbeResponse
        const responseJson = JSON.stringify(data, null, 2)

        console.log('[desk-agent] probe response JSON:')
        console.log(responseJson)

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

        const toolCalls: ObservedToolCall[] = (data.choices?.[0]?.message?.tool_calls ?? [])
            .filter((item) => item.id && item.function?.name)
            .map((item) => ({
                id: item.id as string,
                name: item.function?.name as string,
                arguments: item.function?.arguments ?? ''
            }))

        return {
            ok: true,
            finishReason: data.choices?.[0]?.finish_reason ?? null,
            content: data.choices?.[0]?.message?.content ?? null,
            toolCalls,
            requestJson: redactRequestForLog(requestBody),
            responseJson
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