export const IpcChannels = {
    ping: 'desk-agent:ping',
    getConfigStatus: 'desk-agent:get-config-status',
    chatOnce: 'desk-agent:chat-once'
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
    | 'UNKNOWN_ERROR'
    message: string
    status?: number
}

export type ChatOnceResult = ChatOnceSuccess | ChatOnceFailure

export type DeskAgentApi = {
    ping: () => Promise<PingResult>
    getConfigStatus: () => Promise<ConfigStatus>
    chatOnce: (userText: string) => Promise<ChatOnceResult>
}