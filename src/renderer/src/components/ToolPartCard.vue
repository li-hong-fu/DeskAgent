<script setup lang="ts">
import { computed } from "vue";

const props = defineProps<{
    toolName: string;
    state: string;
    input: unknown;
    output?: unknown;
    errorText?: string;
    waitingConfirm: boolean;
}>();

const statusText = computed(() => {
    if (props.waitingConfirm) return "等待确认";
    if (props.state === "output-available") return "成功";
    if (props.state === "output-error") return "失败";
    return "进行中";
});

const summary = computed(() => {
    if (props.toolName === "read_file" && props.input && typeof props.input === "object") {
        return `读取文件：${String((props.input as { path?: unknown }).path ?? "")}`;
    }
    if (props.toolName === "run_command" && props.input && typeof props.input === "object") {
        return `执行命令：${String((props.input as { command?: unknown }).command ?? "")}`;
    }
    if (props.toolName === "write_file" && props.input && typeof props.input === "object") {
        return `写入文件：${String((props.input as { path?: unknown }).path ?? "")}`;
    }
    if (props.toolName === "list_workspace") {
        return "列出工作区目录";
    }
    return props.toolName;
});
</script>

<template>
    <article class="card" :data-status="statusText">
        <header>
            <strong>{{ summary }}</strong>
            <span>{{ statusText }}</span>
        </header>
        <pre v-if="input">{{ JSON.stringify(input, null, 2) }}</pre>
        <pre v-if="state === 'output-available'">{{
            typeof output === "string" ? output : JSON.stringify(output, null, 2)
        }}</pre>
        <p v-if="state === 'output-error'" class="error">{{ errorText || "工具执行失败" }}</p>
    </article>
</template>

<style scoped>
.card {
    margin: 8px 0;
    padding: 10px 12px;
    border: 1px solid #e5e7eb;
    border-radius: 10px;
    background: #f9fafb;
}

header {
    display: flex;
    justify-content: space-between;
    gap: 12px;
}

pre {
    overflow: auto;
    max-height: 180px;
    margin: 8px 0 0;
    padding: 8px;
    background: #111827;
    color: #f9fafb;
    border-radius: 8px;
    white-space: pre-wrap;
}

.error {
    color: #b91c1c;
}
</style>
