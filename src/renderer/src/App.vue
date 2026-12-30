<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { parseCommandTrace, type CommandTraceView } from "./lib/command-trace";
import type { AgentRuntime } from "../../shared/ipc";
import { useAppStore } from "./stores/app";
import { useChatStore } from "./stores/chat";
import AiSdkChat from "./components/AiSdkChat.vue";
import AssistantMessage from "./components/AssistantMessage.vue";
import PermissionDialog from "./components/PermissionDialog.vue";
import ToolProbePanel from "./components/ToolProbePanel.vue";

const appStore = useAppStore();
const chatStore = useChatStore();
const listRef = ref<HTMLElement | null>(null);
const aiChatKey = ref(0);

const invalidArgResult = ref("");

async function runInvalidArgTest(): Promise<void> {
    const result = await window.deskAgent.debugExecuteTool({
        name: "run_command",
        arguments: '{"command":"git status & dir"}'
    });
    invalidArgResult.value = result.result;
}

async function scrollToBottom(): Promise<void> {
    await nextTick();
    const el = listRef.value;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
}

async function onSend(): Promise<void> {
    await chatStore.send(appStore.runtime);
}

function onKeydown(event: KeyboardEvent): void {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        void onSend();
    }
}

function clearBothConversations(): void {
    chatStore.resetConversation();
    aiChatKey.value += 1;
}

async function onChooseWorkspace(): Promise<void> {
    const changed = await appStore.chooseWorkspace();
    if (changed) {
        clearBothConversations();
    }
}

function onRuntimeChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    if (value !== "manual" && value !== "ai-sdk") return;
    if (value === appStore.runtime) return;
    void chatStore.stop();
    appStore.setRuntime(value as AgentRuntime);
    clearBothConversations();
    if (value === "ai-sdk") {
        chatStore.bindPermissionListener();
    }
}

function commandView(result: string): CommandTraceView | null {
    return parseCommandTrace(result);
}

onMounted(async () => {
    await appStore.loadConfigStatus();
    await appStore.loadWorkspace();
    if (appStore.runtime === "ai-sdk") {
        chatStore.bindPermissionListener();
    }
    await scrollToBottom();
});

onBeforeUnmount(() => {
    chatStore.unbindListeners();
});

watch(
    () => chatStore.messages.map((message) => message.content).join("\n"),
    () => {
        void scrollToBottom();
    }
);
</script>

<template>
    <div class="shell">
        <header class="topbar">
            <div>
                <h1>DeskAgent</h1>
                <p>桌面工作区助理 · Tool Parts UI</p>
            </div>
            <div class="status">
                <span :class="appStore.apiKeyReady ? 'ok' : 'error'">
                    API Key {{ appStore.apiKeyReady ? "已配置" : "未配置" }}
                </span>
                <span>模型 {{ appStore.configStatus?.model ?? "-" }}</span>
            </div>
        </header>

        <section class="workspace-bar">
            <p>工作区：{{ appStore.workspaceRoot || "未设置" }}</p>
            <button type="button" @click="onChooseWorkspace">选择工作区</button>
            <label class="runtime-switch">
                运行时
                <select :value="appStore.runtime" @change="onRuntimeChange">
                    <option value="manual">手写循环</option>
                    <option value="ai-sdk">AI SDK</option>
                </select>
            </label>
            <p v-if="appStore.workspaceError" class="error">{{ appStore.workspaceError }}</p>
        </section>

        <details class="probe-wrap">
            <summary>Day 8 工具协议实验室</summary>
            <ToolProbePanel />
        </details>

        <AiSdkChat v-if="appStore.runtime === 'ai-sdk'" :key="aiChatKey" />

        <main v-else ref="listRef" class="message-list">
            <p v-if="chatStore.messages.length === 0" class="empty">
                开始提问吧。Enter 发送，Shift+Enter 换行。
            </p>

            <article
                v-for="message in chatStore.messages"
                :key="message.id"
                class="bubble"
                :class="message.role"
            >
                <header>{{ message.role === "user" ? "你" : "助手" }}</header>
                <p v-if="message.role === 'user'">{{ message.content }}</p>
                <ul
                    v-if="
                        message.role === 'assistant' &&
                        (message.toolTraces?.length ||
                            (chatStore.isRunning &&
                                message.id ===
                                    chatStore.messages[chatStore.messages.length - 1]?.id &&
                                chatStore.liveTraces.length))
                    "
                    class="traces"
                >
                    <li
                        v-for="trace in message.toolTraces?.length
                            ? message.toolTraces
                            : chatStore.liveTraces"
                        :key="trace.id"
                    >
                        <strong>{{ trace.name }}</strong>
                        <span>{{
                            trace.result === "执行中…" ? "执行中" : trace.ok ? "成功" : "失败"
                        }}</span>
                        <template v-if="trace.name === 'run_command' && commandView(trace.result)">
                            <p>命令：{{ commandView(trace.result)?.command }}</p>
                            <p>退出码：{{ commandView(trace.result)?.exitCode ?? "unknown" }}</p>
                            <p v-if="commandView(trace.result)?.timedOut">命令已超时。</p>
                            <p v-if="commandView(trace.result)?.truncated">输出已截断。</p>
                            <p>stdout 摘要</p>
                            <pre>{{ commandView(trace.result)?.stdout || "（空）" }}</pre>
                            <p>stderr 摘要</p>
                            <pre>{{ commandView(trace.result)?.stderr || "（空）" }}</pre>
                        </template>
                        <pre v-else>{{ trace.result }}</pre>
                    </li>
                </ul>
                <AssistantMessage
                    v-if="message.role === 'assistant'"
                    :content="message.content"
                    :streaming="
                        chatStore.isRunning &&
                        message.id === chatStore.messages[chatStore.messages.length - 1]?.id
                    "
                />
            </article>
        </main>

        <footer v-if="appStore.runtime === 'manual'" class="composer">
            <p v-if="chatStore.statusText" class="status-line">{{ chatStore.statusText }}</p>
            <p v-if="chatStore.error" class="error">
                {{ chatStore.error }}
                <button type="button" class="link" @click="chatStore.clearError">关闭</button>
            </p>

            <textarea
                v-model="chatStore.draft"
                rows="3"
                :disabled="!appStore.apiKeyReady"
                placeholder="输入消息"
                @keydown="onKeydown"
            />

            <div class="actions">
                <button
                    type="button"
                    :disabled="!appStore.apiKeyReady || !chatStore.canSend"
                    @click="onSend"
                >
                    发送
                </button>
                <button
                    type="button"
                    class="secondary"
                    :disabled="!chatStore.isRunning"
                    @click="chatStore.stop"
                >
                    停止生成
                </button>
            </div>
        </footer>

        <button type="button" class="ghost" @click="runInvalidArgTest">自测：非法参数</button>
        <pre v-if="invalidArgResult">{{ invalidArgResult }}</pre>

        <PermissionDialog
            v-if="chatStore.permissionRequest"
            :request="chatStore.permissionRequest"
            @allow="chatStore.allowPermission"
            @deny="chatStore.denyPermission"
        />
    </div>
