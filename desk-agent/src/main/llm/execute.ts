import * as z from 'zod'
import { TOOL_REGISTRY } from './tools'

export type ToolExecuteResult = {
    ok: boolean
    result: string
}

function parseArguments(raw: string): unknown {
    const text = raw.trim()
    if (!text) return {}
    return JSON.parse(text) as unknown
}

export async function executeToolCall(
    name: string,
    rawArguments: string
): Promise<ToolExecuteResult> {
    const tool = TOOL_REGISTRY[name]
    if (!tool) {
        return {
            ok: false,
            result: `工具执行失败：未知工具 ${name}。`
        }
    }

    let parsedJson: unknown
    try {
        parsedJson = parseArguments(rawArguments)
    } catch {
        return {
            ok: false,
            result: `工具 ${name} 执行失败：arguments 不是合法 JSON。原始值：${rawArguments}`
        }
    }

    const parsed = tool.schema.safeParse(parsedJson)
    if (!parsed.success) {
        return {
            ok: false,
            result: `工具 ${name} 执行失败：参数校验失败。${z.prettifyError(parsed.error)}`
        }
    }

    try {
        const result = await tool.execute(parsed.data)
        return { ok: true, result }
    } catch (error) {
        const detail = error instanceof Error ? error.message : String(error)
        return {
            ok: false,
            result: `工具 ${name} 执行失败：${detail}`
        }
    }
}