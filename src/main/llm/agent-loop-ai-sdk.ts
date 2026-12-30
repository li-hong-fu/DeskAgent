import { isStepCount, streamText } from "ai";
import type {
    AgentHistoryMessage,
    AgentLoopEvent,
    AgentLoopResult,
    AgentToolTrace
} from "../../shared/ipc";
import type { DeepSeekEnv } from "../env";
import { hasApiKey } from "../env";
import { createDeepSeekModel } from "./ai-sdk-provider";
import { toModelMessages } from "./ai-sdk-messages";
import { buildAiSdkTools } from "./ai-sdk-tools";
import { DESK_AGENT_SYSTEM_PROMPT } from "./prompt";

const MAX_STEPS = 8;

type LoopSink = (event: AgentLoopEvent) => void;

function createRequestId(): string {
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export async function runAiSdkAgentLoop(
    env: DeepSeekEnv,
    history: AgentHistoryMessage[],
    signal: AbortSignal,
    emit: LoopSink,
    sender: Electron.WebContents
): Promise<AgentLoopResult> {
    const requestId = createRequestId();

    if (!hasApiKey(env.apiKey)) {
        return {
            ok: false,
            code: "MISSING_API_KEY",
            message: "未配置 DEEPSEEK_API_KEY。请检查项目根目录的 .env 文件后重启应用。"
        };
    }

    if (!Array.isArray(history) || history.length === 0) {
        return {
            ok: false,
            code: "BAD_REQUEST",
            message: "消息格式错误：至少需要一条有效消息。"
        };
    }

    const toolTraces: AgentToolTrace[] = [];
    let step = 0;
    let finalText = "";

    try {
        const result = streamText({
            model: createDeepSeekModel(env),
            system: DESK_AGENT_SYSTEM_PROMPT,
            messages: toModelMessages(history),
            tools: buildAiSdkTools({ requestId, sender, signal }),
            stopWhen: isStepCount(MAX_STEPS),
            abortSignal: signal,
            providerOptions: {
                deepseek: {
                    thinking: { type: "disabled" }
                }
            }
        });

        for await (const part of result.stream) {
            if (part.type === "start-step") {
                step += 1;
                emit({
                    type: "step_start",
                    requestId,
                    step,
                    maxSteps: MAX_STEPS
                });
                continue;
            }

            if (part.type === "tool-call") {
                emit({
                    type: "tool_call",
                    requestId,
                    step,
                    id: part.toolCallId,
                    name: part.toolName,
                    arguments: JSON.stringify(part.input ?? {})
                });
                toolTraces.push({
                    id: part.toolCallId,
                    name: part.toolName,
                    arguments: JSON.stringify(part.input ?? {}),
                    ok: true,
                    result: "执行中…"
                });
                continue;
            }

            if (part.type === "tool-result") {
                const output =
                    typeof part.output === "string" ? part.output : JSON.stringify(part.output);
                const trace = toolTraces.find((item) => item.id === part.toolCallId);
                const denied = output.includes("用户拒绝了本次");
                if (trace) {
                    trace.ok = !denied;
                    trace.result = output;
                }
                emit({
                    type: "tool_result",
                    requestId,
                    step,
                    id: part.toolCallId,
                    name: part.toolName,
                    ok: !denied,
                    result: output
                });
                continue;
            }

            if (part.type === "text-delta") {
                finalText += part.text;
                emit({
                    type: "text_delta",
                    requestId,
                    step,
                    text: part.text
                });
            }
        }

        const text = (await result.text) || finalText || "（模型没有返回文本）";
        const nextHistory: AgentHistoryMessage[] = [
            ...history.filter((item) => item.role === "user" || item.role === "assistant"),
            { role: "assistant", content: text }
        ];

        emit({
            type: "done",
            requestId,
            content: text,
            history: nextHistory,
            toolTraces,
            stoppedByMaxSteps: step >= MAX_STEPS && toolTraces.length > 0 && !text
        });

        return {
            ok: true,
            requestId,
            content: text,
            history: nextHistory,
            toolTraces,
            stoppedByMaxSteps: false
        };
    } catch (error) {
        if (signal.aborted || (error instanceof Error && error.name === "AbortError")) {
            return {
                ok: false,
                code: "ABORTED",
                message: "已停止生成。"
            };
        }

        const detail = error instanceof Error ? error.message : String(error);
        return {
            ok: false,
            code: "UNKNOWN_ERROR",
            message: `AI SDK 运行失败：${detail}`
        };
    }
}
