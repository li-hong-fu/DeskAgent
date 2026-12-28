import { contextBridge, ipcRenderer } from 'electron'
import { IpcChannels, type DeskAgentApi, type PingResult } from '../shared/ipc'

const deskAgent: DeskAgentApi = {
  ping: (): Promise<PingResult> => ipcRenderer.invoke(IpcChannels.ping)
}

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('deskAgent', deskAgent)
} else {
  throw new Error('DeskAgent requires contextIsolation to be enabled.')
}