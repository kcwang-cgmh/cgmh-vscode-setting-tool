import * as vscode from "vscode";
import { checkEnvironmentCommand, type CheckEnvironmentOptions } from "./commands/checkEnvironment";
import { installExtensionsCommand } from "./commands/installExtensions";
import { setupProfileCommand } from "./commands/setupProfile";
import { ToolsTreeDataProvider } from "./views/toolsTreeDataProvider";

export function activate(context: vscode.ExtensionContext) {
    // 註冊側邊欄 TreeView
    const toolsProvider = new ToolsTreeDataProvider();
    context.subscriptions.push(
        vscode.window.registerTreeDataProvider("cgmh.toolsView", toolsProvider)
    );

    // 註冊命令
    context.subscriptions.push(
        vscode.commands.registerCommand("cgmh.checkEnvironment", (options?: CheckEnvironmentOptions) =>
            // 檢測只跑一次，結果直接交給側邊欄顯示
            checkEnvironmentCommand({
                silentIfPassed: options?.silentIfPassed === true,
                onReport: (report) => toolsProvider.setReport(report),
            })
        ),
        vscode.commands.registerCommand("cgmh.setupProfile", () => setupProfileCommand(context.globalState)),
        vscode.commands.registerCommand("cgmh.installExtensions", installExtensionsCommand)
    );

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
}

export function deactivate() { }
