import type { PermissionRequestEvent } from "../shared/ipc";

type PendingPermission = {
    requestId: string;
    resolve: (allowed: boolean) => void;
};

const pending = new Map<string, PendingPermission>();

function createPermissionId(): string {
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function createPermissionRequest(input: {
    requestId: string;
    toolCallId: string;
    toolName: string;
    arguments: string;
    risk: string;
}): { event: PermissionRequestEvent; wait: Promise<boolean> } {
    const permissionId = createPermissionId();

    const wait = new Promise<boolean>((resolve) => {
        pending.set(permissionId, {
            requestId: input.requestId,
            resolve
        });
    });

    return {
        event: {
            requestId: input.requestId,
            permissionId,
            toolCallId: input.toolCallId,
            toolName: input.toolName,
            arguments: input.arguments,
            risk: input.risk
        },
        wait
    };
}

export function resolvePermission(permissionId: string, allowed: boolean): boolean {
    const current = pending.get(permissionId);
    if (!current) return false;
    pending.delete(permissionId);
    current.resolve(allowed);
    return true;
}

export function rejectPermissionsForRequest(requestId: string): void {
    for (const [permissionId, current] of pending.entries()) {
        if (current.requestId !== requestId) continue;
        pending.delete(permissionId);
        current.resolve(false);
    }
}

export function rejectAllPermissions(): void {
    for (const [permissionId, current] of pending.entries()) {
        pending.delete(permissionId);
        current.resolve(false);
    }
}

export function getRiskText(toolName: string): string {
    if (toolName === "write_file") {
        return "将新建或覆盖工作区中的文件。";
    }
    if (toolName === "apply_patch") {
        return "将修改工作区中的文件内容。";
    }
    if (toolName === "run_command") {
        return "将在当前工作区执行一条外部命令。";
    }
    return "该操作可能改变工作区状态。";
}

export function needsPermission(kind: string | null): boolean {
    return kind === "write" || kind === "command";
}
