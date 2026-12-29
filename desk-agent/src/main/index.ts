import { app, shell, BrowserWindow, ipcMain } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import {
  IpcChannels,
  type ChatOnceResult,
  type ChatStreamStartResult,
  type ConfigStatus,
  type PingResult
} from '../shared/ipc'
import { hasApiKey, loadEnvFile, readDeepSeekEnv } from './env'
import { chatOnce } from './llm/chat'
import { chatStream } from './llm/stream'

const envLoadResult = loadEnvFile()
const deepSeekEnv = readDeepSeekEnv(envLoadResult.loaded)

let activeStreamController: AbortController | null = null


function sendToRenderer(sender: Electron.WebContents, channel: string, payload: unknown): void {
  if (!sender.isDestroyed()) {
    sender.send(channel, payload)
  }
}

function abortActiveStream(): void {
  if (activeStreamController) {
    activeStreamController.abort()
    activeStreamController = null
  }
}


function registerIpcHandlers(): void {
  ipcMain.handle(IpcChannels.ping, (): PingResult => {
    return {
      ok: true,
      message: 'pong',
      from: 'main',
      at: new Date().toDateString()
    }
  })

  ipcMain.handle(IpcChannels.getConfigStatus, (): ConfigStatus => {
    return {
      hasApiKey: hasApiKey(deepSeekEnv.apiKey),
      baseUrl: deepSeekEnv.baseUrl,
      model: deepSeekEnv.model,
      envFileLoaded: deepSeekEnv.envFileLoaded
    }
  })

  ipcMain.handle(IpcChannels.chatOnce, async (_event, userText: unknown): Promise<ChatOnceResult> => {
    if (typeof userText !== 'string') {
      return {
        ok: false,
        code: 'BAD_REQUEST',
        message: '消息格式错误：必须是字符串。'
      }
    }

    return chatOnce(deepSeekEnv, userText)
  })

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

      const messages = payload.filter((item): item is { role: 'user' | 'assistant'; content: string } => {
        if (!item || typeof item !== 'object') return false
        const role = (item as { role?: unknown }).role
        const content = (item as { content?: unknown }).content
        return (role === 'user' || role === 'assistant') && typeof content === 'string'
      })

      if (messages.length === 0) {
        return {
          ok: false,
          code: 'BAD_REQUEST',
          message: '消息格式错误：至少需要一条有效的 user / assistant 消息。'
        }
      }

      abortActiveStream()
      const controller = new AbortController()
      activeStreamController = controller
      let requestId = ''

      const result = await chatStream(deepSeekEnv, messages, controller.signal, {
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

      if (activeStreamController === controller) {
        activeStreamController = null
      }

      return result
    }
  )

  ipcMain.handle(IpcChannels.cancelChatStream, async (): Promise<void> => {
    abortActiveStream()
  })
}

function createWindow(): void {
  // Create the browser window.
  const mainWindow = new BrowserWindow({
    width: 960,
    height: 680,
    show: false,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(() => {
  // Set app user model id for windows
  electronApp.setAppUserModelId('com.deskagent.app')

  console.log('[desk-agent] env file loaded:', envLoadResult.loaded)
  console.log('[desk-agent] DEEPSEEK_API_KEY configured:', hasApiKey(deepSeekEnv.apiKey))
  console.log('[desk-agent] DEEPSEEK_BASE_URL:', deepSeekEnv.baseUrl)
  console.log('[desk-agent] DEEPSEEK_MODEL:', deepSeekEnv.model)

  if (!hasApiKey(deepSeekEnv.apiKey)) {
    console.error('[desk-agent] 未检测到 DEEPSEEK_API_KEY。请检查项目根目录的 .env 文件。')
  }

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  registerIpcHandlers()
  createWindow()

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  abortActiveStream()

  if (process.platform !== 'darwin') {
    app.quit()
  }
})

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.
