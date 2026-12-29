import { isAbsolute, relative, resolve } from 'path'

export function getWorkspaceRoot(): string {
    const fromEnv = process.env.DESK_AGENT_WORKSPACE?.trim()
    if (fromEnv) {
        return resolve(fromEnv)
    }

    return resolve(process.cwd(), 'workspace')
}

export function resolveInsideWorkspace(relativePath: string): string {
    const root = getWorkspaceRoot()
    const target = resolve(root, relativePath || '.')
    const rel = relative(root, target)

    if (rel.startsWith('..') || isAbsolute(rel)) {
        throw new Error(`路径超出工作区：${relativePath}`)
    }

    return target
}