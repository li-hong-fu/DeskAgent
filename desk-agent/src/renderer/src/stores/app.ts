import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type {
    ChatOnceResult,
    ChatUsage,
    ConfigStatus,
    PingResult
} from '../../../shared/ipc'

export const useAppStore = defineStore('app', () => {
    const pingResult = ref<PingResult | null>(null)
    const pingError = ref('')
    const pinging = ref(false)
    const configStatus = ref<ConfigStatus | null>(null)
    const configError = ref('')
    const chatInput = ref('用一句话介绍你自己。')
    const chatResult = ref<ChatOnceResult | null>(null)
    const chatting = ref(false)

    const streamText = ref('')
    const streamError = ref('')
    const streaming = ref(false)
    const streamUsage = ref<ChatUsage | null>(null)
    const streamFinishReason = ref<string | null>(null)
    const activeRequestId = ref('')

    const apiKeyReady = computed(() => configStatus.value?.hasApiKey === true)

    let stopDelta: (() => void) | null = null
    let stopDone: (() => void) | null = null
    let stopError: (() => void) | null = null

    function bindStreamListeners(): void {
        unbindStreamListeners()

        stopDelta = window.deskAgent.onChatDelta((event) => {
            if (activeRequestId.value && event.requestId !== activeRequestId.value) return
            streamText.value += event.text
        })

        stopDone = window.deskAgent.onChatDone((event) => {
            if (activeRequestId.value && event.requestId !== activeRequestId.value) return
            streamText.value = event.content || streamText.value
            streamUsage.value = event.usage
            streamFinishReason.value = event.finishReason
            streaming.value = false
        })

        stopError = window.deskAgent.onChatError((event) => {
            if (activeRequestId.value && event.requestId && event.requestId !== activeRequestId.value) {
                return
            }
            streamError.value = event.message
            streaming.value = false
        })
    }

    function unbindStreamListeners(): void {
        stopDelta?.()
        stopDone?.()
        stopError?.()
        stopDelta = null
        stopDone = null
        stopError = null
    }

    async function pingMain(): Promise<void> {
        pinging.value = true
        pingError.value = ''
        try {
            pingResult.value = await window.deskAgent.ping()
        } catch (error) {
            pingResult.value = null
            pingError.value = error instanceof Error ? error.message : String(error)
        } finally {
            pinging.value = false
        }
    }

    async function loadConfigStatus(): Promise<void> {
        configError.value = ''

        try {
            configStatus.value = await window.deskAgent.getConfigStatus()
        } catch (error) {
            configStatus.value = null
            configError.value = error instanceof Error ? error.message : String(error)
        }
    }

    async function sendTestMessage(): Promise<void> {
        chatting.value = true
        chatResult.value = null

        try {
            chatResult.value = await window.deskAgent.chatOnce(chatInput.value)
        } catch (error) {
            chatResult.value = {
                ok: false,
                code: 'UNKNOWN_ERROR',
                message: error instanceof Error ? error.message : String(error)
            }
        } finally {
            chatting.value = false
        }
    }

    async function startStream(): Promise<void> {
        bindStreamListeners()
        streaming.value = true
        streamText.value = ''
        streamError.value = ''
        streamUsage.value = null
        streamFinishReason.value = null
        activeRequestId.value = ''

        const result = await window.deskAgent.startChatStream(chatInput.value)
        if (!result.ok) {
            streamError.value = result.message
            streaming.value = false
            return
        }

        activeRequestId.value = result.requestId
    }

    async function cancelStream(): Promise<void> {
        await window.deskAgent.cancelChatStream()
    }

    return {
        pingResult,
        pingError,
        pinging,
        configStatus,
        configError,
        apiKeyReady,
        chatInput,
        chatResult,
        chatting,
        streamText,
        streamError,
        streaming,
        streamUsage,
        streamFinishReason,
        pingMain,
        loadConfigStatus,
        sendTestMessage,
        startStream,
        cancelStream,
        unbindStreamListeners
    }
})