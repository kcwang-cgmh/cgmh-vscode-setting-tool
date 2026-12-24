import * as vscode from "vscode";
import { defaultSettings, settingsVersion } from "../data/defaultSettings";

const APPLIED_VERSION_KEY = "cgmh.appliedSettingsVersion";
const APPLIED_SNAPSHOT_KEY = "cgmh.appliedSettingsSnapshot";
const NOTIFIED_VERSION_KEY = "cgmh.notifiedSettingsVersion";
const LAST_APPLY_BACKUP_KEY = "cgmh.lastApplyBackup";

/**
 * 單一設定相對於標準值的狀態：
 * - add：使用者尚未設定，可新增
 * - update：現值仍是本工具上次寫入的值，而標準值已改變，可更新
 * - same：現值已等於標準值
 * - custom：使用者自行設定了不同的值，不會被覆蓋
 */
export type SettingAction = "add" | "update" | "same" | "custom";

export interface SettingPlanItem {
    key: string;
    action: SettingAction;
    currentValue: unknown;
    targetValue: unknown;
}

export interface ApplyResult {
    applied: number;
    skipped: number;
    updated: number;
    /** 寫入失敗的設定鍵（例如對應的延伸模組尚未安裝，設定未註冊） */
    failed: string[];
}

export interface RevertResult {
    reverted: number;
    /** 套用後又被使用者改過的設定，保留現值不還原 */
    skipped: number;
    failed: string[];
}

export interface SettingsStatus {
    total: number;
    /** 現值已等於標準值的數量 */
    matched: number;
    /** 可新增或更新的數量 */
    pending: number;
    /** 使用者自訂、不會被覆蓋的數量 */
    customized: number;
    /** 曾套用過舊版設定，且新版有可套用的變更 */
    updateAvailable: boolean;
    canRevert: boolean;
}

interface BackupEntry {
    key: string;
    hadValue: boolean;
    previousValue?: unknown;
    hadSnapshot: boolean;
    previousSnapshot?: unknown;
    writtenValue: unknown;
}

interface ApplyBackup {
    appliedAt: string;
    entries: BackupEntry[];
}

interface SettingEntry {
    /** 一般設定為設定鍵；語言設定為 "[langId].subKey" */
    key: string;
    targetValue: unknown;
    read(): unknown;
    write(value: unknown): Thenable<void>;
}

/**
 * 將 defaultSettings 攤平成可讀寫的項目，語言設定（如 "[markdown]"）逐一展開
 */
function listEntries(): SettingEntry[] {
    const config = vscode.workspace.getConfiguration();
    const entries: SettingEntry[] = [];

    for (const [key, value] of Object.entries(defaultSettings)) {
        if (key.startsWith("[") && key.endsWith("]")) {
            const langConfig = vscode.workspace.getConfiguration("", { languageId: key.slice(1, -1) });
            for (const [subKey, subVal] of Object.entries(value as Record<string, unknown>)) {
                entries.push({
                    key: `${key}.${subKey}`,
                    targetValue: subVal,
                    read: () => langConfig.inspect(subKey)?.globalLanguageValue,
                    write: (v) => langConfig.update(subKey, v, vscode.ConfigurationTarget.Global, true),
                });
            }
            continue;
        }

        entries.push({
            key,
            targetValue: value,
            read: () => config.inspect(key)?.globalValue,
            write: (v) => config.update(key, v, vscode.ConfigurationTarget.Global),
        });
    }

    return entries;
}

function readSnapshot(globalState: vscode.Memento): Record<string, unknown> {
    return globalState.get<Record<string, unknown>>(APPLIED_SNAPSHOT_KEY, {});
}

function classify(entry: SettingEntry, snapshot: Record<string, unknown>): SettingPlanItem {
    const currentValue = entry.read();
    let action: SettingAction;
    if (currentValue === undefined) {
        action = "add";
    } else if (deepEqual(currentValue, entry.targetValue)) {
        action = "same";
    } else if (entry.key in snapshot && deepEqual(currentValue, snapshot[entry.key])) {
        // 現值 === 上次套用值 → 使用者沒手動改過，可以跟著標準值更新
        action = "update";
    } else {
        action = "custom";
    }
    return { key: entry.key, action, currentValue, targetValue: entry.targetValue };
}

/**
 * 計算每一項設定相對於標準值的狀態，不做任何寫入（供預覽與狀態顯示使用）
 */
export function planSettings(globalState: vscode.Memento): SettingPlanItem[] {
    const snapshot = readSnapshot(globalState);
    return listEntries().map((entry) => classify(entry, snapshot));
}

export function getSettingsStatus(globalState: vscode.Memento): SettingsStatus {
    const plan = planSettings(globalState);
    const count = (...actions: SettingAction[]) => plan.filter((p) => actions.includes(p.action)).length;
    const pending = count("add", "update");
    const previousVersion = globalState.get<number>(APPLIED_VERSION_KEY, 0);

    return {
        total: plan.length,
        matched: count("same"),
        pending,
        customized: count("custom"),
        updateAvailable: previousVersion > 0 && previousVersion < settingsVersion && pending > 0,
        canRevert: hasRevertableBackup(globalState),
    };
}

