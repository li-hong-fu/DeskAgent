import * as z from 'zod';
export type ToolDefinition = {
    type: 'function';
    function: {
        name: string;
        description: string;
        parameters: Record<string, unknown>;
    };
};
export type ToolKind = 'read' | 'write' | 'command';
export type RegisteredTool = {
    kind: ToolKind;
    definition: ToolDefinition;
    schema: z.ZodType;
    execute: (args: unknown, signal?: AbortSignal) => Promise<string>;
};
export declare const TOOL_REGISTRY: Record<string, RegisteredTool>;
export declare function listToolDefinitions(): ToolDefinition[];
export declare function getToolKind(name: string): ToolKind | null;
export declare const GET_CURRENT_TIME_TOOL: ToolDefinition;
