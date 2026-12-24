import * as vscode from "vscode";
import { getRevertableCount, revertLastApply } from "../services/profileService";

export async function revertSettingsCommand(globalState: vscode.Memento): Promise<void> {
    const count = getRevertableCount(globalState);
    if (count === 0) {
        vscode.window.showInformationMessage("沒有可還原的套用紀錄。");
        return;
    }

    const confirm = await vscode.window.showWarningMessage(
        `要還原上次套用的 ${count} 項設定嗎？`,
        { modal: true, detail: "設定會回到套用前的狀態。套用之後您又手動修改過的項目會保留不動。" },
        "還原"
    );
    if (confirm !== "還原") {
        return;
    }

    const result = await revertLastApply(globalState);

    const parts = [`已還原 ${result.reverted} 項`];
    if (result.skipped > 0) { parts.push(`保留 ${result.skipped} 項（套用後已被修改）`); }

    if (result.failed.length === 0) {
        vscode.window.showInformationMessage(`${parts.join("、")}。`);
    } else {
        vscode.window.showWarningMessage(
            `${parts.join("、")}，有 ${result.failed.length} 項無法還原（${result.failed.slice(0, 3).join("、")}）。`
        );
    }
}