/**
 * 是否該主動通知「標準設定已更新」。每個設定版本只通知一次，
 * 回傳可套用的項目數；不需通知時回傳 undefined。
 */
export function getPendingUpdateNotice(globalState: vscode.Memento): number | undefined {
    if (globalState.get<number>(NOTIFIED_VERSION_KEY, 0) >= settingsVersion) {
        return undefined;
    }
    const status = getSettingsStatus(globalState);
    return status.updateAvailable ? status.pending : undefined;
}

export async function markUpdateNotified(globalState: vscode.Memento): Promise<void> {
    await globalState.update(NOTIFIED_VERSION_KEY, settingsVersion);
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
 * - 尚未設定的項目：補上
 * - 現值仍是上次套用值、而標準值已改變的項目：更新
 * - 使用者手動修改過的項目：保留不動
 *
 * @param onlyKeys 只套用指定的設定鍵；省略時套用所有可套用的項目
 */
export async function applyDefaultSettings(
    globalState: vscode.Memento,
    onlyKeys?: ReadonlySet<string>
): Promise<ApplyResult> {
    const snapshot = readSnapshot(globalState);
    const newSnapshot: Record<string, unknown> = { ...snapshot };
    const backupEntries: BackupEntry[] = [];
    const failed: string[] = [];
    let applied = 0;
    let skipped = 0;
    let updated = 0;

    for (const entry of listEntries()) {
        const item = classify(entry, snapshot);

        if (item.action === "same") {
            newSnapshot[entry.key] = entry.targetValue;
            skipped++;
            continue;
        }
        if (item.action === "custom" || (onlyKeys && !onlyKeys.has(entry.key))) {
            // 不動快照：未選取的項目下次仍會被列為可套用
            skipped++;
            continue;
        }

        const ok = await tryUpdate(() => entry.write(entry.targetValue));
        if (!ok) {
            // 不寫入快照：下次套用時會再嘗試一次
            failed.push(entry.key);
            continue;
        }

        backupEntries.push({
            key: entry.key,
            hadValue: item.currentValue !== undefined,
            previousValue: item.currentValue,
            hadSnapshot: entry.key in snapshot,
            previousSnapshot: snapshot[entry.key],
            writtenValue: entry.targetValue,
        });
        newSnapshot[entry.key] = entry.targetValue;
        if (item.action === "add") { applied++; } else { updated++; }
    }

    // 記錄版本號和快照
    await globalState.update(APPLIED_VERSION_KEY, settingsVersion);
    await globalState.update(APPLIED_SNAPSHOT_KEY, newSnapshot);

    // 有實際寫入才更新備份，避免一次「沒有變更」的套用蓋掉可還原的紀錄
    if (backupEntries.length > 0) {
        const backup: ApplyBackup = { appliedAt: new Date().toISOString(), entries: backupEntries };
        await globalState.update(LAST_APPLY_BACKUP_KEY, backup);
    }

    return { applied, skipped, updated, failed };
}

function readBackup(globalState: vscode.Memento): ApplyBackup | undefined {
    const backup = globalState.get<ApplyBackup>(LAST_APPLY_BACKUP_KEY);
    return backup && backup.entries.length > 0 ? backup : undefined;
}

export function hasRevertableBackup(globalState: vscode.Memento): boolean {
    return readBackup(globalState) !== undefined;
}

/** 上次套用所寫入的設定數量；沒有可還原的紀錄時回傳 0 */
export function getRevertableCount(globalState: vscode.Memento): number {
    return readBackup(globalState)?.entries.length ?? 0;
}

/**
 * 還原上次套用所寫入的設定。
 * 只還原「現值仍等於當時寫入值」的項目；套用後使用者又改過的設定會保留現值。
 */
export async function revertLastApply(globalState: vscode.Memento): Promise<RevertResult> {
    const backup = readBackup(globalState);
    if (!backup) {
        return { reverted: 0, skipped: 0, failed: [] };
    }

    const entriesByKey = new Map(listEntries().map((e) => [e.key, e]));
    const newSnapshot: Record<string, unknown> = { ...readSnapshot(globalState) };
    const failed: string[] = [];
    let reverted = 0;
    let skipped = 0;

    for (const record of backup.entries) {
        const entry = entriesByKey.get(record.key);
        if (!entry || !deepEqual(entry.read(), record.writtenValue)) {
            skipped++;
            continue;
        }

        const ok = await tryUpdate(() => entry.write(record.hadValue ? record.previousValue : undefined));
        if (!ok) {
            failed.push(record.key);
            continue;
        }

        if (record.hadSnapshot) {
            newSnapshot[record.key] = record.previousSnapshot;
        } else {
            delete newSnapshot[record.key];
        }
        reverted++;
    }

    await globalState.update(APPLIED_SNAPSHOT_KEY, newSnapshot);
    await globalState.update(LAST_APPLY_BACKUP_KEY, undefined);

    return { reverted, skipped, failed };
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
