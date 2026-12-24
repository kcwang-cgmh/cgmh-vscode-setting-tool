import * as vscode from "vscode";
import { getPendingUpdateNotice, markUpdateNotified } from "../services/profileService";

/**
 * 延伸模組更新後，若標準設定有新版本且有可套用的變更，主動通知一次。
 * 同一個設定版本不會重複通知；之後仍可從側邊欄看到待套用的數量。
 */
export async function notifySettingsUpdate(globalState: vscode.Memento): Promise<void> {
    const pending = getPendingUpdateNotice(globalState);
    if (pending === undefined) {
        return;
    }

    await markUpdateNotified(globalState);

    const action = await vscode.window.showInformationMessage(
        `長庚醫科標準設定已更新，有 ${pending} 項可套用。`,
        "查看並套用",
        "稍後"
    );
    if (action === "查看並套用") {
        await vscode.commands.executeCommand("cgmh.setupProfile", { applyToCurrent: true });
    }
}
