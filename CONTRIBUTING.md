# Contributing to screen-act

## 开发环境
- Windows x64 · Node 24 · pnpm
- `pnpm install`
- `npm test`（当前 45 条；以实际输出为准：坐标、OCR、client、协议、Config、诊断、T03/T05 等）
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
1. **本地一改就换版本号**：发布后不要把新改动继续挂在已发布版本上。同步改本地与开源仓 `package.json`、`client.src/40-settings.js` 页脚、`index.js` 头注释；之后重建 `client.js`。
2. 写 CHANGELOG。
3. `npm run build:client && npm test && npm run check` 全绿。
4. **一致性闸门**：`npm run verify:local`。它把 `npm pack` 的 tarball 与本地插件（默认 `../../plugins/screen-act`，可用 `SCREEN_ACT_LOCAL_DIR` 或 `--local` 指定）逐文件比对；必须输出 OK。`prepublishOnly` 自动再跑一次，因此本地改了没 bump、没同步或发布包是旧的，`npm publish` 会被拦下。
5. `git push origin main`，然后 `git tag vX.Y.Z && git push origin vX.Y.Z`。
6. `npm publish --access public`（自动跑 build → test → verify）。
7. 发布后从 registry 下载/取回 tarball，再跑 `node scripts/verify-release-match.mjs --tarball <tarball> --require-local`，必须 OK；写 GitHub Release notes（用户视角）。

> 一致性脚本只忽略三类有意差异：本地 `package.json` 的 name/private/scripts、`cordis.patch.yml` 的 `@local/screen-act` 名称、repo-only `LICENSE`。其它文件必须逐字节一致，包括 `client.js` 与全部 `lib/`。

## 发版节奏
- 1–2 周一版，小修先累积；不要为一个小修立刻发版
- 每次发版按上面的七步走，并在干净目录验证一次语音组件下载（校验 SHA-256、解压、可用）
- 语音组件资产独立发在 `voice-kws-v1` Release（prerelease，仅资产）；升版本时同步改 `voice-kws/voice-kws.json` 与 `index.js` 的 `VOICE_KWS_ASSET`
- 发版前必须得到用户明确同意
- 同一个版本号只能对应一份代码；0.62.0 发布后本地未 bump 的 T03 修复曾导致“同号不同版”，0.62.1 起用 `verify:local` 闸门防回归。
