import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'fs'
import { isAbsolute, resolve, sep } from 'path'
import { app } from 'electron'

let currentWorkspaceRoot = ''

function defaultWorkspaceRoot(): string {
    const fromEnv = process.env.DESK_AGENT_WORKSPACE?.trim()
    if (fromEnv) return resolve(fromEnv)
    return resolve(process.cwd(), 'workspace')
}

function settingsFilePath(): string {
    return resolve(app.getPath('userData'), 'workspace.json')
}

function normalizeForCompare(target: string): string {
    return process.platform === 'win32' ? target.toLowerCase() : target
}

function isInsideRoot(root: string, target: string): boolean {
    const normalizedRoot = normalizeForCompare(root)
    const normalizedTarget = normalizeForCompare(target)
    return (
        normalizedTarget === normalizedRoot ||
        normalizedTarget.startsWith(normalizedRoot + sep)
    )
}

export function loadWorkspaceRoot(): string {
    try {
        const raw = readFileSync(settingsFilePath(), 'utf8')
        const parsed = JSON.parse(raw) as { workspaceRoot?: unknown }
        if (typeof parsed.workspaceRoot === 'string' && parsed.workspaceRoot.trim()) {
            const resolved = resolve(parsed.workspaceRoot)
            if (existsSync(resolved) && statSync(resolved).isDirectory()) {
                currentWorkspaceRoot = resolved
                return currentWorkspaceRoot
            }
        }
    } catch {
        // 没有保存过设置时，走默认目录
    }

    currentWorkspaceRoot = defaultWorkspaceRoot()
    if (!existsSync(currentWorkspaceRoot)) {
        mkdirSync(currentWorkspaceRoot, { recursive: true })
    }
    return currentWorkspaceRoot
}

export function getWorkspaceRoot(): string {
    if (!currentWorkspaceRoot) {
        return loadWorkspaceRoot()
    }
    return currentWorkspaceRoot
}

export function setWorkspaceRoot(nextRoot: string): string {
    const resolved = resolve(nextRoot)
    if (!existsSync(resolved) || !statSync(resolved).isDirectory()) {
        throw new Error('工作区必须是已存在的目录。')
    }

    currentWorkspaceRoot = realpathSync(resolved)
    writeFileSync(
        settingsFilePath(),
        JSON.stringify({ workspaceRoot: currentWorkspaceRoot }, null, 2),
        'utf8'
    )
    return currentWorkspaceRoot
}

function assertInsideWorkspace(root: string, target: string, inputPath: string): void {
    if (!isInsideRoot(root, target)) {
        throw new Error(`路径超出工作区：${inputPath}`)
    }
}

export function resolveInsideWorkspace(inputPath: string): string {
    const root = realpathSync(getWorkspaceRoot())
    const trimmed = inputPath.trim() || '.'

    if (isAbsolute(trimmed)) {
        throw new Error(`不允许使用绝对路径：${inputPath}`)
    }

    const resolved = resolve(root, trimmed)
    assertInsideWorkspace(root, resolved, inputPath)

    if (existsSync(resolved)) {
        const real = realpathSync(resolved)
        assertInsideWorkspace(root, real, inputPath)
        return real
    }

    return resolved
}