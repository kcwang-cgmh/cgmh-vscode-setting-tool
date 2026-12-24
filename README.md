# 長庚醫科開發設定工具

快速設定長庚醫院系統開發環境：自動檢測工具、套用標準設定、安裝推薦延伸模組。

## 功能

### 環境檢測

自動檢查開發必要工具是否已安裝與正確設定：

- **Node.js** — JavaScript 執行環境
- **Git** — 版本控制（含 `user.name` / `user.email` 設定檢查）
- **.NET SDK 10.0** — ASP.NET Core / Blazor 開發（版本號可自訂）

每個項目顯示 ✅ 已安裝 / ⚠️ 設定不完整 / ❌ 未安裝，結果會即時顯示在側邊欄。

- **啟動時自動檢測**：全部通過時只更新側邊欄，不跳通知；有問題才提醒（可選「不再提醒」關閉）
- **手動檢測**：一律顯示結果；缺少的工具提供下載連結

### 建立設定檔

套用 27 項標準 VS Code 設定，涵蓋：

- **GitHub Copilot** — 各語言啟用/停用、Chat 語系(繁體中文)、Code Review 與 Commit 指令範本
- **Chat** — Agent 模式、請求次數上限
- **Editor / Terminal** — 行內建議、指令中心、終端回捲行數

兩種操作方式：

- **套用到目前的設定檔** — 直接把標準設定寫入目前使用中的 Profile
- **建立新的設定檔** — 開啟 VS Code 的設定檔建立畫面。建立並切換後，需再執行一次本功能並選擇「套用到目前的設定檔」

套用規則：

- 首次套用只補缺少的設定，不覆蓋既有的值
- 設定版本更新後再次執行，只覆蓋未被使用者手動修改的項目
- 個別設定無法寫入時（通常是對應的延伸模組尚未安裝）會略過並提示，安裝後再執行一次即可補上

### 安裝推薦延伸模組

34 個精選延伸模組，分為 6 大類供勾選安裝：

| 分類 | 數量 | 說明 |
|------|------|------|
| C# / .NET Core | 8 | C# Dev Kit、語言支援、XML 文件等 |
| ASP.NET / Blazor | 4 | Blazor Snippets、ASP.NET Core Switcher 等 |
| NuGet / 專案管理 | 5 | NuGet Gallery、Version Lens 等 |
| Git 工具 | 5 | GitLens、Git Graph、Git History 等 |
| 開發輔助 | 6 | REST Client、Better Comments、TODO Highlight 等 |
| 編輯器增強 | 6 | EditorConfig、Markdown All in One、繁體中文語言包等 |

安裝完成後產出詳細報告，列出成功、失敗與已安裝的模組。

## 使用方式

### 互動式引導

安裝後會自動顯示 Walkthrough 引導，依序完成：

1. 環境檢測
2. 建立設定檔
3. 安裝推薦延伸模組
4. 設定完成

### 側邊欄

點選 Activity Bar 的「長庚醫科」圖示，可查看環境狀態，並執行「建立設定檔」與「安裝推薦延伸模組」。

### 命令面板

按 `Ctrl+Shift+P`（macOS: `Cmd+Shift+P`），搜尋「長庚醫科」：

- `長庚醫科: 檢測開發環境`
- `長庚醫科: 建立設定檔`
- `長庚醫科: 安裝推薦延伸模組`

## 設定選項

| 設定 | 預設值 | 說明 |
|------|--------|------|
| `cgmh.skipEnvironmentCheck` | `false` | 啟動時略過自動環境檢測 |
| `cgmh.requiredDotnetSdkVersion` | `"10"` | 必要的 .NET SDK 主版本號 |

## 開發文件

開發環境安裝、測試與 VSIX 打包流程請見 [docs/development.md](docs/development.md)。

## License

MIT
