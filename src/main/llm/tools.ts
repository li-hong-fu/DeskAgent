import { mkdir, readdir, readFile, stat, writeFile } from 'fs/promises'
import { dirname } from 'path'
import * as z from 'zod'
import { getWorkspaceRoot, resolveInsideWorkspace } from '../workspace'
import { runAllowedCommand } from './command'



export type ToolDefinition = {
    type: 'function'
    function: {
        name: string
        description: string
        parameters: Record<string, unknown>
    }
}

export type ToolKind = 'read' | 'write' | 'command'

export type RegisteredTool = {
    kind: ToolKind
    definition: ToolDefinition
    schema: z.ZodType
    execute: (args: unknown, signal?: AbortSignal) => Promise<string>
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

const READ_MAX_BYTES = 32 * 1024
const READ_MAX_LINES = 400

function truncateText(text: string): { content: string; truncated: boolean } {
    const lines = text.split(/\r?\n/)
    let content = text
    let truncated = false

    if (Buffer.byteLength(content, 'utf8') > READ_MAX_BYTES) {
        content = Buffer.from(content, 'utf8').subarray(0, READ_MAX_BYTES).toString('utf8')
        truncated = true
    }

    const limitedLines = content.split(/\r?\n/)
    if (limitedLines.length > READ_MAX_LINES) {
        content = limitedLines.slice(0, READ_MAX_LINES).join('\n')
        truncated = true
    }

    if (lines.length > READ_MAX_LINES) {
        truncated = true
    }

    return { content, truncated }
}

async function executeReadFile(args: unknown): Promise<string> {
    const parsed = readFileSchema.parse(args)
    const target = resolveInsideWorkspace(parsed.path)
    const info = await stat(target)

    if (!info.isFile()) {
        throw new Error(`目标不是文件：${parsed.path}`)
    }

    const buffer = await readFile(target)
    if (buffer.includes(0)) {
        throw new Error(`暂不支持读取二进制文件：${parsed.path}`)
    }

    const raw = buffer.toString('utf8')
    const truncated = truncateText(raw)

    return JSON.stringify(
        {
            path: parsed.path,
            totalBytes: buffer.byteLength,
            truncated: truncated.truncated,
            content: truncated.content
        },
        null,
        2
    )
}

const writeFileSchema = z.strictObject({
    path: z.string().min(1),
    content: z.string()
})

const applyPatchSchema = z.strictObject({
    path: z.string().min(1),
    oldText: z.string().min(1),
    newText: z.string()
})

async function executeWriteFile(args: unknown): Promise<string> {
    const parsed = writeFileSchema.parse(args)
    const target = resolveInsideWorkspace(parsed.path)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, parsed.content, 'utf8')

    return JSON.stringify(
        {
            path: parsed.path,
            bytes: Buffer.byteLength(parsed.content, 'utf8'),
            message: '文件已写入。'
        },
        null,
        2
    )
}

async function executeApplyPatch(args: unknown): Promise<string> {
    const parsed = applyPatchSchema.parse(args)
    const target = resolveInsideWorkspace(parsed.path)
    const info = await stat(target)

    if (!info.isFile()) {
        throw new Error(`目标不是文件：${parsed.path}`)
    }

    const original = await readFile(target, 'utf8')
    const first = original.indexOf(parsed.oldText)
    const second = original.indexOf(parsed.oldText, first + parsed.oldText.length)

    if (first === -1) {
        throw new Error('没有找到 oldText，文件未被修改。')
    }

    if (second !== -1) {
        throw new Error('oldText 出现了多次，请提供更长且唯一的上下文。文件未被修改。')
    }

    const next = original.slice(0, first) + parsed.newText + original.slice(first + parsed.oldText.length)
    await writeFile(target, next, 'utf8')

    return JSON.stringify(
        {
            path: parsed.path,
            message: '已完成一处替换。'
        },
        null,
        2
    )
}

const runCommandSchema = z.strictObject({
    command: z.string().min(1)
})

async function executeRunCommand(args: unknown, signal?: AbortSignal): Promise<string> {
    const parsed = runCommandSchema.parse(args)
    const result = await runAllowedCommand(parsed.command, signal)
    return JSON.stringify(result, null, 2)
}

export const TOOL_REGISTRY: Record<string, RegisteredTool> = {
    get_current_time: {
        kind: 'read',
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
        kind: 'read',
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
        kind: 'read',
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
    },
    write_file: {
        kind: 'write',
        definition: {
            type: 'function',
            function: {
                name: 'write_file',
                description:
                    '在当前工作区新建或覆盖一个文本文件。当用户明确要求创建文件、写入笔记或保存内容时调用。path 是相对工作区根目录的路径。',
                parameters: {
                    type: 'object',
                    properties: {
                        path: {
                            type: 'string',
                            description: '相对工作区根目录的文件路径，例如 notes.md。'
                        },
                        content: {
                            type: 'string',
                            description: '要写入的完整文本内容。'
                        }
                    },
                    required: ['path', 'content'],
                    additionalProperties: false
                }
            }
        },
        schema: writeFileSchema,
        execute: executeWriteFile
    },
    apply_patch: {
        kind: 'write',
        definition: {
            type: 'function',
            function: {
                name: 'apply_patch',
                description:
                    '对工作区中的文本文件做一处查找替换。当用户要求修改文件中的某句话或某一段时调用。oldText 必须在文件中恰好出现一次。',
                parameters: {
                    type: 'object',
                    properties: {
                        path: {
                            type: 'string',
                            description: '相对工作区根目录的文件路径。'
                        },
                        oldText: {
                            type: 'string',
                            description: '要被替换的原文，必须在文件中恰好出现一次。'
                        },
                        newText: {
                            type: 'string',
                            description: '替换后的新文本。'
                        }
                    },
                    required: ['path', 'oldText', 'newText'],
                    additionalProperties: false
                }
            }
        },
        schema: applyPatchSchema,
        execute: executeApplyPatch
    },
    run_command: {
        kind: 'command',
        definition: {
            type: 'function',
            function: {
                name: 'run_command',
                description:
                    '在当前工作区执行一条只读命令。只允许：git status、git status --short、git diff、git diff --stat、dir、ls、node -v、pnpm -v。当用户询问 git 状态、diff、目录列表或 Node/pnpm 版本时调用。',
                parameters: {
                    type: 'object',
                    properties: {
                        command: {
                            type: 'string',
                            description: '要执行的完整命令，例如 git status 或 node -v。'
                        }
                    },
                    required: ['command'],
                    additionalProperties: false
                }
            }
        },
        schema: runCommandSchema,
        execute: executeRunCommand
    }
}

export function listToolDefinitions(): ToolDefinition[] {
    return Object.values(TOOL_REGISTRY).map((tool) => tool.definition)
}

export function getToolKind(name: string): ToolKind | null {
    return TOOL_REGISTRY[name]?.kind ?? null
}

export const GET_CURRENT_TIME_TOOL = TOOL_REGISTRY.get_current_time.definition

