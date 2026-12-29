<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useAppStore } from './stores/app'

const appStore = useAppStore()
const nodeAccess = ref('尚未检测')

onMounted(async () => {
  const rendererRequire = (globalThis as { require?: unknown }).require
  nodeAccess.value =
    typeof rendererRequire === 'function'
      ? '检测到 require，当前渲染进程不安全'
      : '未检测到 require，渲染进程不能直接使用 Node'

  await appStore.loadConfigStatus()
})

onBeforeUnmount(() => {
  appStore.unbindStreamListeners()
})
</script>

<template>
  <main class="page">
    <h1>DeskAgent</h1>
    <p>Day 5：流式输出与 IPC 推送。</p>

    <section class="card">
      <h2>模型配置</h2>
      <p v-if="appStore.configError" class="error">{{ appStore.configError }}</p>
      <template v-else-if="appStore.configStatus">
        <p>
          API Key：
          <strong :class="appStore.apiKeyReady ? 'ok' : 'error'">
            {{ appStore.apiKeyReady ? '已配置' : '未配置' }}
          </strong>
        </p>
        <p>模型：{{ appStore.configStatus.model }}</p>
      </template>
    </section>

    <section class="card">
      <h2>流式输出</h2>
      <textarea v-model="appStore.chatInput" rows="4" placeholder="输入要发给模型的话" />
      <div class="actions">
        <button type="button" :disabled="appStore.streaming || !appStore.apiKeyReady" @click="appStore.startStream">
          {{ appStore.streaming ? '正在流式生成...' : '开始流式输出' }}
        </button>
        <button type="button" class="secondary" :disabled="!appStore.streaming" @click="appStore.cancelStream">
          取消
        </button>
      </div>

      <div class="reply">
        <p><strong>实时回复：</strong></p>
        <p>{{ appStore.streamText || (appStore.streaming ? '等待第一段内容...' : '尚未开始') }}</p>
        <p v-if="appStore.streamFinishReason || appStore.streamUsage" class="meta">
          finish_reason：{{ appStore.streamFinishReason ?? 'unknown' }}
          ｜ tokens：{{ appStore.streamUsage?.totalTokens ?? 'unknown' }}
        </p>
      </div>

      <p v-if="appStore.streamError" class="error">{{ appStore.streamError }}</p>
    </section>

    <section class="card">
      <h2>非流式对照</h2>
      <button type="button" :disabled="appStore.chatting || !appStore.apiKeyReady" @click="appStore.sendTestMessage">
        {{ appStore.chatting ? '正在请求...' : '发送测试消息' }}
      </button>
      <div v-if="appStore.chatResult?.ok" class="reply">
        <p>{{ appStore.chatResult.content }}</p>
      </div>
      <p v-else-if="appStore.chatResult && !appStore.chatResult.ok" class="error">
        {{ appStore.chatResult.message }}
      </p>
    </section>

    <section class="card">
      <h2>安全检测</h2>
      <p>{{ nodeAccess }}</p>
      <p>页面只接收主进程推送的文本增量，不解析 SSE，也不接触 API Key。</p>
    </section>
  </main>
</template>

<style scoped>
.page {
  max-width: 720px;
  margin: 48px auto;
  padding: 0 24px;
  font-family: "Segoe UI", sans-serif;
  color: #1f2937;
}

.card {
  margin-top: 24px;
  padding: 16px 20px;
  border: 1px solid #e5e7eb;
  border-radius: 12px;
}

textarea {
  width: 100%;
  box-sizing: border-box;
  margin-bottom: 12px;
  padding: 10px 12px;
  border: 1px solid #d1d5db;
  border-radius: 8px;
  resize: vertical;
  font: inherit;
}

.actions {
  display: flex;
  gap: 8px;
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

button:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.reply {
  margin-top: 16px;
  padding: 12px;
  background: #f8fafc;
  border-radius: 8px;
  white-space: pre-wrap;
}

.meta {
  color: #6b7280;
  font-size: 13px;
}

.ok {
  color: #047857;
}

.error {
  color: #b91c1c;
}
</style>