export const IpcChannels = {
    ping: 'desk-agent:ping',
    getConfigStatus: 'desk-agent:get-config-status',
    chatOnce: 'desk-agent:chat-once',
    startChatStream: 'desk-agent:start-chat-stream',
    cancelChatStream: 'desk-agent:cancel-chat-stream',
    delta: 'desk-agent:delta',
    done: 'desk-agent:done',
    error: 'desk-agent:error',
    openExternal: 'desk-agent:open-external',
    probeToolCall: 'desk-agent:probe-tool-call',
    runAgentTurn: 'desk-agent:run-agent-turn',
    cancelAgentTurn: 'desk-agent:cancel-agent-turn',
    agentTurnStatus: 'desk-agent:agent-turn-status',
    debugExecuteTool: 'desk-agent:debug-execute-tool'
} as const

export type PingResult = {
    ok: true
    message: 'pong'
    from: 'main'
    at: string
}

export type ConfigStatus = {
    hasApiKey: boolean
    baseUrl: string
    model: string
    envFileLoaded: boolean
}

export type ChatUsage = {
    promptTokens: number
    completionTokens: number
    totalTokens: number
}

export type ChatOnceSuccess = {
    ok: true
    content: string
    model: string
    finishReason: string | null
    usage: ChatUsage | null
}

export type ChatOnceFailure = {
    ok: false
    code:
    | 'MISSING_API_KEY'
    | 'UNAUTHORIZED'
    | 'INSUFFICIENT_BALANCE'
    | 'RATE_LIMITED'
    | 'BAD_REQUEST'
    | 'NETWORK_ERROR'
    | 'ABORTED'
    | 'UNKNOWN_ERROR'
    message: string
    status?: number
}

export type ChatOnceResult = ChatOnceSuccess | ChatOnceFailure

export type ChatStreamStartResult =
    | { ok: true; requestId: string; content: string }
    | ChatOnceFailure

export type ChatDeltaEvent = {
    requestId: string
    text: string
}

export type ChatDoneEvent = {
    requestId: string
    content: string
    finishReason: string | null
    usage: ChatUsage | null
}

export type ChatErrorEvent = {
    requestId: string
    code: ChatOnceFailure['code']
    message: string
    status?: number
}

export type ChatRole = 'system' | 'user' | 'assistant'

export type ChatMessage = {
    id: string
    role: ChatRole
    content: string
    toolTraces?: AgentToolTrace[]
}

export type ChatRequestMessage = {
    role: ChatRole
    content: string
}

export type ToolChoice = 'auto' | 'none'

export type ProbeToolCallInput = {
    userText: string
    toolChoice: ToolChoice
}

export type ObservedToolCall = {
    id: string
    name: string
    arguments: string
}

export type ProbeToolCallSuccess = {
    ok: true
    finishReason: string | null
    content: string | null
    toolCalls: ObservedToolCall[]
    requestJson: string
    responseJson: string
}

export type ProbeToolCallResult = ProbeToolCallSuccess | ChatOnceFailure

export type AgentTurnStatusEvent = {
    requestId: string
    phase: 'model' | 'tool' | 'final'
    text: string
    toolName?: string
}

export type AgentToolTrace = {
    id: string
    name: string
    arguments: string
    ok: boolean
    result: string
}

export type AgentTurnSuccess = {
    ok: true
    requestId: string
    content: string
    toolTraces: AgentToolTrace[]
    stoppedForLoop: boolean
}

export type AgentTurnResult = AgentTurnSuccess | ChatOnceFailure

export type DebugExecuteToolInput = {
    name: string
    arguments: string
}

export type DebugExecuteToolResult = {
    ok: boolean
    result: string
}

export type DeskAgentApi = {
    ping: () => Promise<PingResult>
    getConfigStatus: () => Promise<ConfigStatus>
    chatOnce: (userText: string) => Promise<ChatOnceResult>
    startChatStream: (messages: ChatRequestMessage[]) => Promise<ChatStreamStartResult>
    cancelChatStream: () => Promise<void>
    onChatDelta: (listener: (event: ChatDeltaEvent) => void) => () => void
    onChatDone: (listener: (event: ChatDoneEvent) => void) => () => void
    onChatError: (listener: (event: ChatErrorEvent) => void) => () => void
    openExternal: (url: string) => Promise<boolean>
    probeToolCall: (input: ProbeToolCallInput) => Promise<ProbeToolCallResult>
    runAgentTurn: (messages: ChatRequestMessage[]) => Promise<AgentTurnResult>
    cancelAgentTurn: () => Promise<void>
    onAgentTurnStatus: (listener: (event: AgentTurnStatusEvent) => void) => () => void
    debugExecuteTool: (input: DebugExecuteToolInput) => Promise<DebugExecuteToolResult>
}