import type { DeskAgentApi } from '../shared/ipc'

declare global {
  interface Window {
    deskAgent: DeskAgentApi
  }
}

export { }