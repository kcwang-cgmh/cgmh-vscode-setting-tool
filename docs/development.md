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