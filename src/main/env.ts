import { existsSync } from 'fs'
import { resolve } from 'path'
import { config } from 'dotenv'
import { app } from 'electron'

export type DeepSeekEnv = {
    apiKey: string
    baseUrl: string
    model: string
    envFileLoaded: boolean
    envFilePath: string | null
}

function resolveEnvCandidates(): string[] {
    return [
        resolve(process.cwd(), '.env'),
        resolve(__dirname, '../../.env'),
        resolve(app.getAppPath(), '.env')
    ]
}

export function loadEnvFile(): { loaded: boolean; path: string | null } {
    for (const filePath of resolveEnvCandidates()) {
        if (existsSync(filePath)) {
            config({ path: filePath })
            return { loaded: true, path: filePath }
        }
    }

    return { loaded: false, path: null }
}


export function readDeepSeekEnv(envFileLoaded: boolean): DeepSeekEnv {
    return {
        apiKey: process.env.DEEPSEEK_API_KEY?.trim() ?? '',
        baseUrl: process.env.DEEPSEEK_BASE_URL?.trim() || 'https://api.deepseek.com',
        model: process.env.DEEPSEEK_MODEL?.trim() || 'deepseek-flash',
        envFileLoaded,
        envFilePath: null
    }
}

export function hasApiKey(apiKey: string): boolean {
    return apiKey.length > 0
}