<script setup lang="ts">
import { useChat } from "@ai-sdk/vue";
import { getToolName, isToolUIPart } from "ai";
import { computed, ref } from "vue";
import { IpcChatTransport } from "../lib/ipc-chat-transport";
import { useChatStore } from "../stores/chat";
import AssistantMessage from "./AssistantMessage.vue";
import ToolPartCard from "./ToolPartCard.vue";

const draft = ref("");
const chatStore = useChatStore();
const transport = new IpcChatTransport();

const { messages, sendMessage, status, error, stop } = useChat({
    transport
});

const busy = computed(() => status.value === "submitted" || status.value === "streaming");

function toolNameFromPart(type: string): string {
    return type.startsWith("tool-") ? type.slice(5) : type;
}

function isWaitingConfirm(part: { toolCallId?: string; type: string }): boolean {
    const request = chatStore.permissionRequest;
    if (!request) return false;
    return (
        request.toolCallId === part.toolCallId || request.toolName === toolNameFromPart(part.type)
    );
}

async function onSend(): Promise<void> {
    const text = draft.value.trim();
    if (!text || busy.value) return;
    draft.value = "";
    await sendMessage({ text });
}

async function onStop(): Promise<void> {
    stop();
    await chatStore.stop();
}
</script>

<template>
    <section class="chat">
        <div class="list">
            <article
                v-for="message in messages"
                :key="message.id"
                class="message"
                :data-role="message.role"
            >
                <template v-for="(part, index) in message.parts" :key="`${message.id}-${index}`">
                    <p v-if="message.role === 'user' && part.type === 'text'">{{ part.text }}</p>
                    <AssistantMessage
                        v-else-if="part.type === 'text'"
                        :content="part.text"
                        :streaming="busy && part.state === 'streaming'"
                    />
                    <ToolPartCard
                        v-else-if="isToolUIPart(part)"
                        :tool-name="getToolName(part)"
                        :state="part.state"
                        :input="part.input"
                        :output="'output' in part ? part.output : undefined"
                        :error-text="'errorText' in part ? part.errorText : undefined"
                        :waiting-confirm="isWaitingConfirm(part)"
                    />
                </template>
            </article>
        </div>

        <p v-if="error" class="error">{{ error.message }}</p>

        <form class="composer" @submit.prevent="onSend">
            <textarea
                v-model="draft"
                rows="3"
                :disabled="busy"
                @keydown.enter.exact.prevent="onSend"
            />
            <button v-if="busy" type="button" @click="onStop">停止</button>
            <button v-else type="submit" :disabled="!draft.trim()">发送</button>
        </form>
    </section>
</template>

<style scoped>
.chat {
    min-height: 0;
    display: grid;
    grid-template-rows: 1fr auto;
    overflow: hidden;
}

.list {
    overflow: auto;
    padding: 20px;
}

.message {
    max-width: 720px;
    margin-bottom: 12px;
}

.message[data-role="user"] {
    margin-left: auto;
}

.message[data-role="user"] p {
    margin: 0;
    padding: 12px 14px;
    border-radius: 12px;
    background: #dbeafe;
    white-space: pre-wrap;
}

.composer {
    padding: 16px 20px;
    background: white;
    border-top: 1px solid #e5e7eb;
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

button {
    margin-top: 10px;
    padding: 8px 14px;
    border: 0;
    border-radius: 8px;
    background: #2563eb;
    color: white;
    cursor: pointer;
}

button:disabled {
    opacity: 0.6;
    cursor: not-allowed;
}

.error {
    margin: 0 20px 8px;
    color: #b91c1c;
}
</style>
