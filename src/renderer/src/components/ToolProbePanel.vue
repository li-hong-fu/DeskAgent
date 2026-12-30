<script setup lang="ts">
import { computed, ref } from 'vue'
import type { ProbeToolCallResult, ToolChoice } from '../../../shared/ipc'

const userText = ref('现在几点了？请给出准确时间。')
const toolChoice = ref<ToolChoice>('auto')
const loading = ref(false)
const result = ref<ProbeToolCallResult | null>(null)

const firstCall = computed(() => {
    if (!result.value || !result.value.ok) return null
    return result.value.toolCalls[0] ?? null
})

async function runProbe(): Promise<void> {
    loading.value = true
    result.value = null

    try {
        result.value = await window.deskAgent.probeToolCall({
            userText: userText.value,
            toolChoice: toolChoice.value
        })
    } catch (error) {
        result.value = {
            ok: false,
            code: 'UNKNOWN_ERROR',
            message: error instanceof Error ? error.message : String(error)
        }
    } finally {
        loading.value = false
    }
}
</script>

<template>
    <section class="panel">
        <h2>Day 8 工具协议实验室</h2>
        <p>今天只观察模型会不会提出调用，不执行工具，也不回填结果。</p>

        <label>
            问题
            <textarea v-model="userText" rows="3" />
        </label>

        <label>
            tool_choice
            <select v-model="toolChoice">
                <option value="auto">auto</option>
                <option value="none">none</option>
            </select>
        </label>

        <button type="button" :disabled="loading" @click="runProbe">
            {{ loading ? '正在请求...' : '发起非流式工具实验' }}
        </button>

        <div v-if="result && !result.ok" class="error">{{ result.message }}</div>

        <div v-else-if="result && result.ok" class="result">
            <p>finish_reason：{{ result.finishReason ?? 'unknown' }}</p>
            <p>assistant content：{{ result.content || '（空）' }}</p>

            <div v-if="firstCall" class="call">
                <p><strong>第一次 tool call</strong></p>
                <p>id：{{ firstCall.id }}</p>
                <p>name：{{ firstCall.name }}</p>
                <p>arguments：{{ firstCall.arguments }}</p>
            </div>
            <p v-else>这次没有返回 tool_calls。</p>

            <details>
                <summary>查看 request JSON</summary>
                <pre>{{ result.requestJson }}</pre>
            </details>
            <details>
                <summary>查看 response JSON</summary>
                <pre>{{ result.responseJson }}</pre>
            </details>
        </div>
    </section>
</template>

<style scoped>
.panel {
    margin: 16px 20px;
    padding: 16px;
    border: 1px solid #e5e7eb;
    border-radius: 12px;
    background: #fff;
}

label {
    display: block;
    margin: 12px 0;
    font-size: 13px;
    color: #4b5563;
}

textarea,
select {
    display: block;
    width: 100%;
    box-sizing: border-box;
    margin-top: 6px;
    padding: 8px 10px;
    border: 1px solid #d1d5db;
    border-radius: 8px;
    font: inherit;
}

button {
    padding: 8px 14px;
    border: 0;
    border-radius: 8px;
    background: #2563eb;
    color: white;
    cursor: pointer;
}

button:disabled {
    opacity: 0.6;
}

.call,
.result {
    margin-top: 12px;
}

pre {
    overflow: auto;
    padding: 12px;
    background: #111827;
    color: #f9fafb;
    border-radius: 8px;
    white-space: pre-wrap;
}

.error {
    color: #b91c1c;
}
</style>