# 兼容性测试矩阵

> 最后更新：2026-12-23（文档纠正）· 当前版本 **0.70.0**
> **0.62.0–0.70.0 没有重跑完整兼容矩阵**：下表完整记录来自 0.61.2。0.70.0（screen-act unified）目前只做了本机 Windows 11 26200 / 单屏 2560×1600@150% / DSH desktop profile 的全量 `npm test` 与一次同题初步对照；多屏、其他 DPI、IME、不同权限/Windows 版本、长时稳定性均**未重测**。
> 只写真正跑过的；没测的明确写「未测」。欢迎用 Issue 模板补一行你的环境。

## DSH 版本实测

| 日期 | DSH 版本 | 机器 | 结果 |
|---|---|---|---|
| 2026-12-18 | 0.3.0-rc.2 | 本机（Windows 11 26200 · 单屏 2560×1600 @150%） | ✅ 完整自检全过（OCR / CUA / Host 接口 / overlay / 语音等），日常使用 |
| 2026-12-18 | 0.3.0-rc.4（next） | 本机（Windows 11 26200 · 单屏 2560×1600 @150%） | ✅ 升级后 `screen_act_check` 全过（除「当前模型未声明图片输入」的提醒，与 DSH 版本无关）；真实回归见下「已测环境」 |
| 2026-12-18 | 0.3.0-rc.4（next） | Lenovo Y7000（Windows 版本 / 缩放 / 显示器数未记录） | ✅ **基础实测**：插件可用，大部分能看到的功能正常；**未深入测试、未跑完整自检** |
| — | 0.3.0-rc.3 | 临时 CLI web profile（隔离环境） | ◐ 仅加载验证：bundle 组合 / screen-act 路由 HTTP 200 / 自检 ok（其余 warn 是临时 profile 本来就缺的会话、模型路由等）；未在真机日常用 |

> 声明的 `engines.dsh: ^0.3.0-rc.2` 覆盖 0.3.0-rc.2 ～ <0.4.0（含 rc.3 / rc.4 / 0.3.x）。
> **实测强证据：本机 rc.2（完整）+ 本机 rc.4（升级后自检全过 + 真实回归）+ Lenovo Y7000 rc.4（基础）。** rc.3 仅隔离加载验证。

## 已测环境

| 日期 | 系统 | 显示器 / 缩放 | 实测内容 | 结果 |
|---|---|---|---|---|
| 2026-12-18 | Windows 11 家庭版 中文版 · 10.0.26200 | 单屏 2560×1600 · 150%（DPI 144） | `screen_act_check` 全过（OCR 3 行 765ms · CUA 可用 · overlay 运行中 · 语音服务 ready） | ✅ |
| 2026-12-18 | 同上 | 同上 | `npm test` 17/17 · `node scripts/check-syntax.mjs` 通过 | ✅ |
| 2026-12-18 | 同上 | 同上 | 语音组件：缺包 → 下载（21.6MB → 22,680,321 校验）→ `tar` 解压 → import 成功；overlay 强杀后 1s 自愈 | ✅ |
| 2026-12-18 | 同上 | 同上 | 字体子集（GB2312，1.60MB）用 GDI+ `PrivateFontCollection` 加载并绘制中英文正常 | ✅ |
| 2026-12-18 | 同上 | 同上 | 看屏坐标（DWM 真实边框 + DPI 换算）单测通过；GDI 空白截图兜底实机验证过 | ✅ |
| 2026-12-18 | 同上（DSH **0.3.0-rc.4**） | 同上 | 升级 rc.4 后真实回归：`screen_act_check` 全过 · `screen_look` 75 行 / 2751ms · `targets` 2/2 命中 · `screen_hud`（status / say / hint）调用成功 · 设置 → 小伙伴设置正常打开，语音组件：已安装（v1）· 内置 · CUA 截图可用 | ✅ |
| 2026-12-18 | 同上（DSH 0.3.0-rc.4 · **临时 DSH_HOME + 全新 web profile**） | 同上 | **干净环境安装**：npm 装 `dsh-screen-act@0.61.1`（CLI 需先在 profile 的 pnpm-workspace.yaml `allowBuilds: onnxruntime-node: true`；`dsh plugin add` 后要把 `dsh-screen-act` 加进 `dsh.profile.bundles`）→ `/screen-act/setup` HTTP 200（overlay 起、OCR 3 行 1281ms）→ selfcheck ok:true（6 项 warn 是临时 profile 预期） | ✅ |

## 尚未实测（需要其他机器）

| 环境 | 为什么重要 | 状态 |
|---|---|---|
| Windows 10 22H2 | 老系统上的 WebView2 / .NET / bsdtar 行为 | ⬜ 未测 |
| Windows 10 1803 之前（没有 `tar.exe`） | 语音 zip 的 PowerShell `.NET ZipFile` 回退分支（代码在，但没在无 tar 的机器上跑过） | ⬜ 未测 |
| 双屏、缩放不同（如 150% + 100%） | 看屏坐标 / overlay 位置 / 猫爪落点 | ⬜ 未测 |
| 125% / 175% 等非整数缩放 | DPI 换算 | ⬜ 未测 |
| 4K 屏 | 字重 / 截图尺寸 | ⬜ 未测 |

## 每台机器请跑这一遍

1. 一键部署（自动接入会话 + 拉起圆团 + 下载 OCR 模型 + 自检）
2. `screen_act_check` 看是否全过
3. `screen_look({ query: '保存' })` 或说「找保存」
4. 设置 → 语音 → 打开语音（验证下载 / 校验 / 解压）
5. 导出诊断包，看 `displays` 与 `voiceKws` 两项在不在
6. 把系统版本 / 缩放 / 显示器数 / 结果补进上表

> 0.61 的语音下载已加 SHA-256 校验与重试；README 的故障表也有「语音一直下不下来」一行。
