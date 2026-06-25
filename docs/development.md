# 開發與打包

本文件提供本專案的開發環境安裝、日常開發指令與 VSIX 打包流程。

## 安裝依賴

```bash
npm install
```

## 開發流程

```bash
# 開發模式（自動重新打包）
npm run watch

# 執行測試
npm test

# 型別檢查
npm run lint
```

## 打包 VSIX

```bash
npx @vscode/vsce package --no-dependencies
```

## CI/CD 自動化流程

本專案使用 GitHub Actions 進行 CI/CD 自動化。

- CI workflow：`.github/workflows/ci.yml`
	- 觸發時機：推送到 `main`、對 `main` 發送 Pull Request
	- 執行項目：`npm ci`、`npm run lint`、`npm test`、`npm run build`

- Release workflow：`.github/workflows/release.yml`
	- 觸發時機：推送到 `main`
	- 流程內容：release-please 版號管理、打包 VSIX、發佈到 VS Code Marketplace、上傳 VSIX 到 GitHub Release
	- 必要 Secret：`VSCE_PAT`