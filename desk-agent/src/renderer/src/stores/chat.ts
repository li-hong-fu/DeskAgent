import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { ChatMessage, ChatRequestMessage, ChatUsage } from '../../../shared/ipc'

type ChatStatus = 'idle' | 'streaming' | 'error'

function createId(): string {
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export const useChatStore = defineStore('chat', () => {
    const messages = ref<ChatMessage[]>([])
    const draft = ref('')
    const status = ref<ChatStatus>('idle')
    const error = ref('')
    const activeRequestId = ref('')
    const lastUsage = ref<ChatUsage | null>(null)

    const isStreaming = computed(() => status.value === 'streaming')
    const canSend = computed(() => !isStreaming.value && draft.value.trim().length > 0)

    let stopDelta: (() => void) | null = null
    let stopDone: (() => void) | null = null
    let stopError: (() => void) | null = null

    function bindListeners(): void {
        unbindListeners()

        stopDelta = window.deskAgent.onChatDelta((event) => {
            if (activeRequestId.value && event.requestId !== activeRequestId.value) return

            const current = messages.value[messages.value.length - 1]
            if (!current || current.role !== 'assistant') return
            current.content += event.text
        })

        stopDone = window.deskAgent.onChatDone((event) => {
            if (activeRequestId.value && event.requestId !== activeRequestId.value) return

            const current = messages.value[messages.value.length - 1]
            if (current?.role === 'assistant' && event.content) {
                current.content = event.content
            }

            lastUsage.value = event.usage
            status.value = 'idle'
            activeRequestId.value = ''
        })

        stopError = window.deskAgent.onChatError((event) => {
            if (activeRequestId.value && event.requestId && event.requestId !== activeRequestId.value) {
                return
            }

            if (event.code === 'ABORTED') {
                status.value = 'idle'
                error.value = ''
                activeRequestId.value = ''
                return
            }

            const current = messages.value[messages.value.length - 1]
            if (current?.role === 'assistant' && !current.content) {
                messages.value.pop()
            }

            status.value = 'error'
            error.value = event.message
            activeRequestId.value = ''
        })
    }

    function unbindListeners(): void {
        stopDelta?.()
        stopDone?.()
        stopError?.()
        stopDelta = null
        stopDone = null
        stopError = null
    }

    function buildRequestMessages(): ChatRequestMessage[] {
        return messages.value
            .filter((message) => message.role === 'user' || message.role === 'assistant')
            .filter((message) => message.content.trim().length > 0)
            .map((message) => ({
                role: message.role,
                content: message.content
            }))
    }

    async function send(): Promise<void> {
        const content = draft.value.trim()
        if (!content || isStreaming.value) return

        bindListeners()
        error.value = ''
        status.value = 'streaming'
        draft.value = ''
        activeRequestId.value = ''

        messages.value.push({
            id: createId(),
            role: 'user',
            content
        })

        messages.value.push({
            id: createId(),
            role: 'assistant',
            content: ''
        })

        try {
            const result = await window.deskAgent.startChatStream(buildRequestMessages())

            if (!result.ok) {
                const current = messages.value[messages.value.length - 1]
                if (current?.role === 'assistant' && !current.content) {
                    messages.value.pop()
                }

                if (result.code === 'ABORTED') {
                    status.value = 'idle'
                    activeRequestId.value = ''
                    return
                }

                status.value = 'error'
                error.value = result.message
                activeRequestId.value = ''
                return
            }

            const current = messages.value[messages.value.length - 1]
            if (current?.role === 'assistant' && !current.content && result.content) {
                current.content = result.content
            }

            status.value = 'idle'
            activeRequestId.value = ''
        } catch (err) {
            const current = messages.value[messages.value.length - 1]
            if (current?.role === 'assistant' && !current.content) {
                messages.value.pop()
            }

            status.value = 'error'
            error.value = err instanceof Error ? err.message : String(err)
            activeRequestId.value = ''
        }
    }

    async function stop(): Promise<void> {
        if (!isStreaming.value) return
        await window.deskAgent.cancelChatStream()
    }

    function clearError(): void {
        if (status.value === 'error') {
            status.value = 'idle'
        }
        error.value = ''
    }

    return {
        messages,
        draft,
        status,
        error,
        lastUsage,
        isStreaming,
        canSend,
        send,
        stop,
        clearError,
        unbindListeners
    }
})