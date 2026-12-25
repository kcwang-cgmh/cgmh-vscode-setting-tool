import * as vscode from "vscode";
import { defaultSettings, settingsVersion } from "../data/defaultSettings";

const APPLIED_VERSION_KEY = "cgmh.appliedSettingsVersion";
const APPLIED_SNAPSHOT_KEY = "cgmh.appliedSettingsSnapshot";

export interface ApplyResult {
    applied: number;
    skipped: number;
    updated: number;
    /** 寫入失敗的設定鍵（例如對應的延伸模組尚未安裝，設定未註冊） */
    failed: string[];
}

/**
 * 寫入單一設定；失敗時回傳 false 而不拋出例外，避免一項失敗中斷整個套用流程。
 * VS Code 會拒絕寫入未註冊的設定鍵（例如尚未安裝對應的延伸模組）。
 */
async function tryUpdate(update: () => Thenable<void>): Promise<boolean> {
    try {
        await update();
        return true;
    } catch {
        return false;
    }
}

/**
 * 套用預設設定到使用者的 Global 設定中
 * - 首次套用：只補上缺少的設定
 * - 版本更新：比對上次套用的快照，只覆蓋使用者沒有手動修改過的設定
 */
export async function applyDefaultSettings(globalState: vscode.Memento): Promise<ApplyResult> {
    const config = vscode.workspace.getConfiguration();
    const previousVersion = globalState.get<number>(APPLIED_VERSION_KEY, 0);
    const snapshot = globalState.get<Record<string, unknown>>(APPLIED_SNAPSHOT_KEY, {});
    const isUpgrade = previousVersion > 0 && previousVersion < settingsVersion;

    let applied = 0;
    let skipped = 0;
    let updated = 0;
    const failed: string[] = [];
    const newSnapshot: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(defaultSettings)) {
        // 處理語言設定（如 "[markdown]"）
        if (key.startsWith("[") && key.endsWith("]")) {
            const langId = key.slice(1, -1);
            const langConfig = vscode.workspace.getConfiguration("", { languageId: langId });
            const langValue = value as Record<string, unknown>;
            for (const [subKey, subVal] of Object.entries(langValue)) {
                const snapshotKey = `${key}.${subKey}`;

                const subInspection = langConfig.inspect(subKey);
                const currentValue = subInspection?.globalLanguageValue;
                const isNew = currentValue === undefined;

                if (!isNew && !(isUpgrade && deepEqual(currentValue, snapshot[snapshotKey]))) {
                    newSnapshot[snapshotKey] = subVal;
                    skipped++;
                    continue;
                }

                const ok = await tryUpdate(() =>
                    langConfig.update(subKey, subVal, vscode.ConfigurationTarget.Global, true)
                );
                if (!ok) {
                    failed.push(snapshotKey);
                    continue;
                }
                newSnapshot[snapshotKey] = subVal;
                if (isNew) { applied++; } else { updated++; }
            }
            continue;
        }

        const inspection = config.inspect(key);
        const isNew = inspection?.globalValue === undefined;

        // 已有值，且不是「版本升級 + 使用者沒手動改過（現值 === 上次套用值）」→ 保留使用者的值
        if (!isNew && !(isUpgrade && deepEqual(inspection?.globalValue, snapshot[key]))) {
            newSnapshot[key] = value;
            skipped++;
            continue;
        }

        const ok = await tryUpdate(() => config.update(key, value, vscode.ConfigurationTarget.Global));
        if (!ok) {
            // 不寫入快照：下次套用時該設定仍視為「缺少」，會再嘗試一次
            failed.push(key);
            continue;
        }
        newSnapshot[key] = value;
        if (isNew) { applied++; } else { updated++; }
    }

    // 記錄版本號和快照
    await globalState.update(APPLIED_VERSION_KEY, settingsVersion);
    await globalState.update(APPLIED_SNAPSHOT_KEY, newSnapshot);

    return { applied, skipped, updated, failed };
}

