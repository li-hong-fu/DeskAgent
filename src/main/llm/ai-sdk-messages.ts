import type { ModelMessage } from "ai";
import type { AgentHistoryMessage } from "../../shared/ipc";

export function toModelMessages(history: AgentHistoryMessage[]): ModelMessage[] {
    const messages: ModelMessage[] = [];

    for (const item of history) {
        if (item.role === "user") {
            messages.push({
                role: "user",
                content: item.content
            });
            continue;
        }

        if (item.role === "assistant") {
            messages.push({
                role: "assistant",
                content: item.content
            });
        }
    }

    return messages;
}
