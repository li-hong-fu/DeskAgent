<script setup lang="ts">
import { computed } from 'vue'
import { renderMarkdown } from '../lib/markdown'

const props = defineProps<{
    content: string
    streaming: boolean
}>()

const html = computed(() => renderMarkdown(props.content))

async function onClick(event: MouseEvent): Promise<void> {
    const target = event.target
    if (!(target instanceof HTMLElement)) return

    const anchor = target.closest('a')
    if (!anchor) return

    event.preventDefault()
    const href = anchor.getAttribute('href')
    if (!href) return
    await window.deskAgent.openExternal(href)
}
</script>

<template>
    <p v-if="streaming || !content" class="plain">
        {{ content || (streaming ? '...' : '') }}
    </p>
    <div v-else class="markdown" v-html="html" @click="onClick" />
</template>

<style scoped>
.plain,
.markdown {
    margin: 0;
    white-space: normal;
}

.plain {
    white-space: pre-wrap;
}

.markdown :deep(p) {
    margin: 0 0 8px;
}

.markdown :deep(p:last-child) {
    margin-bottom: 0;
}

.markdown :deep(pre) {
    overflow: auto;
    padding: 10px 12px;
    border-radius: 8px;
    background: #111827;
    color: #f9fafb;
}

.markdown :deep(code) {
    font-family: Consolas, "Courier New", monospace;
}

.markdown :deep(ul),
.markdown :deep(ol) {
    margin: 8px 0;
    padding-left: 20px;
}

.markdown :deep(a) {
    color: #2563eb;
}
</style>