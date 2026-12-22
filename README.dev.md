# screen-act · 开发者版（架构 / 原理 / 功能）

> 只想先顺顺利利装上、用起来？看一眼 [README.md](README.md) 就好。这一页写给想多了解一点原理、全部功能与边界的老朋友。

# screen-act

**让 AI 在桌面上看得准，也能真的动手。**

screen-act 是给 [DeepSeek Harness](https://github.com/deepseek-ai)（DSH）的桌面小帮手。它带着自己的 `screen_action` 动作层，也带着 **`screen-act unified`** 模式：窗口里的控件读得到，就安静地用 UIA，常常连截图都不用；读不到，就凑近看看画面。点击、输入、滚动、拖拽、等待，都能陪你一步步来，不用麻烦官方 CUA。

它看窗口有三条路：直接读控件（UIA）、看看图，以及本地 OCR 读屏（不联网、0 token）。屏幕边缘的柔光、会表达情绪的小伙伴和桌边的悬浮会话窗，会陪着你走完每一步。

## 怎么用

1. DSH 左侧「插件」→ 添加插件 → 搜索 `dsh-screen-act` → 安装、启用。
2. 新会话里，点输入框上方的模式下拉，选中 **`screen-act unified`** 就好。
3. 然后直接说你想做什么：
   - 「帮我打开设置」
   - 「帮我读一下这个弹窗里写了什么」
- 「帮我打开计算器，算一下 123 × 456」
- 「帮我打开浏览器里的哔哩哔哩，播放《罗小黑战记》」
- 「在这个网页的搜索框输入关键词，再点搜索」
- 「分析太久了，放到后台慢慢做吧」

如果模型要读图，请在 设置 → 模型 里给模型勾上 **Input types → Image**（保留 Text）。

## screen_action 动作层

`screen_action` 是模型唯一需要学的桌面动作入口：一个工具，内部决定走 UIA、视觉还是本地 OCR。

| act | 作用 |
|---|---|
| `observe` | 读目标窗口的控件 / 文字 |
| `screenshot` | 看前台窗口截图（视觉观察） |
| `invoke` | 按名称调用 UIA 按钮类控件 |
| `setvalue` | 写 UIA 输入框 |
| `click` / `type` / `key` | 视觉点击 / 输入 / 按键（position 用 0–1000 比例坐标） |
| `scroll` / `drag` / `wait` | 滚动 / 拖拽 / 等待后返回新截图 |

- **UIA 语义快路**：WPF / WinForms 常用的 `InvokePattern`、`ValuePattern` 可直接操作，失败时用 HWND 的 `BM_CLICK` / `WM_SETTEXT` 兜底，并在结果里写 `via`。
- **观察按需**：结果带 `engine`、`observationMode`、`uiChanged`；“UIA 调用成功但 uiChanged=false” 不是失败，不要因此重复点。
- **视觉兜底**：`unified/vendor/orb/` 是 dsh-orb-cordis 的 MIT 视觉后端（桌面截图、鼠标 / 键盘视觉输入）；`unified/orb-visual-adapter.mjs` 把它包成我们的动作。
- **本地 OCR**：`lib/ocr.mjs` 与 RapidOCR 模型（首次下载约 30 MB）用于离线读屏，不联网、不花 token。
- **坐标**：视觉动作的 position 是最近一张附带截图上的 0–1000 比例坐标；结果里也会原样返回给模型。

## 任务反馈

- **任务阶段光环**：一条状态灯说明 AI 在做什么——**看 / 动 / 等 / 成 / 错**。看=读窗口；动=点击 / 输入 / 滚动 / 拖拽；等=`wait` 或等待用户 / 审批；成=动作成功短脉冲（只代表这一步，不代表任务完成）；错 / 接管=失败或被用户接手时红色。
- **气泡**：阶段变化时用一句本地短句说明在做什么，例如「我先看看「记事本」～」「我来点「保存」」「这步成了 ✓」。不显示输入内容，不额外调模型。
- **本轮足迹**：**现有悬浮会话窗**顶部的新增可折叠区「本轮足迹 · N 步」，列出本轮 `screen_action` 的步骤。只记动作 / 窗口与控件名截短，不记输入的文本。

可在 设置 → 小伙伴设置 → 个性外观 调：任务阶段光环配色、厚度、速度、强度；「看屏提示」可选 `任务阶段光环 + 气泡`、`仅任务阶段光环`、`仅气泡`。安静模式 / 减少动效会降低或取消淡入。

## 小伙伴与悬浮会话窗

- 屏幕角落的圆团会随状态换表情、冒情绪符号，也有许多造型、配色与大小可选。
- V1 经典三只（初代圆团 / 星宝 / 云朵）已补齐八标准表情 + 旧 joyful、5 张眨眼、待机 12 帧 / 长按 22 帧轻动作、dragL/dragR 和 V1 专属 7 枚情绪符号，自动触发走与 V2 起相同的情绪管线。
- 点一下圆团，开 / 合桌边的**悬浮会话窗**：可以直接在桌边接着聊，看本轮足迹；审批、提问也会同步出现。
- 全屏时主动让路；你正在操作键鼠时，自动化先让路并等你发新消息再继续。
- 语音输入默认开启（可在设置里关闭），朗读可选；`voice-kws` 语音组件从 0.69.1 起随包附带；识别 / 朗读还需启用 DSH 的「语音输入」「语音朗读」并准备模型。

## 架构与文件

- `index.js` — DSH host 插件：工具、设置、会话接入、overlay 协议、任务反馈。
- `unified/` — `screen-action-core.mjs`（模型契约与渲染）、`facade.mjs`、`policy.mjs`、`uia-adapter.mjs` + `uia.ps1`（Windows UIA）、`orb-visual-adapter.mjs`、`vendor/orb/`（MIT）。
- `lib/task-phase.mjs` — 看 / 动 / 等 / 成 / 错 的阶段映射、成功 / 失败判断、气泡短句。
- `lib/overlay/assets/drawer.html`、`drawer.js`、`drawer.css` — 现有悬浮会话窗与「本轮足迹」。
- `client.src\40-settings.js` → `client.js` — 设置页（小伙伴设置）。
- `lib/ocr.mjs` / `lib/uia.mjs` / `lib/overlay/` — 本地 OCR、UIA 读取、C# overlay。

## 环境部署与诊断包

- 设置 → 小伙伴设置 → **环境部署** 的「一键部署」会检查 screen-act unified preset 与 `unified/` 动作层文件、接入当前会话、拉起 overlay、准备可选的本地 OCR 模型并做自检。
- 自检项包括：`unified`（preset + 导出 + 动作层文件）、圆团 overlay、运行依赖、接入会话、本地 OCR、语音、模型看图能力。
- **诊断包 v3**：设置页「预览诊断包 → 确认打包」生成 zip（遇到小状况发给作者就好：451499867@qq.com）；`diagnostics.json` 内含 `unified`（preset/文件检查 + 最近 30 条 `screen_action` 元数据：act、ok/error、engine、observationMode、ms、uiChanged、ambiguous、targetCount、changes 条数、settle）、`phases`（最近阶段历史）、`turnTraces`（按会话的足迹，不含输入值）、overlay/依赖/语音/自检/近期错误与 `overlay.log`。
- 隐私：诊断包不含截图、OCR 识别文字、输入框写入的值；敏感字段只记「已填写」，并会去掉密钥样式串。

## 开发与测试

- `node scripts/check-syntax.mjs` — 语法检查。
- `node --test ...` / `npm test` — 运行 `package.json` 里声明的测试文件（含 `tests/test_task_phase.mjs` 与 `unified/screen-action.test.mjs`）。
- `node scripts/build-client.mjs` — 由 `client.src` 重建 `client.js`。
- 改动插件代码后需要重启 DSH 才加载新的模块实例。

## 隐私与边界

- screen-act 不联网上传屏幕内容；本地 OCR 完全在本机完成。
- 任务阶段光环 / 气泡 / 足迹只在当前接入的会话（`ownerSessionId`，在 设置 → 小伙伴设置 → 接入会话 里切换）显示。
- 足迹与气泡不记录输入框的值；截图和窗口内容只交给当前会话的模型。
- screen-act 只操作你让它操作的窗口；你动鼠标 / 键盘时会先让路。

## 致谢与许可

视觉兜底使用 dsh-orb-cordis 的 MIT 开源 Windows 桌面后端；完整致谢与许可见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。项目本身使用 MIT 许可，随包保留所有第三方许可原文。
