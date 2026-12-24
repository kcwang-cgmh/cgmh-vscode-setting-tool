import * as vscode from "vscode";
import { applyDefaultSettings, planSettings, type SettingPlanItem } from "../services/profileService";

export interface SetupProfileOptions {
    /** 略過「建立新設定檔 / 套用到目前設定檔」的選擇，直接進入套用預覽 */
    applyToCurrent?: boolean;
}

type SettingPick = vscode.QuickPickItem & { key: string };

export async function setupProfileCommand(
    globalState: vscode.Memento,
    options: SetupProfileOptions = {}
): Promise<void> {
    if (!options.applyToCurrent) {
        const choice = await vscode.window.showQuickPick(
            [
                { label: "$(settings-gear) 套用到目前的設定檔", description: "預覽後將標準設定套用到目前使用中的 Profile", value: "apply" },
                { label: "$(add) 建立新的設定檔 (Profile)", description: "開啟建立畫面，切換後再回來套用", value: "create" },
            ],
            { title: "長庚醫科開發設定工具", placeHolder: "請選擇操作方式" }
        );

        if (!choice) {
            return;
        }

        if (choice.value === "create") {
            await openCreateProfile();
            return;
        }
    }

    const pending = planSettings(globalState).filter((p) => p.action === "add" || p.action === "update");

    if (pending.length === 0) {
        vscode.window.showInformationMessage("所有預設設定已是最新，無需額外套用。");
        return;
    }

    // 預覽：列出每一項將變更的設定，可取消勾選不想套用的項目
    const picks = await vscode.window.showQuickPick<SettingPick>(pending.map(toPick), {
        canPickMany: true,
        title: `預覽將套用的設定（${pending.length} 項）`,
        placeHolder: "取消勾選不想套用的項目，按 Enter 套用；已自訂的設定不會被覆蓋",
        matchOnDescription: true,
        matchOnDetail: true,
    });

    if (!picks || picks.length === 0) {
        return;
    }

    const selectedKeys = new Set(picks.map((p) => p.key));
    const result = await vscode.window.withProgress(
        {
            location: vscode.ProgressLocation.Notification,
            title: "正在套用預設設定...",
            cancellable: false,
        },
        async () => applyDefaultSettings(globalState, selectedKeys)
    );

    const resultParts: string[] = [];
    if (result.applied > 0) { resultParts.push(`新增 ${result.applied} 項`); }
    if (result.updated > 0) { resultParts.push(`更新 ${result.updated} 項`); }

    const wroteAny = result.applied + result.updated > 0;
    const actions = wroteAny ? ["還原"] : [];
    let action: string | undefined;

    if (result.failed.length === 0) {
        action = await vscode.window.showInformationMessage(`設定套用完成！${resultParts.join("、")}。`, ...actions);
    } else {
        const shown = result.failed.slice(0, 3).join("、");
        const more = result.failed.length > 3 ? ` 等 ${result.failed.length} 項` : "";
        const summary = resultParts.length > 0 ? `${resultParts.join("、")}；` : "";
        action = await vscode.window.showWarningMessage(
            `設定套用完成，${summary}有 ${result.failed.length} 項無法套用（${shown}${more}）。` +
            "通常是對應的延伸模組尚未安裝，請先安裝推薦延伸模組後再執行一次。",
            ...actions
        );
    }

    if (action === "還原") {
        await vscode.commands.executeCommand("cgmh.revertSettings");
    }
}

async function openCreateProfile(): Promise<void> {
    // VS Code 沒有提供「建立並切換 Profile」的 API，這個命令只會開啟建立畫面並立即返回。
    // 此時新 Profile 尚未建立、也尚未切換，若直接套用會寫進目前的 Profile，
    // 因此這裡只引導使用者，切換完成後再自行執行套用。
    let opened = true;
    try {
        await vscode.commands.executeCommand("workbench.profiles.actions.createProfile");
    } catch {
        opened = false;
    }

    const steps =
        "請建立並切換到新的設定檔（建議從目前的設定檔複製，以保留本工具），" +
        "再重新執行「建立設定檔」並選擇「套用到目前的設定檔」。";
    if (opened) {
        vscode.window.showInformationMessage(`已開啟設定檔建立畫面。${steps}`);
    } else {
        vscode.window.showWarningMessage(
            `無法自動開啟設定檔建立畫面，請從左下角齒輪 →「設定檔」手動建立。${steps}`
        );
    }
}

function toPick(item: SettingPlanItem): SettingPick {
    const isUpdate = item.action === "update";
    return {
        key: item.key,
        label: item.key,
        description: isUpdate ? "更新" : "新增",
        detail: isUpdate
            ? `目前：${formatValue(item.currentValue)} → 新值：${formatValue(item.targetValue)}`
            : `將設為：${formatValue(item.targetValue)}`,
        picked: true,
    };
}

function formatValue(value: unknown): string {
    const text = JSON.stringify(value) ?? "（未設定）";
    return text.length > 80 ? `${text.slice(0, 77)}...` : text;
}
