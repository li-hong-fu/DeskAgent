import * as z from "zod";
import { TOOL_REGISTRY, getToolKind } from "./tools";

export type ToolExecuteResult = {
    ok: boolean;
    result: string;
};

function parseArguments(raw: string): unknown {
    const text = raw.trim();
    if (!text) return {};
    return JSON.parse(text) as unknown;
}

export async function executeToolCall(
    name: string,
    rawArguments: string,
    signal?: AbortSignal
): Promise<ToolExecuteResult> {
    const tool = TOOL_REGISTRY[name];
    if (!tool) {
        return {
            ok: false,
            result: `工具执行失败：未知工具 ${name}。`
        };
    }

    let parsedJson: unknown;
    try {
        parsedJson = parseArguments(rawArguments);
    } catch {
        return {
            ok: false,
            result: `工具 ${name} 执行失败：arguments 不是合法 JSON。原始值：${rawArguments}`
        };
    }

    const parsed = tool.schema.safeParse(parsedJson);
    if (!parsed.success) {
        return {
            ok: false,
            result: `工具 ${name} 执行失败：参数校验失败。${z.prettifyError(parsed.error)}`
        };
    }

    if (getToolKind(name) === "write") {
        console.log("[desk-agent] write tool requested:", {
            name,
            argumentsPreview: rawArguments.slice(0, 200)
        });
    }

    if (getToolKind(name) === "command") {
        console.log("[desk-agent] command tool requested:", {
            name,
            argumentsPreview: rawArguments.slice(0, 200)
        });
    }

    try {
        const result = await tool.execute(parsed.data, signal);
        if (getToolKind(name) === "write") {
            console.log("[desk-agent] write tool finished:", { name, ok: true });
        }

        if (getToolKind(name) === "command") {
            console.log("[desk-agent] command tool finished:", { name, ok: true });
        }
        return { ok: true, result };
    } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        return {
            ok: false,
            result: `工具 ${name} 执行失败：${detail}`
        };
    }
}
