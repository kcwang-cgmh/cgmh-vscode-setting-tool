# AGENTS.md

本檔提供 AI coding agents 在此專案工作的最小必要規則。僅記錄不易從程式碼立即看出的重點，細節請看連結文件。

## 專案類型與語言

- VS Code extension（TypeScript + esbuild + Vitest）
- 使用者可見文字與設定說明以繁體中文（zh-TW）為主

## 常用命令

- 安裝依賴：`npm install`
- 生產打包：`npm run build`
- 開發監看：`npm run watch`
- 型別檢查：`npm run lint`
- 測試：`npm test`
- 覆蓋率：`npm run test:coverage`

## 架構邊界（重要）

- `src/extension.ts`：啟動點，負責註冊 commands / tree view。
- `src/commands/*`：只做 VS Code UI 流程與使用者互動。
- `src/services/*`：核心商業邏輯（環境檢查、設定檔套用、延伸模組安裝）。
- `src/data/*`：靜態資料（預設設定、延伸模組目錄）。
- `src/views/*`：TreeDataProvider 與節點顯示。
- `src/utils/command.ts`：外部指令執行封裝。

維持單向依賴：commands -> services -> data/utils。避免在 data/views 放流程邏輯。

## 程式與測試慣例

- 優先維持不可變資料結構（回傳新物件，避免就地修改）。
- 指令執行採非 throwing 結果模式：呼叫端必須檢查 `exitCode/stdout/stderr`。
- 測試框架為 Vitest，檔案位於 `src/**/__tests__/*.test.ts`。
- 修改 service 或 utils 時，需同步補齊對應測試。

## 專案特定注意事項

- 啟動後會自動觸發環境檢查，可由 `cgmh.skipEnvironmentCheck` 關閉。
- .NET SDK 主版本由 `cgmh.requiredDotnetSdkVersion` 控制（預設 `10`）。
- 設定檔更新邏輯有版本控管（`settingsVersion`），不要破壞既有升級路徑。

## 文件入口（用連結，不重複貼內容）

- 專案總覽與操作：README.md
- 預設設定來源：docs/settings.json
- 延伸模組清單：docs/extensions.md
- 啟動與命令註冊：src/extension.ts
