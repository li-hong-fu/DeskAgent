import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { ConfigStatus, PingResult } from '../../../shared/ipc'

export const useAppStore = defineStore('app', () => {
    const pingResult = ref<PingResult | null>(null)
    const pingError = ref('')
    const pinging = ref(false)
    const configStatus = ref<ConfigStatus | null>(null)
    const configError = ref('')
    const chatInput = ref('用一句话介绍你自己。')
    const chatResult = ref<ChatOnceResult | null>(null)
    const chatting = ref(false)

    const apiKeyReady = computed(() => configStatus.value?.hasApiKey === true)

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
        pingMain,
        loadConfigStatus,
        sendTestMessage
    }
})