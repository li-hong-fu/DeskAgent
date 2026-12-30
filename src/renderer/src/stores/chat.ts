import { defineStore } from "pinia";
import { computed, ref } from "vue";
import type {
    AgentHistoryMessage,
    AgentRuntime,
    AgentToolTrace,
    ChatMessage,
    PermissionRequestEvent
} from "../../../shared/ipc";

type ChatStatus = "idle" | "running" | "error";

function createId(): string {
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function toPlainHistory(items: AgentHistoryMessage[]): AgentHistoryMessage[] {
    return items.map((item) => {
        if (item.role === "tool") {
            return {
                role: "tool",
                tool_call_id: item.tool_call_id,
                content: item.content
            };
        }

        return {
            role: item.role,
            content: item.content,
            ...(item.tool_calls
                ? {
                      tool_calls: item.tool_calls.map((call) => ({
                          id: call.id,
                          type: "function" as const,
                          function: {
                              name: call.function.name,
                              arguments: call.function.arguments
                          }
                      }))
                  }
                : {})
        };
    });
}

export const useChatStore = defineStore("chat", () => {
    const messages = ref<ChatMessage[]>([]);
    const history = ref<AgentHistoryMessage[]>([]);
    const draft = ref("");
    const status = ref<ChatStatus>("idle");
    const error = ref("");
    const statusText = ref("");
    const liveTraces = ref<AgentToolTrace[]>([]);
    const activeRequestId = ref("");
    const permissionRequest = ref<PermissionRequestEvent | null>(null);

    const isRunning = computed(() => status.value === "running");
    const canSend = computed(() => !isRunning.value && draft.value.trim().length > 0);

    let stopLoop: (() => void) | null = null;
    let stopPermission: (() => void) | null = null;

    function currentAssistant(): ChatMessage | undefined {
        const current = messages.value[messages.value.length - 1];
        return current?.role === "assistant" ? current : undefined;
    }

    function bindListeners(): void {
        unbindListeners();
        stopLoop = window.deskAgent.onAgentLoopEvent((event) => {
            if (activeRequestId.value && event.requestId !== activeRequestId.value) return;
            if (!activeRequestId.value) activeRequestId.value = event.requestId;

            if (event.type === "step_start") {
                statusText.value = `第 ${event.step}/${event.maxSteps} 步：正在请求模型…`;
                return;
            }

            if (event.type === "tool_call") {
                statusText.value = `正在调用 ${event.name}`;
                liveTraces.value.push({
                    id: event.id,
                    name: event.name,
                    arguments: event.arguments,
                    ok: true,
                    result: "执行中…"
                });
                return;
            }

            if (event.type === "tool_result") {
                const trace = liveTraces.value.find((item) => item.id === event.id);
                if (trace) {
                    trace.ok = event.ok;
                    trace.result = event.result;
                }
                statusText.value = event.ok ? `${event.name} 已完成` : `${event.name} 失败`;
                return;
            }

            if (event.type === "text_delta") {
                const current = currentAssistant();
                if (current) current.content += event.text;
                statusText.value = "正在生成回答…";
                return;
            }

            if (event.type === "done") {
                const current = currentAssistant();
                if (current) {
                    current.content = event.content;
                    current.toolTraces = event.toolTraces;
                }
                history.value = event.history;
                permissionRequest.value = null;
                statusText.value = event.stoppedByMaxSteps ? `已达到最大步数，循环已停止。` : "";
            }
        });
        stopPermission = window.deskAgent.onPermissionRequest((event) => {
            if (activeRequestId.value && event.requestId !== activeRequestId.value) return;
            permissionRequest.value = event;
            statusText.value = `等待确认：${event.toolName}`;
        });
    }

    function unbindListeners(): void {
        stopLoop?.();
        stopLoop = null;
        stopPermission?.();
        stopPermission = null;
    }

    function bindPermissionListener(): void {
        stopPermission?.();
        stopPermission = window.deskAgent.onPermissionRequest((event) => {
            permissionRequest.value = event;
            statusText.value = `等待确认：${event.toolName}`;
        });
    }

    async function allowPermission(): Promise<void> {
        if (!permissionRequest.value) return;
        const permissionId = permissionRequest.value.permissionId;
        permissionRequest.value = null;
        await window.deskAgent.respondPermission({ permissionId, allowed: true });
    }

    async function denyPermission(): Promise<void> {
        if (!permissionRequest.value) return;
        const permissionId = permissionRequest.value.permissionId;
        permissionRequest.value = null;
        await window.deskAgent.respondPermission({ permissionId, allowed: false });
    }

    async function send(runtime: AgentRuntime = "manual"): Promise<void> {
        const content = draft.value.trim();
        if (!content || isRunning.value) return;

        bindListeners();
        error.value = "";
        status.value = "running";
        statusText.value = "正在请求模型…";
        liveTraces.value = [];
        draft.value = "";
        activeRequestId.value = "";
        permissionRequest.value = null;

        messages.value.push({
            id: createId(),
            role: "user",
            content
        });

        messages.value.push({
            id: createId(),
            role: "assistant",
            content: ""
        });

        try {
            const nextHistory = toPlainHistory([...history.value, { role: "user", content }]);
            const result = await window.deskAgent.runAgentTurn({
                messages: nextHistory,
                runtime
            });
            const current = currentAssistant();

            if (!result.ok) {
                if (current && !current.content) {
                    messages.value.pop();
                }

                permissionRequest.value = null;

                if (result.code === "ABORTED") {
                    status.value = "idle";
                    statusText.value = "";
                    return;
                }

                status.value = "error";
                error.value = result.message;
                statusText.value = "";
                return;
            }

            if (current) {
                current.content = result.content;
                current.toolTraces = result.toolTraces;
            }

            history.value = result.history;
            permissionRequest.value = null;
            status.value = "idle";
            if (!result.stoppedByMaxSteps) {
                statusText.value = "";
            }
        } catch (err) {
            const current = currentAssistant();
            if (current && !current.content) {
                messages.value.pop();
            }

            permissionRequest.value = null;
            status.value = "error";
            error.value = err instanceof Error ? err.message : String(err);
            statusText.value = "";
        }
    }

    async function stop(): Promise<void> {
        if (!isRunning.value) return;
        permissionRequest.value = null;
        statusText.value = "";
        await window.deskAgent.cancelAgentTurn();
    }

    function clearError(): void {
        if (status.value === "error") {
            status.value = "idle";
        }
        error.value = "";
    }

    function resetConversation(): void {
        messages.value = [];
        history.value = [];
        draft.value = "";
        status.value = "idle";
        error.value = "";
        statusText.value = "";
        liveTraces.value = [];
        activeRequestId.value = "";
        permissionRequest.value = null;
    }

    return {
        messages,
        history,
        draft,
        status,
        error,
        statusText,
        liveTraces,
        permissionRequest,
        isRunning,
        canSend,
        send,
        stop,
        clearError,
        resetConversation,
        allowPermission,
        denyPermission,
        unbindListeners,
        bindPermissionListener
    };
});