</template>

<style scoped>
.shell {
    height: 100vh;
    display: grid;
    grid-template-rows: auto auto 1fr auto;
    background: #f3f4f6;
    color: #111827;
    font-family: "Segoe UI", sans-serif;
}

.shell :deep(.chat) {
    min-height: 0;
    height: 100%;
}

.workspace-bar {
    padding: 10px 20px;
    background: white;
    border-bottom: 1px solid #e5e7eb;
}

.workspace-bar p {
    margin: 0 0 8px;
    color: #6b7280;
    font-size: 13px;
}

.runtime-switch {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    margin: 8px 0 0 12px;
    color: #6b7280;
    font-size: 13px;
}

.runtime-switch select {
    padding: 6px 8px;
    border: 1px solid #d1d5db;
    border-radius: 8px;
    font: inherit;
    background: white;
}

.topbar,
.composer {
    padding: 16px 20px;
    background: white;
    border-bottom: 1px solid #e5e7eb;
}

.composer {
    border-bottom: 0;
    border-top: 1px solid #e5e7eb;
}

.topbar {
    display: flex;
    justify-content: space-between;
    gap: 16px;
    align-items: center;
}

h1 {
    margin: 0;
    font-size: 20px;
}

.topbar p,
.status,
.empty {
    margin: 4px 0 0;
    color: #6b7280;
    font-size: 13px;
}

.status {
    display: flex;
    gap: 12px;
}

.message-list {
    overflow: auto;
    padding: 20px;
}

.bubble {
    max-width: 720px;
    margin-bottom: 12px;
    padding: 12px 14px;
    border-radius: 12px;
    background: white;
    white-space: pre-wrap;
}

.bubble.user {
    margin-left: auto;
    background: #dbeafe;
}

.bubble header {
    margin-bottom: 6px;
    color: #6b7280;
    font-size: 12px;
}

.bubble p {
    margin: 0;
}

textarea {
    width: 100%;
    box-sizing: border-box;
    padding: 10px 12px;
    border: 1px solid #d1d5db;
    border-radius: 8px;
    resize: none;
    font: inherit;
}

.actions {
    display: flex;
    gap: 8px;
    margin-top: 10px;
}

button {
    padding: 8px 14px;
    border: 0;
    border-radius: 8px;
    background: #2563eb;
    color: white;
    cursor: pointer;
}

button.secondary {
    background: #4b5563;
}

button.link {
    margin-left: 8px;
    padding: 0;
    background: transparent;
    color: #b91c1c;
}

button:disabled {
    opacity: 0.6;
    cursor: not-allowed;
}

.ok {
    color: #047857;
}

.error {
    color: #b91c1c;
}
</style>
