import { readdir, readFile, stat } from 'fs/promises'
import * as z from 'zod'
import { getWorkspaceRoot, resolveInsideWorkspace } from '../workspace'


export type ToolDefinition = {
    type: 'function'
    function: {
        name: string
        description: string
        parameters: Record<string, unknown>
    }
}

export type RegisteredTool = {
    definition: ToolDefinition
    schema: z.ZodType
    execute: (args: unknown) => Promise<string>
}

const getCurrentTimeSchema = z.strictObject({})

const listWorkspaceSchema = z.strictObject({
    relativePath: z.string().min(1).optional()
})

async function executeGetCurrentTime(): Promise<string> {
    const now = new Date()
    return JSON.stringify(
        {
            iso: now.toISOString(),
            local: now.toLocaleString('zh-CN', { hour12: false }),
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
        },
        null,
        2
    )
}

async function executeListWorkspace(args: unknown): Promise<string> {
    const parsed = listWorkspaceSchema.parse(args)
    const relativePath = parsed.relativePath ?? '.'
    const target = resolveInsideWorkspace(relativePath)
    const info = await stat(target)

    if (!info.isDirectory()) {
        throw new Error(`目标不是目录：${relativePath}`)
    }

    const names = await readdir(target)
    const entries: { name: string; type: string }[] = []

    for (const name of names.slice(0, 200)) {
        const child = await stat(resolveInsideWorkspace(`${relativePath}/${name}`))
        entries.push({
            name,
            type: child.isDirectory() ? 'directory' : 'file'
        })
    }

    return JSON.stringify(
        {
            workspace: getWorkspaceRoot(),
            relativePath,
            truncated: names.length > 200,
            entries
        },
        null,
        2
    )
}

const readFileSchema = z.strictObject({
    path: z.string().min(1)
})

async function executeReadFile(args: unknown): Promise<string> {
    const parsed = readFileSchema.parse(args)
    const target = resolveInsideWorkspace(parsed.path)
    const info = await stat(target)

    if (!info.isFile()) {
        throw new Error(`目标不是文件：${parsed.path}`)
    }

    const buffer = await readFile(target)
    const maxBytes = 32 * 1024
    const truncated = buffer.byteLength > maxBytes
    const text = buffer.subarray(0, maxBytes).toString('utf8')

    if (!truncated) return text
    return `${text}\n\n[已截断：文件超过 32KB，只返回开头部分。]`
}

export const TOOL_REGISTRY: Record<string, RegisteredTool> = {
    get_current_time: {
        definition: {
            type: 'function',
            function: {
                name: 'get_current_time',
                description:
                    '获取当前本地时间。当用户询问现在几点、今天日期、当前时间或时区相关的此刻时间时调用。',
                parameters: {
                    type: 'object',
                    properties: {},
                    additionalProperties: false
                }
            }
        },
        schema: getCurrentTimeSchema,
        execute: async () => executeGetCurrentTime()
    },
    list_workspace: {
        definition: {
            type: 'function',
            function: {
                name: 'list_workspace',
                description:
                    '列出当前工作区某个目录下的文件和子目录。当用户询问工作区有哪些文件、某个目录里有什么时调用。relativePath 是相对工作区根目录的路径，省略时表示根目录。',
                parameters: {
                    type: 'object',
                    properties: {
                        relativePath: {
                            type: 'string',
                            description: '相对工作区根目录的路径，例如 "." 或 "docs"。省略则列出根目录。'
                        }
                    },
                    additionalProperties: false
                }
            }
        },
        schema: listWorkspaceSchema,
        execute: executeListWorkspace
    },
    read_file: {
        definition: {
            type: 'function',
            function: {
                name: 'read_file',
                description:
                    '读取当前工作区中的一个文本文件。当用户要求查看、打开、阅读或总结某个文件时调用。path 是相对工作区根目录的路径，例如 README.md。',
                parameters: {
                    type: 'object',
                    properties: {
                        path: {
                            type: 'string',
                            description: '相对工作区根目录的文件路径，例如 README.md 或 notes.txt。'
                        }
                    },
                    required: ['path'],
                    additionalProperties: false
                }
            }
        },
        schema: readFileSchema,
        execute: executeReadFile
    }
}

export function listToolDefinitions(): ToolDefinition[] {
    return Object.values(TOOL_REGISTRY).map((tool) => tool.definition)
}

export const GET_CURRENT_TIME_TOOL = TOOL_REGISTRY.get_current_time.definition

