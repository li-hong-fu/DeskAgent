import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { ConfigStatus } from '../../../shared/ipc'

export const useAppStore = defineStore('app', () => {
    const configStatus = ref<ConfigStatus | null>(null)
    const configError = ref('')

    const apiKeyReady = computed(() => configStatus.value?.hasApiKey === true)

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
        configStatus,
        configError,
        apiKeyReady,
        loadConfigStatus
    }
})