function deepEqual(a: unknown, b: unknown): boolean {
    if (a === b) { return true; }
    if (a === null || b === null || a === undefined || b === undefined) { return false; }
    if (typeof a !== typeof b) { return false; }
    if (typeof a !== "object") { return false; }

    const aObj = a as Record<string, unknown>;
    const bObj = b as Record<string, unknown>;
    const aKeys = Object.keys(aObj);
    const bKeys = Object.keys(bObj);

    if (aKeys.length !== bKeys.length) { return false; }
    return aKeys.every((key) => deepEqual(aObj[key], bObj[key]));
}

/**
 * Profile 建立與設定套用流程
 */
export async function setupProfile(globalState: vscode.Memento): Promise<void> {
    const choice = await vscode.window.showQuickPick(
        [
            { label: "$(add) 建立新的設定檔 (Profile)", description: "建立新 Profile 後套用預設設定", value: "create" },
            { label: "$(settings-gear) 套用到目前的設定檔", description: "將預設設定套用到目前使用中的 Profile", value: "apply" },
        ],
        { title: "長庚醫科開發設定工具", placeHolder: "請選擇操作方式" }
    );

    if (!choice) {
        return;
    }

    if (choice.value === "create") {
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
        return;
    }

    // 計算將要套用的設定數量
    const previousVersion = globalState.get<number>(APPLIED_VERSION_KEY, 0);
    const snapshot = globalState.get<Record<string, unknown>>(APPLIED_SNAPSHOT_KEY, {});
    const isUpgrade = previousVersion > 0 && previousVersion < settingsVersion;
    const config = vscode.workspace.getConfiguration();
    let newCount = 0;
    let updateCount = 0;

    for (const key of Object.keys(defaultSettings)) {
        if (key.startsWith("[") && key.endsWith("]")) {
            const langId = key.slice(1, -1);
            const langConfig = vscode.workspace.getConfiguration("", { languageId: langId });
            const langValue = defaultSettings[key] as Record<string, unknown>;
            for (const subKey of Object.keys(langValue)) {
                const subInspection = langConfig.inspect(subKey);
                const currentValue = subInspection?.globalLanguageValue;
                if (currentValue === undefined) {
                    newCount++;
                } else if (isUpgrade && deepEqual(currentValue, snapshot[`${key}.${subKey}`])) {
                    updateCount++;
                }
            }
            continue;
        }
        const inspection = config.inspect(key);
        if (inspection?.globalValue === undefined) {
            newCount++;
        } else if (isUpgrade && deepEqual(inspection.globalValue, snapshot[key])) {
            updateCount++;
        }
    }

    if (newCount === 0 && updateCount === 0) {
        vscode.window.showInformationMessage("所有預設設定已是最新，無需額外套用。");
        return;
    }

    const parts: string[] = [];
    if (newCount > 0) { parts.push(`${newCount} 項新設定`); }
    if (updateCount > 0) { parts.push(`${updateCount} 項更新設定`); }

    const confirm = await vscode.window.showInformationMessage(
        `將套用 ${parts.join("、")}（已自訂的設定不會被覆蓋），是否繼續？`,
        "確認套用",
        "取消"
    );

    if (confirm !== "確認套用") {
        return;
    }

    const result = await vscode.window.withProgress(
        {
            location: vscode.ProgressLocation.Notification,
            title: "正在套用預設設定...",
            cancellable: false,
        },
        async () => applyDefaultSettings(globalState)
    );

    const resultParts: string[] = [];
    if (result.applied > 0) { resultParts.push(`新增 ${result.applied} 項`); }
    if (result.updated > 0) { resultParts.push(`更新 ${result.updated} 項`); }
    if (result.skipped > 0) { resultParts.push(`跳過 ${result.skipped} 項`); }

    if (result.failed.length === 0) {
        vscode.window.showInformationMessage(`設定套用完成！${resultParts.join("、")}。`);
        return;
    }

    const shown = result.failed.slice(0, 3).join("、");
    const more = result.failed.length > 3 ? ` 等 ${result.failed.length} 項` : "";
    const summary = resultParts.length > 0 ? `${resultParts.join("、")}；` : "";
    vscode.window.showWarningMessage(
        `設定套用完成，${summary}有 ${result.failed.length} 項無法套用（${shown}${more}）。` +
        "通常是對應的延伸模組尚未安裝，請先安裝推薦延伸模組後再執行一次。"
    );
}
