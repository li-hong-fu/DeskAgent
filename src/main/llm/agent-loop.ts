import {
    AgentHistoryMessage,
    AgentLoopEvent,
    AgentLoopResult,
    AgentToolTrace,
    IpcChannels
} from "../../shared/ipc";
import type { DeepSeekEnv } from "../env";
import type { LlmMessage } from "./complete";
import { executeToolCall } from "./execute";
import { DESK_AGENT_SYSTEM_PROMPT } from "./prompt";
import { completeChatStream } from "./stream-tools";
import { listToolDefinitions, getToolKind } from "./tools";
import { createPermissionRequest, getRiskText, needsPermission } from "../permission";

const MAX_STEPS = 8;

type LoopSink = (event: AgentLoopEvent) => void;

function createRequestId(): string {
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function toHistory(messages: LlmMessage[]): AgentHistoryMessage[] {
    return messages.filter((item): item is AgentHistoryMessage => item.role !== "system");
}

export async function runAgentLoop(
    env: DeepSeekEnv,
    history: AgentHistoryMessage[],
    signal: AbortSignal,
    emit: LoopSink,
    sender: Electron.WebContents
): Promise<AgentLoopResult> {
    const requestId = createRequestId();

    if (!Array.isArray(history) || history.length === 0) {
        return {
            ok: false,
            code: "BAD_REQUEST",
            message: "消息格式错误：至少需要一条有效消息。"
        };
    }

    const messages: LlmMessage[] = [
        { role: "system", content: DESK_AGENT_SYSTEM_PROMPT },
        ...history
    ];

    const tools = listToolDefinitions();
    const toolTraces: AgentToolTrace[] = [];
    let finalText = "";

    for (let step = 1; step <= MAX_STEPS; step += 1) {
        emit({
            type: "step_start",
            requestId,
            step,
            maxSteps: MAX_STEPS
        });

        const result = await completeChatStream(
            env,
            {
                model: env.model,
                messages,
                tools,
                tool_choice: "auto",
                thinking: { type: "disabled" }
            },
            signal,
            (text) => {
                emit({
                    type: "text_delta",
                    requestId,
                    step,
                    text
                });
            }
        );

        if (!result.ok) return result;

        if (result.toolCalls.length === 0) {
            finalText = result.content || "（模型没有返回文本）";
            messages.push({
                role: "assistant",
                content: finalText
            });

            const historyAfter = toHistory(messages);
            emit({
                type: "done",
                requestId,
                content: finalText,
                history: historyAfter,
                toolTraces,
                stoppedByMaxSteps: false
            });

            return {
                ok: true,
                requestId,
                content: finalText,
                history: historyAfter,
                toolTraces,
                stoppedByMaxSteps: false
            };
        }

        messages.push({
            role: "assistant",
            content: result.content,
            tool_calls: result.toolCalls
        });

        for (const call of result.toolCalls) {
            emit({
                type: "tool_call",
                requestId,
                step,
                id: call.id,
                name: call.function.name,
                arguments: call.function.arguments
            });

            // const executed = await executeToolCall(call.function.name, call.function.arguments);
            let executed = {
                ok: false,
                result: ""
            };

            const kind = getToolKind(call.function.name);
            if (needsPermission(kind)) {
                const permission = createPermissionRequest({
                    requestId,
                    toolCallId: call.id,
                    toolName: call.function.name,
                    arguments: call.function.arguments,
                    risk: getRiskText(call.function.name)
                });

                if (!sender.isDestroyed()) {
                    sender.send(IpcChannels.permissionRequest, permission.event);
                }

                const allowed = await Promise.race([
                    permission.wait,
                    new Promise<boolean>((resolve) => {
                        if (signal.aborted) {
                            resolve(false);
                            return;
                        }
                        signal.addEventListener("abort", () => resolve(false), { once: true });
                    })
                ]);

                if (!allowed) {
                    executed = {
                        ok: false,
                        result: `用户拒绝了本次 ${call.function.name} 操作。未执行该工具，工作区未被修改。`
                    };
                } else {
                    executed = await executeToolCall(
                        call.function.name,
                        call.function.arguments,
                        signal
                    );
                }
            } else {
                executed = await executeToolCall(call.function.name, call.function.arguments, signal);
            }

            toolTraces.push({
                id: call.id,
                name: call.function.name,
                arguments: call.function.arguments,
                ok: executed.ok,
                result: executed.result
            });

            emit({
                type: "tool_result",
                requestId,
                step,
                id: call.id,
                name: call.function.name,
                ok: executed.ok,
                result: executed.result
            });

            messages.push({
                role: "tool",
                tool_call_id: call.id,
                content: executed.result
            });
        }
    }

    const stoppedText = `已达到最大步数 ${MAX_STEPS}，循环已停止。模型在限定步数内没有给出最终回答。你可以缩小任务范围后重试。`;
    messages.push({
        role: "assistant",
        content: stoppedText
    });

    const historyAfter = toHistory(messages);
    emit({
        type: "done",
        requestId,
        content: stoppedText,
        history: historyAfter,
        toolTraces,
        stoppedByMaxSteps: true
    });

    return {
        ok: true,
        requestId,
        content: stoppedText,
        history: historyAfter,
        toolTraces,
        stoppedByMaxSteps: true
    };
}
