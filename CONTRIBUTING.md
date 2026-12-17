# Contributing to screen-act

## 开发环境
- Windows x64 · Node 24 · pnpm
- `pnpm install`
- `npm test`（17 条：坐标 + OCR 快照 + client 一致性 + HELLO 协议 + Config schema + voice-kws manifest）
- `npm run build:client`：改 `client.src/` 后必须重建 `client.js`（测试会拦）

## 分支与提交
- 直接往 `main` 提小步提交；一次提交只做一件事
- 提交信息用 `feat: / fix: / docs: / chore: / test:` 开头，说清「改了什么」
- 不要提交 `node_modules/`、`previews/`、`bench/`（已在 .gitignore）

## 测试说明
- `tests/test_ocr_snapshot.mjs` 需要本地 OCR 模型；先用 `node scripts/warm-ocr.mjs` 下好，否则会 skip（CI 上会 fail，要求 skip=0）
- 改协议（`HELLO`）时，`lib/overlay.mjs` 的 `OVERLAY_PROTOCOL` 与 `lib/overlay/Overlay.cs` 的 `PROTOCOL_VERSION` 一起 +1
- 改 Config 字段要在 `index.js` 的 Config z.object 里加，`tests/test_config_schema.mjs` 会检查

## 发布前检查
1. 改版本号（package.json + client.src/40-settings.js 页脚）
2. 写 CHANGELOG
3. `npm run build:client`
4. `npm test` 全绿
5. `npm publish --access public`（会自动跑 prepublishOnly）
6. `git tag vX.Y.Z && git push origin vX.Y.Z`
7. 写 GitHub Release notes（用户视角）

## 发版节奏
- 1–2 周一版，小修先累积；不要为一个小修立刻发版
- 每次发版按上面的七步走，并在干净目录验证一次语音组件下载（校验 SHA-256、解压、可用）
- 语音组件资产独立发在 `voice-kws-v1` Release（prerelease，仅资产）；升版本时同步改 `voice-kws/voice-kws.json` 与 `index.js` 的 `VOICE_KWS_ASSET`
- 发版前必须得到用户明确同意
