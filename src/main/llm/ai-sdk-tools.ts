import { tool, type ToolSet } from "ai";
import { IpcChannels } from "../../shared/ipc";
import { createPermissionRequest, getRiskText, needsPermission } from "../permission";
import { executeToolCall } from "./execute";
import { TOOL_REGISTRY } from "./tools";

type BuildToolsOptions = {
    requestId: string;
    sender: Electron.WebContents;
    signal: AbortSignal;
};

export function buildAiSdkTools(options: BuildToolsOptions): ToolSet {
    return Object.fromEntries(
        Object.entries(TOOL_REGISTRY).map(([name, registered]) => [
            name,
            tool({
                description: registered.definition.function.description,
                inputSchema: registered.schema,
                execute: async (
                    input: unknown,
                    { abortSignal, toolCallId }: { abortSignal?: AbortSignal; toolCallId: string }
                ) => {
                    const rawArguments = JSON.stringify(input ?? {});

                    if (needsPermission(registered.kind)) {
                        const permission = createPermissionRequest({
                            requestId: options.requestId,
                            toolCallId,
                            toolName: name,
                            arguments: rawArguments,
                            risk: getRiskText(name)
                        });

                        if (!options.sender.isDestroyed()) {
                            options.sender.send(IpcChannels.permissionRequest, permission.event);
                        }

                        const allowed = await Promise.race([
                            permission.wait,
                            new Promise<boolean>((resolve) => {
                                const currentSignal = abortSignal ?? options.signal;
                                if (currentSignal.aborted) {
                                    resolve(false);
                                    return;
                                }
                                currentSignal.addEventListener("abort", () => resolve(false), {
                                    once: true
                                });
                            })
                        ]);

                        if (!allowed) {
                            return `用户拒绝了本次 ${name} 操作。未执行该工具，工作区未被修改。`;
                        }
                    }

                    const executed = await executeToolCall(
                        name,
                        rawArguments,
                        abortSignal ?? options.signal
                    );
                    return executed.result;
                }
            })
        ])
    );
}
