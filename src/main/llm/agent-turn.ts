import type {
    AgentToolTrace,
    AgentTurnResult,
    AgentTurnStatusEvent,
    ChatRequestMessage
} from '../../shared/ipc'
import type { DeepSeekEnv } from '../env'
import { completeChat, type LlmMessage } from './complete'
import { executeToolCall } from './execute'
import { DESK_AGENT_SYSTEM_PROMPT } from './prompt'
import { listToolDefinitions } from './tools'

type StatusSink = (event: Omit<AgentTurnStatusEvent, 'requestId'>) => void

function createRequestId(): string {
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export async function runSingleToolTurn(
    env: DeepSeekEnv,
    history: ChatRequestMessage[],
    signal: AbortSignal,
    onStatus: StatusSink
): Promise<AgentTurnResult> {
    const requestId = createRequestId()

    if (!Array.isArray(history) || history.length === 0) {
        return {
            ok: false,
            code: 'BAD_REQUEST',
            message: '消息格式错误：至少需要一条有效的 user / assistant 消息。'
        }
    }

    const messages: LlmMessage[] = [
        { role: 'system', content: DESK_AGENT_SYSTEM_PROMPT },
        ...history.map((item) => ({
            role: item.role,
            content: item.content
        }))
    ]

    const tools = listToolDefinitions()

    onStatus({ phase: 'model', text: '正在请求模型…' })

    const first = await completeChat(
        env,
        {
            model: env.model,
            messages,
            tools,
            tool_choice: 'auto',
            thinking: { type: 'disabled' },
            stream: false
        },
        signal
    )

    if (!first.ok) return first

    if (first.message.tool_calls.length === 0) {
        return {
            ok: true,
            requestId,
            content: first.message.content || '（模型没有返回文本）',
            toolTraces: [],
            stoppedForLoop: false
        }
    }

    messages.push({
        role: 'assistant',
        content: first.message.content,
        tool_calls: first.message.tool_calls
    })

    const toolTraces: AgentToolTrace[] = []

    for (const call of first.message.tool_calls) {
        onStatus({
            phase: 'tool',
            text: `正在调用 ${call.function.name}`,
            toolName: call.function.name
        })

        const executed = await executeToolCall(call.function.name, call.function.arguments)
        toolTraces.push({
            id: call.id,
            name: call.function.name,
            arguments: call.function.arguments,
            ok: executed.ok,
            result: executed.result
        })

        messages.push({
            role: 'tool',
            tool_call_id: call.id,
            content: executed.result
        })
    }

    onStatus({ phase: 'final', text: '正在根据工具结果生成回答…' })

    const second = await completeChat(
        env,
        {
            model: env.model,
            messages,
            tools,
            tool_choice: 'auto',
            thinking: { type: 'disabled' },
            stream: false
        },
        signal
    )

    if (!second.ok) return second

    if (second.message.tool_calls.length > 0) {
        const names = second.message.tool_calls.map((item) => item.function.name).join(', ')
        return {
            ok: true,
            requestId,
            content:
                second.message.content ||
                `工具已执行，但模型还想继续调用：${names}。连续多步循环将在第 10 章实现。`,
            toolTraces,
            stoppedForLoop: true
        }
    }

    return {
        ok: true,
        requestId,
        content: second.message.content || '（模型没有返回文本）',
        toolTraces,
        stoppedForLoop: false
    }
}