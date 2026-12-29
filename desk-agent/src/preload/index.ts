import { contextBridge, ipcRenderer } from 'electron'
import { IpcChannels, type ChatOnceResult, type ConfigStatus, type DeskAgentApi, type PingResult } from '../shared/ipc'

const deskAgent: DeskAgentApi = {
  ping: (): Promise<PingResult> => ipcRenderer.invoke(IpcChannels.ping),
  getConfigStatus: (): Promise<ConfigStatus> => ipcRenderer.invoke(IpcChannels.getConfigStatus),
  chatOnce: (userText: string): Promise<ChatOnceResult> => ipcRenderer.invoke(IpcChannels.chatOnce, userText)
}

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('deskAgent', deskAgent)
} else {
  throw new Error('DeskAgent requires contextIsolation to be enabled.')
}