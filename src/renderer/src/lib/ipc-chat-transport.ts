import type { ChatTransport, UIMessage, UIMessageChunk } from "ai";

export class IpcChatTransport implements ChatTransport<UIMessage> {
    async sendMessages({
        chatId,
        messages,
        abortSignal
    }: Parameters<ChatTransport<UIMessage>["sendMessages"]>[0]): Promise<
        ReadableStream<UIMessageChunk>
    > {
        return new ReadableStream<UIMessageChunk>({
            start: (controller) => {
                const stopChunk = window.deskAgent.onUiChatChunk((event) => {
                    if (event.chatId !== chatId) return;
                    controller.enqueue(event.chunk as UIMessageChunk);
                });

                const stopDone = window.deskAgent.onUiChatDone((event) => {
                    if (event.chatId !== chatId) return;
                    cleanup();
                    controller.close();
                });

                const stopError = window.deskAgent.onUiChatError((event) => {
                    if (event.chatId !== chatId) return;
                    cleanup();
                    controller.error(new Error(event.message));
                });

                const cleanup = (): void => {
                    stopChunk();
                    stopDone();
                    stopError();
                };

                abortSignal?.addEventListener("abort", () => {
                    void window.deskAgent.cancelAgentTurn();
                    cleanup();
                    controller.close();
                });

                void window.deskAgent.startUiChat({ chatId, messages }).then((result) => {
                    if (!result.ok && result.code !== "ABORTED") {
                        cleanup();
                        controller.error(new Error(result.message));
                    }
                });
            },
            cancel: () => {
                void window.deskAgent.cancelAgentTurn();
            }
        });
    }

    async reconnectToStream(): Promise<ReadableStream<UIMessageChunk> | null> {
        return null;
    }
}
