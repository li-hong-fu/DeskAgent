import { BrowserWindow, dialog, ipcMain, shell } from "electron";
import { getWorkspaceRoot, setWorkspaceRoot } from "../workspace";
import type {
    RunAgentTurnInput,
    SelectWorkspaceResult,
    StartUiChatInput,
    StartUiChatResult,
    WorkspaceStatus
} from "../../shared/ipc";
import type { DeepSeekEnv } from "../env";
import { hasApiKey } from "../env";
import { chatOnce } from "../llm/chat";
import { chatStream } from "../llm/stream";

import { probeToolCall } from "../llm/probe";
import {
    IpcChannels,
    type ChatRequestMessage,
    type ChatOnceResult,
    type ChatStreamStartResult,
    type ConfigStatus,
    type DebugExecuteToolInput,
    type DebugExecuteToolResult,
    type PingResult,
    type ProbeToolCallInput,
    type ProbeToolCallResult,
    type ToolChoice
} from "../../shared/ipc";
import { runAgentLoop } from "../llm/agent-loop";
import { runAiSdkAgentLoop } from "../llm/agent-loop-ai-sdk";
import type {
    AgentHistoryMessage,
    AgentLoopEvent,
    AgentLoopResult,
    PermissionRespondInput
} from "../../shared/ipc";
import { executeToolCall } from "../llm/execute";
import { resolvePermission } from "../permission";
import { runUiChat } from "../llm/ui-chat";

type RegisterIpcOptions = {
    env: DeepSeekEnv;
    abortActiveStream: () => void;
    setActiveStreamController: (controller: AbortController | null) => void;
    getActiveStreamController: () => AbortController | null;
    abortActiveTurn: () => void;
    setActiveTurnController: (controller: AbortController | null) => void;
    getActiveTurnController: () => AbortController | null;
};

function sendToRenderer(sender: Electron.WebContents, channel: string, payload: unknown): void {
    if (!sender.isDestroyed()) {
        sender.send(channel, payload);
    }
}

function isChatRequestMessage(value: unknown): value is ChatRequestMessage {
    if (!value || typeof value !== "object") return false;
    const role = (value as { role?: unknown }).role;
    const content = (value as { content?: unknown }).content;
    return (role === "user" || role === "assistant") && typeof content === "string";
}

function isSafeHttpUrl(url: string): boolean {
    try {
        const parsed = new URL(url);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
        return false;
    }
}

function isAgentHistoryMessage(value: unknown): value is AgentHistoryMessage {
    if (!value || typeof value !== "object") return false;
    const role = (value as { role?: unknown }).role;

    if (role === "user" || role === "assistant") {
        return typeof (value as { content?: unknown }).content === "string";
    }

    if (role === "tool") {
        return (
            typeof (value as { tool_call_id?: unknown }).tool_call_id === "string" &&
            typeof (value as { content?: unknown }).content === "string"
        );
    }

    return false;
}

