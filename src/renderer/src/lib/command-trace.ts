export type CommandTraceView = {
    command: string
    exitCode: number | null
    timedOut: boolean
    stdout: string
    stderr: string
    truncated: boolean
}

export function parseCommandTrace(result: string): CommandTraceView | null {
    try {
        const parsed = JSON.parse(result) as Partial<CommandTraceView>
        if (typeof parsed.command !== 'string') return null
        return {
            command: parsed.command,
            exitCode: parsed.exitCode ?? null,
            timedOut: parsed.timedOut === true,
            stdout: parsed.stdout ?? '',
            stderr: parsed.stderr ?? '',
            truncated: parsed.truncated === true
        }
    } catch {
        return null
    }
}