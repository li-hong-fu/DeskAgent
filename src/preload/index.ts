import { contextBridge, ipcRenderer } from "electron";
import {
    AgentLoopEvent,
    AgentLoopResult,
    AgentTurnStatusEvent,
    DebugExecuteToolInput,
    DebugExecuteToolResult,
    IpcChannels,
    PermissionRequestEvent,
    PermissionRespondInput,
    RunAgentTurnInput,
    SelectWorkspaceResult,
    StartUiChatInput,
    StartUiChatResult,
    UiChatChunkEvent,
    UiChatDoneEvent,
    UiChatErrorEvent,
    WorkspaceStatus,
    type ChatDeltaEvent,
    type ChatDoneEvent,
    type ChatErrorEvent,
    type ChatOnceResult,
    type ChatRequestMessage,
    type ChatStreamStartResult,
    type ConfigStatus,
    type DeskAgentApi,
    type PingResult,
    type ProbeToolCallInput,
    type ProbeToolCallResult
} from "../shared/ipc";

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
    const wrapped = (_event: Electron.IpcRendererEvent, payload: T): void => {
        listener(payload);
    };

    ipcRenderer.on(channel, wrapped);

    return () => {
        ipcRenderer.removeListener(channel, wrapped);
    };
}

const deskAgent: DeskAgentApi = {
    ping: (): Promise<PingResult> => ipcRenderer.invoke(IpcChannels.ping),
    getConfigStatus: (): Promise<ConfigStatus> => ipcRenderer.invoke(IpcChannels.getConfigStatus),
    chatOnce: (userText: string): Promise<ChatOnceResult> =>
        ipcRenderer.invoke(IpcChannels.chatOnce, userText),
    startChatStream: (messages: ChatRequestMessage[]): Promise<ChatStreamStartResult> =>
        ipcRenderer.invoke(IpcChannels.startChatStream, messages),
    cancelChatStream: (): Promise<void> => ipcRenderer.invoke(IpcChannels.cancelChatStream),
    onChatDelta: (listener) => subscribe<ChatDeltaEvent>(IpcChannels.delta, listener),
    onChatDone: (listener) => subscribe<ChatDoneEvent>(IpcChannels.done, listener),
    onChatError: (listener) => subscribe<ChatErrorEvent>(IpcChannels.error, listener),
    openExternal: (url: string): Promise<boolean> =>
        ipcRenderer.invoke(IpcChannels.openExternal, url),
    probeToolCall: (input: ProbeToolCallInput): Promise<ProbeToolCallResult> =>
        ipcRenderer.invoke(IpcChannels.probeToolCall, input),
    runAgentTurn: (input: RunAgentTurnInput): Promise<AgentLoopResult> =>
        ipcRenderer.invoke(IpcChannels.runAgentTurn, input),
    onAgentLoopEvent: (listener) => subscribe<AgentLoopEvent>(IpcChannels.agentLoopEvent, listener),
    cancelAgentTurn: (): Promise<void> => ipcRenderer.invoke(IpcChannels.cancelAgentTurn),
    onAgentTurnStatus: (listener) =>
        subscribe<AgentTurnStatusEvent>(IpcChannels.agentTurnStatus, listener),
    debugExecuteTool: (input: DebugExecuteToolInput): Promise<DebugExecuteToolResult> =>
        ipcRenderer.invoke(IpcChannels.debugExecuteTool, input),
    getWorkspace: (): Promise<WorkspaceStatus> => ipcRenderer.invoke(IpcChannels.getWorkspace),
    selectWorkspace: (): Promise<SelectWorkspaceResult> =>
        ipcRenderer.invoke(IpcChannels.selectWorkspace),
    onPermissionRequest: (listener) =>
        subscribe<PermissionRequestEvent>(IpcChannels.permissionRequest, listener),
    respondPermission: (input: PermissionRespondInput): Promise<void> =>
        ipcRenderer.invoke(IpcChannels.permissionRespond, input),
    startUiChat: (input: StartUiChatInput): Promise<StartUiChatResult> =>
        ipcRenderer.invoke(IpcChannels.startUiChat, input),
    onUiChatChunk: (listener) => subscribe<UiChatChunkEvent>(IpcChannels.uiChatChunk, listener),
    onUiChatDone: (listener) => subscribe<UiChatDoneEvent>(IpcChannels.uiChatDone, listener),
    onUiChatError: (listener) => subscribe<UiChatErrorEvent>(IpcChannels.uiChatError, listener)
};

if (process.contextIsolated) {
    contextBridge.exposeInMainWorld("deskAgent", deskAgent);
} else {
    throw new Error("DeskAgent requires contextIsolation to be enabled.");
}