export function registerIpcHandlers(options: RegisterIpcOptions): void {
    const { env } = options;

    ipcMain.handle(IpcChannels.ping, (): PingResult => {
        return {
            ok: true,
            message: "pong",
            from: "main",
            at: new Date().toISOString()
        };
    });

    ipcMain.handle(IpcChannels.getConfigStatus, (): ConfigStatus => {
        return {
            hasApiKey: hasApiKey(env.apiKey),
            baseUrl: env.baseUrl,
            model: env.model,
            envFileLoaded: env.envFileLoaded
        };
    });

    ipcMain.handle(
        IpcChannels.chatOnce,
        async (_event, userText: unknown): Promise<ChatOnceResult> => {
            if (typeof userText !== "string") {
                return {
                    ok: false,
                    code: "BAD_REQUEST",
                    message: "消息格式错误：必须是字符串。"
                };
            }

            return chatOnce(env, userText);
        }
    );

    ipcMain.handle(
        IpcChannels.startChatStream,
        async (event, payload: unknown): Promise<ChatStreamStartResult> => {
            if (!Array.isArray(payload)) {
                return {
                    ok: false,
                    code: "BAD_REQUEST",
                    message: "消息格式错误：必须是消息数组。"
                };
            }

            const messages = payload.filter(isChatRequestMessage);
            if (messages.length === 0) {
                return {
                    ok: false,
                    code: "BAD_REQUEST",
                    message: "消息格式错误：至少需要一条有效的 user / assistant 消息。"
                };
            }

            options.abortActiveStream();
            const controller = new AbortController();
            options.setActiveStreamController(controller);
            let requestId = "";

            const result = await chatStream(env, messages, controller.signal, {
                onStart: (id) => {
                    requestId = id;
                },
                onDelta: (text) => {
                    sendToRenderer(event.sender, IpcChannels.delta, {
                        requestId,
                        text
                    });
                },
                onDone: (doneEvent) => {
                    sendToRenderer(event.sender, IpcChannels.done, {
                        requestId,
                        ...doneEvent
                    });
                },
                onError: (error) => {
                    sendToRenderer(event.sender, IpcChannels.error, {
                        requestId,
                        code: error.code,
                        message: error.message,
                        status: error.status
                    });
                }
            });

            if (options.getActiveStreamController() === controller) {
                options.setActiveStreamController(null);
            }

            return result;
        }
    );

    ipcMain.handle(IpcChannels.cancelChatStream, async (): Promise<void> => {
        options.abortActiveStream();
    });

    ipcMain.handle(IpcChannels.openExternal, async (_event, url: unknown): Promise<boolean> => {
        if (typeof url !== "string" || !isSafeHttpUrl(url)) {
            return false;
        }

        await shell.openExternal(url);
        return true;
    });

    ipcMain.handle(
        IpcChannels.probeToolCall,
        async (_event, payload: unknown): Promise<ProbeToolCallResult> => {
            if (!payload || typeof payload !== "object") {
                return {
                    ok: false,
                    code: "BAD_REQUEST",
                    message: "参数格式错误。"
                };
            }

            const userText = (payload as ProbeToolCallInput).userText;
            const toolChoice = (payload as ProbeToolCallInput).toolChoice;

            if (typeof userText !== "string") {
                return {
                    ok: false,
                    code: "BAD_REQUEST",
                    message: "userText 必须是字符串。"
                };
            }

            if (toolChoice !== "auto" && toolChoice !== "none") {
                return {
                    ok: false,
                    code: "BAD_REQUEST",
                    message: "toolChoice 只能是 auto 或 none。"
                };
            }

            return probeToolCall(env, userText, toolChoice as ToolChoice);
        }
    );

    ipcMain.handle(
        IpcChannels.runAgentTurn,
        async (event, payload: unknown): Promise<AgentLoopResult> => {
            if (!payload || typeof payload !== "object") {
                return {
                    ok: false,
                    code: "BAD_REQUEST",
                    message: "消息格式错误。"
                };
            }

            const runtime = (payload as RunAgentTurnInput).runtime;
            const rawMessages = (payload as RunAgentTurnInput).messages;

            if (runtime !== "manual" && runtime !== "ai-sdk") {
                return {
                    ok: false,
                    code: "BAD_REQUEST",
                    message: "runtime 只能是 manual 或 ai-sdk。"
                };
            }

            if (!Array.isArray(rawMessages)) {
                return {
                    ok: false,
                    code: "BAD_REQUEST",
                    message: "消息格式错误：必须是消息数组。"
                };
            }

            const messages = rawMessages.filter(isAgentHistoryMessage);
            if (messages.length === 0) {
                return {
                    ok: false,
                    code: "BAD_REQUEST",
                    message: "消息格式错误：至少需要一条有效消息。"
                };
            }

            options.abortActiveTurn();
            const controller = new AbortController();
            options.setActiveTurnController(controller);

            const emit = (loopEvent: AgentLoopEvent): void => {
                sendToRenderer(event.sender, IpcChannels.agentLoopEvent, loopEvent);
            };

            const result =
                runtime === "ai-sdk"
                    ? await runAiSdkAgentLoop(env, messages, controller.signal, emit, event.sender)
                    : await runAgentLoop(env, messages, controller.signal, emit, event.sender);

            if (options.getActiveTurnController() === controller) {
                options.setActiveTurnController(null);
            }

            return result;
        }
    );

    ipcMain.handle(IpcChannels.cancelAgentTurn, async (): Promise<void> => {
        options.abortActiveTurn();
    });

    ipcMain.handle(
        IpcChannels.debugExecuteTool,
        async (_event, payload: unknown): Promise<DebugExecuteToolResult> => {
            if (!payload || typeof payload !== "object") {
                return { ok: false, result: "参数格式错误。" };
            }

            const name = (payload as DebugExecuteToolInput).name;
            const rawArguments = (payload as DebugExecuteToolInput).arguments;

            if (typeof name !== "string" || typeof rawArguments !== "string") {
                return { ok: false, result: "name 和 arguments 必须是字符串。" };
            }

            return executeToolCall(name, rawArguments);
        }
    );

    ipcMain.handle(IpcChannels.getWorkspace, (): WorkspaceStatus => {
        return { workspaceRoot: getWorkspaceRoot() };
    });

    ipcMain.handle(IpcChannels.selectWorkspace, async (event): Promise<SelectWorkspaceResult> => {
        const window = BrowserWindow.fromWebContents(event.sender);
        const result = window
            ? await dialog.showOpenDialog(window, {
                  title: "选择工作区目录",
                  properties: ["openDirectory"]
              })
            : await dialog.showOpenDialog({
                  title: "选择工作区目录",
                  properties: ["openDirectory"]
              });

        if (result.canceled || result.filePaths.length === 0) {
            return {
                ok: false,
                canceled: true,
                message: "已取消选择工作区。"
            };
        }

        try {
            const workspaceRoot = setWorkspaceRoot(result.filePaths[0]);
            return { ok: true, workspaceRoot };
        } catch (error) {
            return {
                ok: false,
                canceled: false,
                message: error instanceof Error ? error.message : String(error)
            };
        }
    });

    ipcMain.handle(
        IpcChannels.permissionRespond,
        async (_event, payload: unknown): Promise<void> => {
            if (!payload || typeof payload !== "object") return;

            const permissionId = (payload as PermissionRespondInput).permissionId;
            const allowed = (payload as PermissionRespondInput).allowed;

            if (typeof permissionId !== "string" || typeof allowed !== "boolean") {
                return;
            }

            resolvePermission(permissionId, allowed);
        }
    );

    ipcMain.handle(
        IpcChannels.startUiChat,
        async (event, payload: unknown): Promise<StartUiChatResult> => {
            if (!payload || typeof payload !== "object") {
                return {
                    ok: false,
                    code: "BAD_REQUEST",
                    message: "参数格式错误。"
                };
            }

            const chatId = (payload as StartUiChatInput).chatId;
            const messages = (payload as StartUiChatInput).messages;

            if (typeof chatId !== "string" || !Array.isArray(messages)) {
                return {
                    ok: false,
                    code: "BAD_REQUEST",
                    message: "chatId 或 messages 格式错误。"
                };
            }

            options.abortActiveTurn();
            const controller = new AbortController();
            options.setActiveTurnController(controller);

            const result = await runUiChat({
                env,
                chatId,
                messages,
                signal: controller.signal,
                sender: event.sender,
                onChunk: (chunk) => {
                    sendToRenderer(event.sender, IpcChannels.uiChatChunk, { chatId, chunk });
                }
            });

            if (options.getActiveTurnController() === controller) {
                options.setActiveTurnController(null);
            }

            if (!result.ok) {
                sendToRenderer(event.sender, IpcChannels.uiChatError, {
                    chatId,
                    message: result.message
                });
                return result;
            }

            sendToRenderer(event.sender, IpcChannels.uiChatDone, { chatId });
            return { ok: true };
        }
    );
}
