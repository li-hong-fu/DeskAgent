import { ipcMain, shell } from 'electron'
import {
    IpcChannels,
    type ChatRequestMessage,
    type ChatOnceResult,
    type ChatStreamStartResult,
    type ConfigStatus,
    type PingResult
} from '../../shared/ipc'
import type { DeepSeekEnv } from '../env'
import { hasApiKey } from '../env'
import { chatOnce } from '../llm/chat'
import { chatStream } from '../llm/stream'
import type { ProbeToolCallInput, ProbeToolCallResult, ToolChoice } from '../../shared/ipc'
import { probeToolCall } from '../llm/probe'

type RegisterIpcOptions = {
    env: DeepSeekEnv
    abortActiveStream: () => void
    setActiveStreamController: (controller: AbortController | null) => void
    getActiveStreamController: () => AbortController | null
}

function sendToRenderer(
    sender: Electron.WebContents,
    channel: string,
    payload: unknown
): void {
    if (!sender.isDestroyed()) {
        sender.send(channel, payload)
    }
}

function isChatRequestMessage(value: unknown): value is ChatRequestMessage {
    if (!value || typeof value !== 'object') return false
    const role = (value as { role?: unknown }).role
    const content = (value as { content?: unknown }).content
    return (role === 'user' || role === 'assistant') && typeof content === 'string'
}

function isSafeHttpUrl(url: string): boolean {
    try {
        const parsed = new URL(url)
        return parsed.protocol === 'http:' || parsed.protocol === 'https:'
    } catch {
        return false
    }
}

export function registerIpcHandlers(options: RegisterIpcOptions): void {
    const { env } = options

    ipcMain.handle(IpcChannels.ping, (): PingResult => {
        return {
            ok: true,
            message: 'pong',
            from: 'main',
            at: new Date().toISOString()
        }
    })

    ipcMain.handle(IpcChannels.getConfigStatus, (): ConfigStatus => {
        return {
            hasApiKey: hasApiKey(env.apiKey),
            baseUrl: env.baseUrl,
            model: env.model,
            envFileLoaded: env.envFileLoaded
        }
    })

    ipcMain.handle(
        IpcChannels.chatOnce,
        async (_event, userText: unknown): Promise<ChatOnceResult> => {
            if (typeof userText !== 'string') {
                return {
                    ok: false,
                    code: 'BAD_REQUEST',
                    message: '消息格式错误：必须是字符串。'
                }
            }

            return chatOnce(env, userText)
        }
    )

    ipcMain.handle(
        IpcChannels.startChatStream,
        async (event, payload: unknown): Promise<ChatStreamStartResult> => {
            if (!Array.isArray(payload)) {
                return {
                    ok: false,
                    code: 'BAD_REQUEST',
                    message: '消息格式错误：必须是消息数组。'
                }
            }

            const messages = payload.filter(isChatRequestMessage)
            if (messages.length === 0) {
                return {
                    ok: false,
                    code: 'BAD_REQUEST',
                    message: '消息格式错误：至少需要一条有效的 user / assistant 消息。'
                }
            }

            options.abortActiveStream()
            const controller = new AbortController()
            options.setActiveStreamController(controller)
            let requestId = ''

            const result = await chatStream(env, messages, controller.signal, {
                onStart: (id) => {
                    requestId = id
                },
                onDelta: (text) => {
                    sendToRenderer(event.sender, IpcChannels.delta, {
                        requestId,
                        text
                    })
                },
                onDone: (doneEvent) => {
                    sendToRenderer(event.sender, IpcChannels.done, {
                        requestId,
                        ...doneEvent
                    })
                },
                onError: (error) => {
                    sendToRenderer(event.sender, IpcChannels.error, {
                        requestId,
                        code: error.code,
                        message: error.message,
                        status: error.status
                    })
                }
            })

            if (options.getActiveStreamController() === controller) {
                options.setActiveStreamController(null)
            }

            return result
        }
    )

    ipcMain.handle(IpcChannels.cancelChatStream, async (): Promise<void> => {
        options.abortActiveStream()
    })

    ipcMain.handle(IpcChannels.openExternal, async (_event, url: unknown): Promise<boolean> => {
        if (typeof url !== 'string' || !isSafeHttpUrl(url)) {
            return false
        }

        await shell.openExternal(url)
        return true
    })

    ipcMain.handle(
        IpcChannels.probeToolCall,
        async (_event, payload: unknown): Promise<ProbeToolCallResult> => {
            if (!payload || typeof payload !== 'object') {
                return {
                    ok: false,
                    code: 'BAD_REQUEST',
                    message: '参数格式错误。'
                }
            }

            const userText = (payload as ProbeToolCallInput).userText
            const toolChoice = (payload as ProbeToolCallInput).toolChoice

            if (typeof userText !== 'string') {
                return {
                    ok: false,
                    code: 'BAD_REQUEST',
                    message: 'userText 必须是字符串。'
                }
            }

            if (toolChoice !== 'auto' && toolChoice !== 'none') {
                return {
                    ok: false,
                    code: 'BAD_REQUEST',
                    message: 'toolChoice 只能是 auto 或 none。'
                }
            }

            return probeToolCall(env, userText, toolChoice as ToolChoice)
        }
    )
}