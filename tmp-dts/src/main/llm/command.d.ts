export type CommandRunResult = {
    command: string;
    cwd: string;
    exitCode: number | null;
    timedOut: boolean;
    stdout: string;
    stderr: string;
    truncated: boolean;
};
export declare function assertAllowedCommand(raw: string): string;
export declare function runAllowedCommand(raw: string, signal?: AbortSignal): Promise<CommandRunResult>;
