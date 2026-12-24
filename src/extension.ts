import * as vscode from "vscode";
import { checkEnvironmentCommand, type CheckEnvironmentOptions } from "./commands/checkEnvironment";
import { installExtensionsCommand } from "./commands/installExtensions";
import { notifySettingsUpdate } from "./commands/notifySettingsUpdate";
import { revertSettingsCommand } from "./commands/revertSettings";
import { setupProfileCommand, type SetupProfileOptions } from "./commands/setupProfile";
import { getExtensionStatus } from "./services/extensionService";
import { getSettingsStatus } from "./services/profileService";
import { ToolsTreeDataProvider } from "./views/toolsTreeDataProvider";

export function activate(context: vscode.ExtensionContext) {
    const { globalState } = context;

    // 註冊側邊欄 TreeView
    const toolsProvider = new ToolsTreeDataProvider();
    context.subscriptions.push(
        vscode.window.registerTreeDataProvider("cgmh.toolsView", toolsProvider)
    );

    // 側邊欄的設定 / 延伸模組完成度
    const refreshStatus = () => {
        toolsProvider.setStatus({
            settings: getSettingsStatus(globalState),
            extensions: getExtensionStatus(),
        });
    };

    // 註冊命令
    context.subscriptions.push(
        vscode.commands.registerCommand("cgmh.checkEnvironment", (options?: CheckEnvironmentOptions) =>
            // 檢測只跑一次，結果直接交給側邊欄顯示
            checkEnvironmentCommand({
                silentIfPassed: options?.silentIfPassed === true,
                onReport: (report) => toolsProvider.setReport(report),
            })
        ),
        vscode.commands.registerCommand("cgmh.setupProfile", async (options?: SetupProfileOptions) => {
            await setupProfileCommand(globalState, { applyToCurrent: options?.applyToCurrent === true });
            refreshStatus();
        }),
        vscode.commands.registerCommand("cgmh.revertSettings", async () => {
            await revertSettingsCommand(globalState);
            refreshStatus();
        }),
        vscode.commands.registerCommand("cgmh.installExtensions", async () => {
            await installExtensionsCommand();
            refreshStatus();
        }),
        // 使用者自行修改設定或安裝 / 移除延伸模組時，同步更新完成度
        vscode.workspace.onDidChangeConfiguration(refreshStatus),
        vscode.extensions.onDidChange(refreshStatus)
    );

    refreshStatus();

    // 啟動時自動執行環境檢測並更新側邊欄
    const config = vscode.workspace.getConfiguration("cgmh");
    const skipCheck = config.get<boolean>("skipEnvironmentCheck", false);

    if (!skipCheck) {
        // 啟動時的自動檢測：全部通過就安靜更新側邊欄，有問題才通知
        setTimeout(() => {
            vscode.commands.executeCommand("cgmh.checkEnvironment", { silentIfPassed: true });
        }, 2000);
    } else {
        // 即使跳過通知，也更新側邊欄狀態
        toolsProvider.refresh();
    }

    // 標準設定有新版本時主動通知（每個版本只通知一次）
    setTimeout(() => {
        notifySettingsUpdate(globalState);
    }, 4000);
}

export function deactivate() { }
