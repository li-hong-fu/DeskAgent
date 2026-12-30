import { spawn } from "child_process";
import { getWorkspaceRoot } from "../workspace";

const COMMAND_TIMEOUT_MS = 8000;
const OUTPUT_LIMIT = 16 * 1024;

const ALLOWED_COMMANDS = new Set([
    "git status",
    "git status --short",
    "git diff",
    "git diff --stat",
    "dir",
    "ls",
    "node -v",
    "pnpm -v"
]);

const SHELL_META = /[|&;<>`$(){}\n\r]/;

export type CommandRunResult = {
    command: string;
    cwd: string;
    exitCode: number | null;
    timedOut: boolean;
    stdout: string;
    stderr: string;
    truncated: boolean;
};

function normalizeCommand(input: string): string {
    return input.trim().replace(/\s+/g, " ");
}

function truncateOutput(text: string): { text: string; truncated: boolean } {
    if (Buffer.byteLength(text, "utf8") <= OUTPUT_LIMIT) {
        return { text, truncated: false };
    }

    return {
        text: Buffer.from(text, "utf8").subarray(0, OUTPUT_LIMIT).toString("utf8"),
        truncated: true
    };
}

function resolveSpawnTarget(command: string): { bin: string; args: string[] } {
    if (command === "dir") {
        return { bin: "cmd.exe", args: ["/d", "/s", "/c", "dir"] };
    }

    if (command === "ls" && process.platform === "win32") {
        return { bin: "cmd.exe", args: ["/d", "/s", "/c", "dir"] };
    }

    if (command === "pnpm -v" && process.platform === "win32") {
        return { bin: "cmd.exe", args: ["/d", "/s", "/c", "pnpm -v"] };
    }

    const [bin, ...args] = command.split(" ");
    return { bin, args };
}

export function assertAllowedCommand(raw: string): string {
    const command = normalizeCommand(raw);

    if (!command) {
        throw new Error("命令不能为空。");
    }

    if (SHELL_META.test(command)) {
        throw new Error("命令包含不允许的 shell 元字符。");
    }

    if (!ALLOWED_COMMANDS.has(command)) {
        throw new Error(`命令不在允许列表中：${command}`);
    }

    return command;
}

export function runAllowedCommand(raw: string, signal?: AbortSignal): Promise<CommandRunResult> {
    const command = assertAllowedCommand(raw);
    const cwd = getWorkspaceRoot();
    const target = resolveSpawnTarget(command);

    return new Promise((resolve, reject) => {
        const child = spawn(target.bin, target.args, {
            cwd,
            shell: false,
            windowsHide: true,
            timeout: COMMAND_TIMEOUT_MS,
            signal
        });

        let stdout = "";
        let stderr = "";
        let timedOut = false;
        let aborted = false;

        child.stdout.on("data", (chunk: Buffer) => {
            stdout += chunk.toString("utf8");
        });

        child.stderr.on("data", (chunk: Buffer) => {
            stderr += chunk.toString("utf8");
        });

        child.on("error", (error) => {
            if (signal?.aborted || (error instanceof Error && error.name === "AbortError")) {
                aborted = true;
                resolve({
                    command,
                    cwd,
                    exitCode: null,
                    timedOut: false,
                    stdout,
                    stderr: stderr || "命令已被取消。",
                    truncated: false
                });
                return;
            }
            reject(error);
        });

        child.on("close", (exitCode, closeSignal) => {
            if (closeSignal === "SIGTERM") {
                timedOut = !signal?.aborted;
                aborted = Boolean(signal?.aborted);
            }

            const out = truncateOutput(stdout);
            const err = truncateOutput(aborted ? stderr || "命令已被取消。" : stderr);

            resolve({
                command,
                cwd,
                exitCode,
                timedOut,
                stdout: out.text,
                stderr: err.text,
                truncated: out.truncated || err.truncated
            });
        });
    });
}
