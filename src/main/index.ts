import { app, BrowserWindow } from "electron";
import { electronApp, optimizer } from "@electron-toolkit/utils";
import { hasApiKey, loadEnvFile, readDeepSeekEnv } from "./env";
import { registerIpcHandlers } from "./ipc/register";
import { createMainWindow } from "./window";

import { loadWorkspaceRoot } from "./workspace";
import { rejectAllPermissions } from "./permission";

console.log("[desk-agent] workspace:", loadWorkspaceRoot());

const envLoadResult = loadEnvFile();
const deepSeekEnv = readDeepSeekEnv(envLoadResult.loaded);

let activeStreamController: AbortController | null = null;
let activeTurnController: AbortController | null = null;

function abortActiveStream(): void {
    if (activeStreamController) {
        activeStreamController.abort();
        activeStreamController = null;
    }
}

function abortActiveTurn(): void {
    rejectAllPermissions();
    if (activeTurnController) {
        activeTurnController.abort();
        activeTurnController = null;
    }
}

app.whenReady().then(() => {
    electronApp.setAppUserModelId("com.deskagent.app");

    console.log("[desk-agent] env file loaded:", envLoadResult.loaded);
    console.log("[desk-agent] DEEPSEEK_API_KEY configured:", hasApiKey(deepSeekEnv.apiKey));
    console.log("[desk-agent] DEEPSEEK_BASE_URL:", deepSeekEnv.baseUrl);
    console.log("[desk-agent] DEEPSEEK_MODEL:", deepSeekEnv.model);

    if (!hasApiKey(deepSeekEnv.apiKey)) {
        console.error("[desk-agent] 未检测到 DEEPSEEK_API_KEY。请检查项目根目录的 .env 文件。");
    }

    app.on("browser-window-created", (_, window) => {
        optimizer.watchWindowShortcuts(window);
    });

    registerIpcHandlers({
        env: deepSeekEnv,
        abortActiveStream,
        setActiveStreamController: (controller) => {
            activeStreamController = controller;
        },
        getActiveStreamController: () => activeStreamController,
        abortActiveTurn,
        setActiveTurnController: (controller) => {
            activeTurnController = controller;
        },
        getActiveTurnController: () => activeTurnController
    });

    createMainWindow({
        onClosed: abortActiveStream
    });

    app.on("activate", () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createMainWindow({ onClosed: abortActiveStream });
        }
    });
});

app.on("window-all-closed", () => {
    abortActiveStream();
    abortActiveTurn();

    if (process.platform !== "darwin") {
        app.quit();
    }
});
