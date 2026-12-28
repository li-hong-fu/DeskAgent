export const IpcChannels = {
    ping: 'desk-agent:ping'
} as const

export type PingResult = {
    ok: true
    message: 'pong'
    from: 'main'
    at: string
}

export type DeskAgentApi = {
    ping: () => Promise<PingResult>
}