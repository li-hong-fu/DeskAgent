export const IpcChannels = {
    ping: "desk-agent:ping",
    getConfigStatus: "desk-agent:get-config-status",
    chatOnce: "desk-agent:chat-once",
    startChatStream: "desk-agent:start-chat-stream",
    cancelChatStream: "desk-agent:cancel-chat-stream",
    delta: "desk-agent:delta",
    done: "desk-agent:done",
    error: "desk-agent:error",
    openExternal: "desk-agent:open-external",
    probeToolCall: "desk-agent:probe-tool-call",
    runAgentTurn: "desk-agent:run-agent-turn",
    cancelAgentTurn: "desk-agent:cancel-agent-turn",
    agentTurnStatus: "desk-agent:agent-turn-status",
    debugExecuteTool: "desk-agent:debug-execute-tool",
    agentLoopEvent: "desk-agent:agent-loop-event",
    getWorkspace: "desk-agent:get-workspace",
    selectWorkspace: "desk-agent:select-workspace",
    permissionRequest: "desk-agent:permission-request",
    permissionRespond: "desk-agent:permission-respond",
    startUiChat: "desk-agent:start-ui-chat",
    uiChatChunk: "desk-agent:ui-chat-chunk",
    uiChatDone: "desk-agent:ui-chat-done",
    uiChatError: "desk-agent:ui-chat-error"
} as const;

export type PingResult = {
    ok: true;
    message: "pong";
    from: "main";
    at: string;
};

export type ConfigStatus = {
    hasApiKey: boolean;
    baseUrl: string;
    model: string;
    envFileLoaded: boolean;
};

export type ChatUsage = {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
};

export type ChatOnceSuccess = {
    ok: true;
    content: string;
    model: string;
    finishReason: string | null;
    usage: ChatUsage | null;
};

export type ChatOnceFailure = {
    ok: false;
    code:
        | "MISSING_API_KEY"
        | "UNAUTHORIZED"
        | "INSUFFICIENT_BALANCE"
        | "RATE_LIMITED"
        | "BAD_REQUEST"
        | "NETWORK_ERROR"
        | "ABORTED"
        | "UNKNOWN_ERROR";
    message: string;
    status?: number;
};

export type ChatOnceResult = ChatOnceSuccess | ChatOnceFailure;

export type ChatStreamStartResult =
    { ok: true; requestId: string; content: string } | ChatOnceFailure;

export type ChatDeltaEvent = {
    requestId: string;
    text: string;
};

export type ChatDoneEvent = {
    requestId: string;
    content: string;
    finishReason: string | null;
    usage: ChatUsage | null;
};

export type ChatErrorEvent = {
    requestId: string;
    code: ChatOnceFailure["code"];
    message: string;
    status?: number;
};

export type ChatRole = "system" | "user" | "assistant";

export type ChatMessage = {
    id: string;
    role: ChatRole;
    content: string;
    toolTraces?: AgentToolTrace[];
};

export type ChatRequestMessage = {
    role: ChatRole;
    content: string;
};

export type ToolChoice = "auto" | "none";

export type ProbeToolCallInput = {
    userText: string;
    toolChoice: ToolChoice;
};

export type ObservedToolCall = {
    id: string;
    name: string;
    arguments: string;
};

export type ProbeToolCallSuccess = {
    ok: true;
    finishReason: string | null;
    content: string | null;
    toolCalls: ObservedToolCall[];
    requestJson: string;
    responseJson: string;
};

export type ProbeToolCallResult = ProbeToolCallSuccess | ChatOnceFailure;

export type AgentTurnStatusEvent = {
    requestId: string;
    phase: "model" | "tool" | "final";
    text: string;
    toolName?: string;
};

export type AgentToolTrace = {
    id: string;
    name: string;
    arguments: string;
    ok: boolean;
    result: string;
};

export type AgentTurnSuccess = {
    ok: true;
    requestId: string;
    content: string;
    toolTraces: AgentToolTrace[];
    stoppedForLoop: boolean;
};

export type AgentTurnResult = AgentTurnSuccess | ChatOnceFailure;

export type DebugExecuteToolInput = {
    name: string;
    arguments: string;
};

export type DebugExecuteToolResult = {
    ok: boolean;
    result: string;
};

