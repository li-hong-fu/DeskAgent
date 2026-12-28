import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { PingResult } from '../../../shared/ipc'

export const useAppStore = defineStore('app', () => {
    const pingResult = ref<PingResult | null>(null)
    const pingError = ref('')
    const pinging = ref(false)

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

    return {
        pingResult,
        pingError,
        pinging,
        pingMain
    }
})