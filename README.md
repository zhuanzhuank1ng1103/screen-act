# screen-act

**桌面上的小帮手，陪你把事轻轻做好。**

screen-act 是 DeepSeek Harness（DSH）的桌面小伙伴。你说想做什么，它就会看看窗口，替你点一下、填个字、滚一滚；用自带的 **`screen-act unified`** 模式就好。屏幕边缘的柔光和小气泡会轻声告诉你它在做什么，桌边的小伙伴和悬浮会话窗也会一路陪着你。

悬浮会话窗里的排队消息可**收起 / 展开**；审批、授权、提问卡右上角的 `×` 可以先把这张提示收起来（不会替你提交或拒绝）。

## 第一次用，三步就好

需要：Windows x64 · DSH 桌面版 0.3.0-rc.2 及以上（0.3.x）· .NET Framework 4.x（Win10/11 自带）· WebView2 Runtime（Win11 自带，部分 Win10 / 精简系统要补）。测过的环境见 [docs/COMPAT.md](docs/COMPAT.md)。

1. DSH → 左侧「插件」→「添加插件」→ 搜 **`dsh-screen-act`** → 安装、启用
2. 新会话里说 **「一键部署 screen-act」**（或到 设置 → 小伙伴设置 → **环境部署** 点「一键部署」）—— 它会检查 **screen-act unified** 模式与自己的 `screen_action` 动作层、接入当前会话、拉起圆团、准备可选的本地 OCR 模型（约 30MB，有进度）并做一次自检，告诉你还缺什么。新体系不需要官方 CUA
3. 想让它动手：**新开一个会话 → 点输入框上方的模式下拉（默认常显示「标准模式」或「创造模式」）→ 选中 `screen-act unified`**，然后直接说 **「帮我打开计算器，算一下 123 × 456」**。

命令行也可以：`dsh plugin --profile desktop add dsh-screen-act`（装完如果插件页没出现设置，确认 `dsh.profile.bundles` 里有 `dsh-screen-act`，或在插件页点一次启用；若 pnpm 提示 `onnxruntime-node` 的构建脚本被拦 `ERR_PNPM_IGNORED_BUILDS`，在该 profile 的 `pnpm-workspace.yaml` 里加 `allowBuilds` → `onnxruntime-node: true` 后重试）。

> 语音还是**实验功能**（默认关闭）；要用到设置 → 语音里打开。约 21.6MB 的语音组件（录音/静音判断/唤醒）从 **0.69.1 起随安装包附带**，不用再下载；语音识别和朗读还要在 DSH 的 设置 → 插件 → **语音输入 / 语音朗读** 里启用并准备好模型。

## 怎么用：直接说就行

- 「帮我打开设置」
- 「帮我读一下这个弹窗里写了什么」
- 「帮我打开计算器，算一下 123 × 456」
- 「帮我打开浏览器里的哔哩哔哩，播放《罗小黑战记》」
- 「在这个网页的搜索框输入关键词，再点搜索」
- 「分析太久了，放到后台慢慢做吧」

想让 AI 能直接看图（可选）：设置 → 模型 → 展开你的模型 → **Input types** 勾上 **Image**（保留 Text）→ Apply。

## 常见故障，先看这里

| 症状 | 先试这个 |
|---|---|
| **热键冲突**（按了没反应） | 设置 → 小伙伴设置 → 全局热键：换一个组合键或留空关闭；看「环境部署 → 全局热键」的占用提示 |
| **UIA 读不到 / 看图识别不到** | 确认窗口没最小化；看环境部署里的自检是否 ✔；确认新会话选的是 `screen-act unified` 模式；把窗口切回前台再让 AI 看一次 |
| **圆团不显示** | 设置 → 小伙伴设置 → 环境部署 点「一键部署」；看「圆团运行依赖」是否缺 .NET / WebView2（缺了会显示下载地址） |
| **语音组件下载失败** | 0.69.1 起组件已随包附带；如果仍提示失败/未安装，到 设置 → 语音 →「语音组件」点「重新下载」（会校验 SHA-256，失败自动重试一次），或用环境变量 `SCREEN_ACT_VOICE_KWS_DIR` 指向离线 voice-kws 目录 / `SCREEN_ACT_VOICE_KWS_URL` 指向镜像 zip。另请确认插件版本是 0.69.1 及以上 |
| **语音组件已装好，但语音还是用不了** | screen-act 只负责录音/唤醒；识别和朗读用 DSH 的语音服务。去 设置 → 插件 → **语音输入** 启用并准备识别模型（DeepSeek 账号或本地 SenseVoice），需要朗读则启用 **语音朗读**；然后到 环境部署 → 一键检查 看「语音服务」是否 ready、设置 → 语音里是否已打开「启用语音输入（实验功能）」 |
| **模型下载失败** | 网络通了再点一次「一键部署」（会自动重试一次）；也可以用环境变量 `RAPIDOCR_MODEL_DIR` 指向离线模型目录 |

## 坏了？发一个诊断包

设置 → 小伙伴设置 → 环境部署 底部 → **预览诊断包 → 确认打包**（可一键复制路径）→ 把 zip 发给作者就可。作者邮箱：**451499867@qq.com**。

诊断包 v3 里有：版本、screen-act unified preset / 动作层文件检查、最近一段 `screen_action` 动作元数据（act / 成功失败 / 错误 / 引擎 / 耗时 / 是否歧义 / settle）、最近任务阶段、按会话的足迹条数、系统/显示器与 DPI、依赖、overlay 状态、自检结果与日志。**不含截图，也不含 OCR 识别到的文字、输入框写入的值或密钥样式串。** 作者拿它可以对齐到具体哪一步失败、走了哪个引擎、是否卡在 owner/overlay/看图上。

## 想了解更多

- [开发者版 README](README.dev.md) —— 架构、原理、全部功能与边界
- [完整产品说明](docs/DETAIL.md) · [更新日志](docs/CHANGELOG.md) · [引擎对比与测试](docs/BENCHMARK.md)
- GitHub：https://github.com/zhuanzhuank1ng1103/screen-act
- 许可：MIT（第三方素材见 `lib/overlay/LICENSE-assets.txt` 等）

---

screen-act · built for DeepSeek Harness