export type AgentHistoryMessage =
    | {
          role: "user" | "assistant";
          content: string;
          tool_calls?: Array<{
              id: string;
              type: "function";
              function: {
                  name: string;
                  arguments: string;
              };
          }>;
      }
    | {
          role: "tool";
          tool_call_id: string;
          content: string;
      };

export type AgentLoopEvent =
    | {
          type: "step_start";
          requestId: string;
          step: number;
          maxSteps: number;
      }
    | {
          type: "tool_call";
          requestId: string;
          step: number;
          id: string;
          name: string;
          arguments: string;
      }
    | {
          type: "tool_result";
          requestId: string;
          step: number;
          id: string;
          name: string;
          ok: boolean;
          result: string;
      }
    | {
          type: "text_delta";
          requestId: string;
          step: number;
          text: string;
      }
    | {
          type: "done";
          requestId: string;
          content: string;
          history: AgentHistoryMessage[];
          toolTraces: AgentToolTrace[];
          stoppedByMaxSteps: boolean;
      };

export type AgentLoopSuccess = {
    ok: true;
    requestId: string;
    content: string;
    history: AgentHistoryMessage[];
    toolTraces: AgentToolTrace[];
    stoppedByMaxSteps: boolean;
};

export type AgentLoopResult = AgentLoopSuccess | ChatOnceFailure;

export type WorkspaceStatus = {
    workspaceRoot: string;
};

export type SelectWorkspaceResult =
    { ok: true; workspaceRoot: string } | { ok: false; canceled: boolean; message: string };

export type PermissionRequestEvent = {
    requestId: string;
    permissionId: string;
    toolCallId: string;
    toolName: string;
    arguments: string;
    risk: string;
};

export type PermissionRespondInput = {
    permissionId: string;
    allowed: boolean;
};

export type AgentRuntime = "manual" | "ai-sdk";

export type RunAgentTurnInput = {
    messages: AgentHistoryMessage[];
    runtime: AgentRuntime;
};

export type StartUiChatInput = {
    chatId: string;
    messages: unknown[];
};

export type UiChatChunkEvent = {
    chatId: string;
    chunk: unknown;
};

export type UiChatDoneEvent = {
    chatId: string;
};

export type UiChatErrorEvent = {
    chatId: string;
    message: string;
};

export type StartUiChatResult = { ok: true } | ChatOnceFailure;

export type DeskAgentApi = {
    ping: () => Promise<PingResult>;
    getConfigStatus: () => Promise<ConfigStatus>;
    chatOnce: (userText: string) => Promise<ChatOnceResult>;
    startChatStream: (messages: ChatRequestMessage[]) => Promise<ChatStreamStartResult>;
    cancelChatStream: () => Promise<void>;
    onChatDelta: (listener: (event: ChatDeltaEvent) => void) => () => void;
    onChatDone: (listener: (event: ChatDoneEvent) => void) => () => void;
    onChatError: (listener: (event: ChatErrorEvent) => void) => () => void;
    openExternal: (url: string) => Promise<boolean>;
    probeToolCall: (input: ProbeToolCallInput) => Promise<ProbeToolCallResult>;
    runAgentTurn: (input: RunAgentTurnInput) => Promise<AgentLoopResult>;
    onAgentLoopEvent: (listener: (event: AgentLoopEvent) => void) => () => void;
    cancelAgentTurn: () => Promise<void>;
    onAgentTurnStatus: (listener: (event: AgentTurnStatusEvent) => void) => () => void;
    debugExecuteTool: (input: DebugExecuteToolInput) => Promise<DebugExecuteToolResult>;
    getWorkspace: () => Promise<WorkspaceStatus>;
    selectWorkspace: () => Promise<SelectWorkspaceResult>;
    onPermissionRequest: (listener: (event: PermissionRequestEvent) => void) => () => void;
    respondPermission: (input: PermissionRespondInput) => Promise<void>;
    startUiChat: (input: StartUiChatInput) => Promise<StartUiChatResult>;
    onUiChatChunk: (listener: (event: UiChatChunkEvent) => void) => () => void;
    onUiChatDone: (listener: (event: UiChatDoneEvent) => void) => () => void;
    onUiChatError: (listener: (event: UiChatErrorEvent) => void) => () => void;
};
