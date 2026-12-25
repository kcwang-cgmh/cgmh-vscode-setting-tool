import * as vscode from "vscode";
import { checkEnvironment, type EnvironmentReport, type ToolCheckResult } from "../services/environmentService";

export interface CheckEnvironmentOptions {
    /** 啟動時的自動檢測：全部通過就不顯示任何通知，只在有問題時提醒 */
    silentIfPassed?: boolean;
    /** 檢測完成後立即回呼（在通知等待使用者回應之前），供側邊欄更新狀態 */
    onReport?: (report: EnvironmentReport) => void;
}

export async function checkEnvironmentCommand(options: CheckEnvironmentOptions = {}): Promise<void> {
    const report = options.silentIfPassed
        ? await checkEnvironment()
        : await vscode.window.withProgress(
            {
                location: vscode.ProgressLocation.Notification,
                title: "正在檢測開發環境...",
                cancellable: false,
            },
            async () => checkEnvironment()
        );

    options.onReport?.(report);

    if (report.allPassed) {
        if (options.silentIfPassed) {
            return;
        }
        vscode.window.showInformationMessage(
            `✅ 環境檢測通過！${report.results.map((r) => `${r.name} ${r.version}`).join("、")}`
        );
        return;
    }

    // 有項目未通過（未安裝或設定不完整），顯示詳細結果
    const problems = report.results.filter((r) => r.status !== "installed");
    const downloadable = problems.filter((r) => r.downloadUrl);

    const actions = ["查看詳情"];
    if (downloadable.length > 0) { actions.push("開啟下載頁面"); }
    if (options.silentIfPassed) { actions.push("不再提醒"); }

    const action = await vscode.window.showWarningMessage(
        `環境檢測發現 ${problems.length} 個問題需要處理：${problems.map((r) => r.name).join("、")}`,
        ...actions
    );

    if (action === "查看詳情") {
        const items: vscode.QuickPickItem[] = report.results.map((r) => ({
            label: statusIcon(r) + " " + r.name,
            description: r.version ?? "",
            detail: r.detail ?? (r.status === "installed" ? "已安裝" : ""),
        }));
        await vscode.window.showQuickPick(items, {
            title: "環境檢測結果",
            placeHolder: "以下是各項工具的檢測狀態",
        });
    } else if (action === "開啟下載頁面") {
        for (const tool of downloadable) {
            if (tool.downloadUrl) {
                await vscode.env.openExternal(vscode.Uri.parse(tool.downloadUrl));
            }
        }
    } else if (action === "不再提醒") {
        await disableAutoCheck();
    }
}

async function disableAutoCheck(): Promise<void> {
    await vscode.workspace.getConfiguration("cgmh")
        .update("skipEnvironmentCheck", true, vscode.ConfigurationTarget.Global);
    vscode.window.showInformationMessage("已關閉啟動時自動檢測。如需重新啟用，請至設定中搜尋「cgmh.skipEnvironmentCheck」。");
}

function statusIcon(r: ToolCheckResult): string {
    switch (r.status) {
        case "installed": return "$(check)";
        case "missing": return "$(error)";
        case "misconfigured": return "$(warning)";
    }
}
