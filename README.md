# screen-act

**让 AI 在桌面上看得准、指得清、叫得应，还能真的动手。**

screen-act 给 DeepSeek Harness（DSH）加上桌面感官：本地 OCR 把屏幕上的字读成带坐标的文字（不联网、0 token）；状态光效、猫爪提示、来了许多会表达情绪的小伙伴和悬浮会话窗，让 AI 在看什么、做到哪一步都看得见。提问与审批在 DSH 原生界面和悬浮窗同步出现，任一边回答，另一边立刻消失。搭配 DSH 官方 CUA 就能真的去点、去输入——可以直接说「帮我打开计算器，算一下 123 × 456」。

悬浮会话窗里的排队消息可**收起 / 展开**；审批、授权、提问卡右上角的 `×` 可以先把这张提示收起来（不会替你提交或拒绝）。

## 三步装上

需要：Windows x64 · DSH 桌面版 0.3.0-rc.2 及以上（0.3.x）· .NET Framework 4.x（Win10/11 自带）· WebView2 Runtime（Win11 自带，部分 Win10 / 精简系统要补）。测过的环境见 [docs/COMPAT.md](docs/COMPAT.md)。

1. DSH → 左侧「插件」→「添加插件」→ 搜 **`dsh-screen-act`** → 安装、启用
2. 新会话里说 **「一键部署 screen-act」** —— 若还没有接入会话，它会接入当前会话（已有接入会话时沿用原会话）；同时拉起圆团、下载约 30 MB 的 OCR 模型（有进度）、做一次自检，并告诉你还缺什么
3. 试一句：**「看看屏幕上有什么，把『保存』指给我看」**。想让它真的动手，再说一句：**「帮我打开计算器，算一下 123 × 456」**——screen-act 负责看和定位，点击和打字由官方 CUA 做（DSH 自带 `cua_run_code`）。

命令行也可以：`dsh plugin --profile desktop add dsh-screen-act`（装完如果插件页没出现设置，确认 `dsh.profile.bundles` 里有 `dsh-screen-act`，或在插件页点一次启用；若 pnpm 提示 `onnxruntime-node` 的构建脚本被拦 `ERR_PNPM_IGNORED_BUILDS`，在该 profile 的 `pnpm-workspace.yaml` 里加 `allowBuilds` → `onnxruntime-node: true` 后重试）。

> 语音还是**实验功能**（默认关闭）；要用到设置 → 语音里打开，首次会下载约 21.6MB 的语音组件。

## 怎么用：直接说就行

- 「看看屏幕上现在有哪些字，找到『保存』」
- 「『设置』按钮在哪里？指给我看」
- 「帮我读一下这个弹窗里写了什么」
- 「帮我打开计算器，算一下 123 × 456」（真的去点，不只是指）
- 「分析太久了，放到后台慢慢做吧」

想让 AI 能直接看图（可选）：设置 → 模型 → 展开你的模型 → **Input types** 勾上 **Image**（保留 Text）→ Apply。

## 常见故障，先看这里

| 症状 | 先试这个 |
|---|---|
| **热键冲突**（按了没反应） | 设置 → 小伙伴设置 → 全局热键：换一个组合键或留空关闭；看「环境部署 → 全局热键」的占用提示 |
| **截图空白 / 识别不到** | 确认窗口没最小化；看环境部署里的自检是否 ✔；把窗口切回前台再让 AI 看一次；还不行试试让 AI 放大区域（`region`） |
| **圆团不显示** | 设置 → 小伙伴设置 → 环境部署 点「一键部署」；看「圆团运行依赖」是否缺 .NET / WebView2（缺了会显示下载地址） |
| **语音一直下不下来** | 检查网络后到 设置 → 语音 →「语音组件」点「重新下载」（会校验 SHA-256，失败自动重试一次）；也可用环境变量 `SCREEN_ACT_VOICE_KWS_DIR` 指向离线 voice-kws 目录，或用 `SCREEN_ACT_VOICE_KWS_URL` 指向镜像 zip |
| **模型下载失败** | 网络通了再点一次「一键部署」（会自动重试一次）；也可以用环境变量 `RAPIDOCR_MODEL_DIR` 指向离线模型目录 |

## 坏了？发一个诊断包

设置 → 小伙伴设置 → 环境部署 底部 → **导出诊断包**（可一键复制路径）→ 把 zip 发给作者。

包里有：版本、系统/显示器与 DPI、依赖、overlay 状态、自检结果与日志。**不含截图，也不含 OCR 识别到的文字。**

## 想了解更多

- [开发者版 README](README.dev.md) —— 架构、原理、全部功能与边界
- [完整产品说明](docs/DETAIL.md) · [更新日志](docs/CHANGELOG.md) · [引擎对比与测试](docs/BENCHMARK.md)
- GitHub：https://github.com/zhuanzhuank1ng1103/screen-act
- 许可：MIT（第三方素材见 `lib/overlay/LICENSE-assets.txt` 等）

---

screen-act · built for DeepSeek Harness
