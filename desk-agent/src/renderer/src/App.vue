<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useAppStore } from './stores/app'

const appStore = useAppStore()
const nodeAccess = ref('尚未检测')

onMounted(async () => {
  const rendererRequire = (globalThis as { require?: unknown }).require
  nodeAccess.value = typeof rendererRequire === 'function'
    ? '检测到 require，当前渲染进程不安全'
    : '未检测到 require，渲染进程不能直接使用 Node'

  await appStore.loadConfigStatus()
})
</script>

<template>
  <main class="page">
    <h1>DeskAgent</h1>
    <p>Day 4：第一次非流式调用 DeepSeek。</p>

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
        <p>Base URL：{{ appStore.configStatus.baseUrl }}</p>
        <p>模型：{{ appStore.configStatus.model }}</p>
      </template>
    </section>

    <section class="card">
      <h2>发送测试消息</h2>
      <textarea v-model="appStore.chatInput" rows="4" placeholder="输入要发给模型的话" />
      <button type="button" :disabled="appStore.chatting || !appStore.apiKeyReady" @click="appStore.sendTestMessage">
        {{ appStore.chatting ? '正在请求...' : '发送测试消息' }}
      </button>

      <p v-if="!appStore.apiKeyReady" class="error">
        未配置 API Key，已禁用发送。请先完成第 3 章的 .env 配置。
      </p>

      <div v-if="appStore.chatResult?.ok" class="reply">
        <p><strong>模型回复：</strong></p>
        <p>{{ appStore.chatResult.content }}</p>
        <p class="meta">
          模型：{{ appStore.chatResult.model }}
          ｜ finish_reason：{{ appStore.chatResult.finishReason ?? 'unknown' }}
          ｜ tokens：{{ appStore.chatResult.usage?.totalTokens ?? 'unknown' }}
        </p>
      </div>

      <p v-else-if="appStore.chatResult && !appStore.chatResult.ok" class="error">
        {{ appStore.chatResult.message }}
      </p>
    </section>

    <section class="card">
      <h2>IPC 检测</h2>
      <button type="button" :disabled="appStore.pinging" @click="appStore.pingMain">
        {{ appStore.pinging ? '正在 ping...' : 'Ping 主进程' }}
      </button>
      <p v-if="appStore.pingResult">
        主进程返回：{{ appStore.pingResult.message }} ，时间 {{ appStore.pingResult.at }}
      </p>
      <p v-if="appStore.pingError" class="error">{{ appStore.pingError }}</p>
    </section>

    <section class="card">
      <h2>安全检测</h2>
      <p>{{ nodeAccess }}</p>
      <p>页面只把用户文本交给主进程，不接触 API Key。</p>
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
