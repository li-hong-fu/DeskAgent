<script setup lang="ts">
import type { PermissionRequestEvent } from "../../../shared/ipc";

defineProps<{
    request: PermissionRequestEvent;
}>();

const emit = defineEmits<{
    allow: [];
    deny: [];
}>();
</script>

<template>
    <div class="mask">
        <section class="dialog">
            <h2>需要确认危险操作</h2>
            <p>工具：{{ request.toolName }}</p>
            <p>风险：{{ request.risk }}</p>
            <p>参数：</p>
            <pre>{{ request.arguments }}</pre>
            <div class="actions">
                <button type="button" class="deny" @click="emit('deny')">拒绝</button>
                <button type="button" class="allow" @click="emit('allow')">本次允许</button>
            </div>
        </section>
    </div>
</template>

<style scoped>
.mask {
    position: fixed;
    inset: 0;
    background: rgba(15, 23, 42, 0.45);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 20;
}

.dialog {
    width: min(560px, calc(100vw - 32px));
    background: white;
    border-radius: 12px;
    padding: 20px;
}

pre {
    overflow: auto;
    max-height: 220px;
    padding: 12px;
    background: #111827;
    color: #f9fafb;
    border-radius: 8px;
    white-space: pre-wrap;
}

.actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 16px;
}

button {
    border: 0;
    border-radius: 8px;
    padding: 8px 14px;
    cursor: pointer;
}

.deny {
    background: #e5e7eb;
}

.allow {
    background: #2563eb;
    color: white;
}
</style>
