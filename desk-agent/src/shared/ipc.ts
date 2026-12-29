export const IpcChannels = {
    ping: 'desk-agent:ping',
    getConfigStatus: 'desk-agent:get-config-status'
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

export type DeskAgentApi = {
    ping: () => Promise<PingResult>
    getConfigStatus: () => Promise<ConfigStatus>
}