<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useAppStore } from './stores/app'

const appStore = useAppStore()
const nodeAccess = ref('尚未检测')

onMounted(() => {
  const rendererRequire = (globalThis as { require?: unknown }).require
  nodeAccess.value = typeof rendererRequire === 'function'
    ? '检测到 require，当前渲染进程不安全'
    : '未检测到 require，渲染进程不能直接使用 Node'
})
</script>

<template>
  <main class="page">
    <h1>DeskAgent</h1>
    <p>Day 2：Electron + Vue 3 + TypeScript 工程已启动。</p>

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
      <p>页面只能通过 <code>window.deskAgent</code> 调用主进程。</p>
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

.error {
  color: #b91c1c;
}
</style>
