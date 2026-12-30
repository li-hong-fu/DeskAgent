import {
    convertToModelMessages,
    isStepCount,
    streamText,
    toUIMessageStream,
    type UIMessage
} from "ai";
import type { StartUiChatResult } from "../../shared/ipc";
import type { DeepSeekEnv } from "../env";
import { hasApiKey } from "../env";
import { createDeepSeekModel } from "./ai-sdk-provider";
import { buildAiSdkTools } from "./ai-sdk-tools";
import { DESK_AGENT_SYSTEM_PROMPT } from "./prompt";

const MAX_STEPS = 8;

function isUiMessage(value: unknown): value is UIMessage {
    if (!value || typeof value !== "object") return false;
    const role = (value as { role?: unknown }).role;
    const parts = (value as { parts?: unknown }).parts;
    return (role === "user" || role === "assistant" || role === "system") && Array.isArray(parts);
}

export async function runUiChat(options: {
    env: DeepSeekEnv;
    chatId: string;
    messages: unknown[];
    signal: AbortSignal;
    sender: Electron.WebContents;
    onChunk: (chunk: unknown) => void;
}): Promise<StartUiChatResult> {
    if (!hasApiKey(options.env.apiKey)) {
        return {
            ok: false,
            code: "MISSING_API_KEY",
            message: "未配置 DEEPSEEK_API_KEY。请检查项目根目录的 .env 文件后重启应用。"
        };
    }

    const uiMessages = options.messages.filter(isUiMessage);
    if (uiMessages.length === 0) {
        return {
            ok: false,
            code: "BAD_REQUEST",
            message: "消息格式错误：至少需要一条有效 UI 消息。"
        };
    }

    try {
        const result = streamText({
            model: createDeepSeekModel(options.env),
            system: DESK_AGENT_SYSTEM_PROMPT,
            messages: await convertToModelMessages(uiMessages),
            tools: buildAiSdkTools({
                requestId: options.chatId,
                sender: options.sender,
                signal: options.signal
            }),
            stopWhen: isStepCount(MAX_STEPS),
            abortSignal: options.signal,
            providerOptions: {
                deepseek: {
                    thinking: { type: "disabled" }
                }
            }
        });

        const uiStream = toUIMessageStream({
            stream: result.stream
        });

        const reader = uiStream.getReader();
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            options.onChunk(value);
        }

        return { ok: true };
    } catch (error) {
        if (options.signal.aborted || (error instanceof Error && error.name === "AbortError")) {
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
            message: `UI 聊天失败：${detail}`
        };
    }
}
