import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { ConfigStatus, PingResult } from '../../../shared/ipc'

export const useAppStore = defineStore('app', () => {
    const pingResult = ref<PingResult | null>(null)
    const pingError = ref('')
    const pinging = ref(false)
    const configStatus = ref<ConfigStatus | null>(null)
    const configError = ref('')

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

    return {
        pingResult,
        pingError,
        pinging,
        configStatus,
        configError,
        apiKeyReady,
        pingMain,
        loadConfigStatus
    }
})