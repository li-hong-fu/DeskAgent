import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type {
    ChatMessage,
    ChatRequestMessage
} from '../../../shared/ipc'

type ChatStatus = 'idle' | 'running' | 'error'

function createId(): string {
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export const useChatStore = defineStore('chat', () => {
    const messages = ref<ChatMessage[]>([])
    const draft = ref('')
    const status = ref<ChatStatus>('idle')
    const error = ref('')
    const statusText = ref('')
    const activeRequestId = ref('')

    const isRunning = computed(() => status.value === 'running')
    const canSend = computed(() => !isRunning.value && draft.value.trim().length > 0)

    let stopStatus: (() => void) | null = null

    function bindListeners(): void {
        unbindListeners()
        stopStatus = window.deskAgent.onAgentTurnStatus((event) => {
            if (activeRequestId.value && event.requestId !== activeRequestId.value) return
            statusText.value = event.text
        })
    }

    function unbindListeners(): void {
        stopStatus?.()
        stopStatus = null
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
        if (!content || isRunning.value) return

        bindListeners()
        error.value = ''
        status.value = 'running'
        statusText.value = '正在请求模型…'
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

        const result = await window.deskAgent.runAgentTurn(buildRequestMessages())
        const current = messages.value[messages.value.length - 1]

        if (!result.ok) {
            if (current?.role === 'assistant' && !current.content) {
                messages.value.pop()
            }

            if (result.code === 'ABORTED') {
                status.value = 'idle'
                statusText.value = ''
                return
            }

            status.value = 'error'
            error.value = result.message
            statusText.value = ''
            return
        }

        activeRequestId.value = result.requestId

        if (current?.role === 'assistant') {
            current.content = result.content
            current.toolTraces = result.toolTraces
        }

        status.value = 'idle'
        statusText.value = result.stoppedForLoop
            ? '本轮在第二次工具调用前停止。完整循环见第 10 章。'
            : ''
    }

    async function stop(): Promise<void> {
        if (!isRunning.value) return
        await window.deskAgent.cancelAgentTurn()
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
        statusText,
        isRunning,
        canSend,
        send,
        stop,
        clearError,
        unbindListeners
    }
})