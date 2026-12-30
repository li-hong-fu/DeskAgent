import { defineStore } from "pinia";
import { computed, ref } from "vue";
import type { AgentRuntime, ConfigStatus } from "../../../shared/ipc";

export const useAppStore = defineStore("app", () => {
    const configStatus = ref<ConfigStatus | null>(null);
    const configError = ref("");

    const apiKeyReady = computed(() => configStatus.value?.hasApiKey === true);

    async function loadConfigStatus(): Promise<void> {
        configError.value = "";

        try {
            configStatus.value = await window.deskAgent.getConfigStatus();
        } catch (error) {
            configStatus.value = null;
            configError.value = error instanceof Error ? error.message : String(error);
        }
    }

    const workspaceRoot = ref("");
    const workspaceError = ref("");

    async function loadWorkspace(): Promise<void> {
        workspaceError.value = "";
        try {
            const status = await window.deskAgent.getWorkspace();
            workspaceRoot.value = status.workspaceRoot;
        } catch (error) {
            workspaceError.value = error instanceof Error ? error.message : String(error);
        }
    }

    async function chooseWorkspace(): Promise<boolean> {
        workspaceError.value = "";
        const result = await window.deskAgent.selectWorkspace();
        if (!result.ok) {
            if (!result.canceled) workspaceError.value = result.message;
            return false;
        }
        workspaceRoot.value = result.workspaceRoot;
        return true;
    }

    const runtime = ref<AgentRuntime>("manual");

    function setRuntime(next: AgentRuntime): void {
        runtime.value = next;
    }

    return {
        configStatus,
        configError,
        apiKeyReady,
        loadConfigStatus,
        workspaceRoot,
        workspaceError,
        loadWorkspace,
        chooseWorkspace,
        runtime,
        setRuntime
    };
});
