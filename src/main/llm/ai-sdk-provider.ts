import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";
import type { DeepSeekEnv } from "../env";

export function createDeepSeekModel(env: DeepSeekEnv): LanguageModel {
    const provider = createOpenAICompatible({
        name: "deepseek",
        apiKey: env.apiKey,
        baseURL: env.baseUrl.replace(/\/$/, ""),
        includeUsage: true
    });

    return provider(env.model);
}
