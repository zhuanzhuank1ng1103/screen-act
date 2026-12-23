# 引擎对比与评测方法

> **0.70.0 / unified 说明（2026-12-23）**：下面旧数据（OCR 引擎对比、T03 等）属于旧 CUA/旧路径，**不能证明 `screen_action` 的通用成功率或速度**。0.70.0 unified 目前只有：全量 `npm test`，以及本机的一次同题初步对照——screen-act unified **92.3s completed** vs 原版标准模式 **615.8s 仍未完成（10 分钟上限中止）**，n=1、未随机、仅线索，不是正式 benchmark，也不能外推。

同一张 CUA 截图（1624×1042），三种识别方式的结果。数字来自一次实测，不代表通用基准。

| 引擎 | 设置 | 行数 | 耗时 | token | 观察 |
|---|---|---|---:|---:|---|
| **RapidOCR（默认）** | PP-OCRv6 det/rec small，本地 CPU | 64 | 首次 3.24s / 热 2.65s | **0** | 正文与侧栏都完整，带 confidence |
| 商业 OCR API（Qwen-VL-OCR 系） | 全屏，一次请求 | 94 个碎片 | 27.45s | 5519（in 3080 / out 2439） | 有重复片段、漏段 |
| Windows 内置 OCR（WinRT） | 原图 / 2× / 3× 放大 | 56 / 54 / 51 | 324 / 355 / 480ms 内核耗时（含启动约 0.74–0.88s） | 0 | 中文错字多，不能当主引擎 |

WinRT 错误样例（原样）：「旧 应 用 编 辑」「deepseel<」「0 牖 牛」——同一张截图。

RapidOCR 样例：「应用」「编辑」「deepseek」「HARNESS」「插件」「插件市场」「自动化任务」「工作区1」。

## 快速结论

- 本机环境下 **RapidOCR 又快又省又准**：0 token、2.6–3.2s、中文完整。
- 云端视觉/OCR 模型要 10–30s、数千 token，且输出结构不稳定，不适合作为每步都要跑的识屏层。
- WinRT 快但中文准确率不足。

## 怎么复现

评测用的屏幕样本含真实屏幕内容，未随仓库分发；上表是本机一次实测的结果，供参考。

---

## 0.61.2 · T01 本地 OCR 微基准（2026-12-18，本机）

> 口径：nearest-rank p50/p95，n 为样本数；每次运行前把截图复制到新的临时路径，绕过 `look()` 的按路径缓存，真的调用 RapidOCR。success = `bench/cases.json` 的 `expect` 关键标签全部出现在识别文本里（关键标签命中，不是 CER，也不是任务成功率）。
> 环境：Intel i9-14900HX 32 核 · 32GB · Windows 11 26200 · 单屏 2560×1600@150% · Node v26.15.0（评测进程）· RapidOCR PP-OCRv6 small，默认线程上限 8。
> 运行：`node bench/e2e/micro.mjs --runs 30 --cases conversation-2560,model-dialog-2560 --scenario full`
> 原始：`bench/e2e/results/micro-2026-12-18T09-07-37-076Z.jsonl`（`.meta.json` 同目录）

| case | 截图尺寸 | n | p50 (ms) | p95 (ms) | min | max | 关键标签 |
|---|---:|---:|---:|---:|---:|---:|---:|
| conversation-2560 | 2560×1528 | 30 | 2103 | 2750 | 1878 | 2978 | 30/30 |
| model-dialog-2560 | 2560×1528 | 30 | 1899 | 2383 | 1691 | 2386 | 30/30 |

这是**本地 OCR 单次调用的**基线；不含模型推理、CUA 动作与独立任务校验。真实模型端到端的任务成功率/时延要等 `bench/e2e/tasks.json` 的 runner 做完才能报。

### T01 轨迹管线样例（1 次，不算基准）

为了确认「真实模型 run → session 日志 → 统计/报告 → 独立 success 判定」这条管线能走通，跑了一次 subagent 样例任务（写文件 `BENCH-OK-424` → 读回 → 汇报；success 由 Node 读文件字节判断，不信模型自述）。n=1：

| 指标 | 值 |
|---|---:|
| durationMs | 5661 |
| firstFeedbackMs | 2357 |
| modelCalls | 4 |
| toolCalls | 3（write / read / send_message） |
| inputTokens | 30369 |
| outputTokens | 566 |
| cacheReadTokens | 112448 |
| toolErrors | 0 |
| success | true（文件字节独立核对） |

原始：[bench/e2e/results/t01-sample-trial.jsonl](results/t01-sample-trial.jsonl)。它不是 `tasks.json` 的桌面任务，也不是 20 次同条件对照；`firstActionMs/verifiedMs/retries` 仍是 null。`session-log.mjs` 也因此补了 subagent 的 `source.kind='agent-message'` 输入识别（原来只认 `user`）。

## 0.61.2 · T02 变化区增量 OCR A/B（2026-12-18，本机）

> 运行：`node bench/e2e/delta-ab.mjs --runs 6 --case conversation-2560`
> 样本：2560×1528 的 `conversation-2560`，在左下角叠加一块白底黑字 `DELTA 789`（合成的小变化）。同一进程里 A/B 交替顺序；每次重新复制两张截图、`resetState()`，先整屏读第一张建立状态，再只计**第二次 `lookDelta`（带 key 的差分那一步）**的墙钟。原始：`bench/e2e/results/delta-ab-2026-12-18T09-06-10-869Z.jsonl`。

| 路径 | n | p50 (ms) | p95 (ms) | min | max |
|---|---:|---:|---:|---:|---:|
| 旧：`SCREEN_ACT_OCR_INCREMENTAL=0`（整屏重读） | 6 | 2753 | 2861 | 2701 | 2861 |
| 新：变化区增量 OCR（默认开） | 6 | **1146** | **1169** | 1121 | 1169 |

- p50 为基线的 **41.6%**，p95 为 **40.9%**；两种路径的 delta 结果一致（added=1、changed=0、removed=1，均成功）。
- 这只证明**这一个合成小变化样本上的第二次读屏**变快；不是整项任务的时间加速，也不代表其他界面/滚动/换场景。换场景、大变化、区域太多、区域读不到字时会自动回退到整屏旧路径。
- 关掉新路径：`SCREEN_ACT_OCR_INCREMENTAL=0`。
- 统计/轨迹工具：`node bench/e2e/report.mjs <runs.jsonl | session.v4.jsonl.zstd>`。会话日志的逐 turn 解析（`bench/e2e/session-log.mjs`）只在真实 DSH 会话日志上做过解析器冒烟，**不构成对照基准**。

## 0.61.2 · T03 取消语义探针（2026-12-18，本机，1 次）

> 只读探针：`screen_act_background` 起一个后台会话，让它的 `cua_run_code` 每 250ms 往本地日志追加一行时间戳（不动键鼠、不点屏幕），约 13 秒后从主会话用 `screen_act_background cancel` 取消，随后观察 8 秒。
> 证据：`bench/e2e/results/t03-cancel-probe.json`、`bench/e2e/results/t03-cancel-probe.log`

| 事件 | 时间（ms，epoch） |
|---|---:|
| 主会话发出 `screen_act_background cancel` 的 tool/call | 1797585171480 |
| 后台 `cua_run_code` tool/result：`Error: tool call aborted: execution canceled; retained variables were cleared` | 1797585174528 |
| 探针日志最后一条写入 | 1797585174420 |
| 后台 `turn/end` reason `aborted`（user） | 1797585174528 |

- 取消请求 → abort 结果：**3048 ms**；取消请求 → 最后一条日志：**2940 ms**；之后 8s 日志行数不再增加（停在 46 行）。
- **结论**：DSH 的取消语义成立（`cua_run_code` 会被中止、后台状态 `cancelled`），但这一例的延迟约 **3 秒**，远高于规划里 T03 写的「全停请求 → 最后动作 p95 ≤ 300ms」目标。要压到这个目标需要 DSH/PTC 侧更快地终止/检查 abort（不属于 screen-act 插件能改的范围），目前不能声称 T03 的 300ms 验收通过。
- 这一例是后台会话的 `cua_run_code`（非 owner、非真实鼠标动作、n=1）；owner 轮次中 INPUT_IDLE 触发闩锁+取消的接线现在有 `tests/test_interrupt_wiring.mjs`（假 ctx 调真实 `apply()`，驱动注册的回调）覆盖，**真实键鼠驱动的 20 次实机验收仍未做**。

### 这 3 秒是哪来的（源码定位）

`dsh-ptc-runtime-node/lib/index.js`（DSH 0.3.0-rc.4 asar）：

- 第 82–83 行：Node PTC 配置默认 `stopGraceMs: 3000`、`graceMs: 3000`。
- 第 1266–1287 行 `interruptEvaluation(evaluation)`：中止时它先在 `this.config.stopGraceMs`（默认 3 秒）内等 `channel.revoke()` / 程序完成；超时就抛 `execution did not settle within ...ms`。
- 第 1215–1220 行：如果 `retainsState` 为真且 `interrupted`，会先 `await this.interruptEvaluation(evaluation)`；这一步拿不到“已 settle”的结果，才 `terminate()`。
- 所以对一个**不主动检查 AbortSignal 的普通 JS 循环**（探针就是），取消要走满 `stopGraceMs`，实测 3048ms 正好对得上；这不是 `cua_run_code` 还在发射鼠标事件。真正会操作键鼠的 `cua` 调用另有自己的 abort 检查（`dsh-cua/lib/index.js` 870+ 行），未单独测到它的首动作停止延迟。
- 本次没有改 DSH 的 `stopGraceMs` 配置（不在 screen-act 插件职责内，也不应擅自改用户配置）。如果 DSH 以后把它做成可配并调小，或 PTC runtime 能立刻 revoke，这个下限才可能降到 T03 的 300ms。

### T03 owner 轮次用一个「注入键」试了一下（负对照）

想在 owner 自己这一轮里试 `INPUT_IDLE → 闩锁 → 取消`：`cua_run_code` 跑一个 30 秒的写日志循环，同时在约 3.3s 时用 PowerShell `keybd_event(VK_F24)` 注入一次按键（无害、不输入字符）。

| 时间（epoch ms） | 事件 |
|---|---:|
| 1797585675219 | cua_run_code 循环开始 |
| 1797585678577 | keybd_event(VK_F24) 注入（开始后 3358 ms） |
| 1797585706183 | 循环照常跑完 `done`（注入后 27606 ms） |

结果：**没有取消**，122 行日志一直到 `done`。原因不是闩锁失败，而是 overlay 的输入钩子**只统计非注入输入**：`lib/overlay/Overlay.cs:1756-1784` 用 `(info.flags & 0x3) == 0` 才更新 `lastRealUserInputTick`；`keybd_event`/`SendInput` 都带 INJECTED 标志，会被过滤。所以 `INPUT_IDLE` 报的 idle 一直很大，handler 的 `v<600` 不成立，不置锁。

**结论**：合成注入不能代替真实用户键鼠；这条 `INPUT_IDLE → 闩锁 → 取消` 的真实机器验收仍需人工按一次键/动鼠标（或测试时直接给 overlay 喂 `INPUT_IDLE 0` 事件）。这次同时验证了「注入输入不会误触发接管」的负对照符合设计。证据：`bench/e2e/results/t03-owner-inject-probe.json` + `.log`。

### T03 owner 轮次真实键鼠输入验收（1 次，通过）

用户按指示在 owner 本轮的 60 秒 `cua_run_code` 写日志循环里，用**真实**鼠标/键盘动了一下。

| 时间（epoch ms） | 事件 |
|---|---:|
| 1797586651409 | turn 439 的 `cua_run_code` tool/call |
| 1797586651419 | 探针日志 `start` |
| 1797586655029 | 探针日志最后一条 tick（之后 90ms 就被中止） |
| 1797586655119 | tool/result：`Error: tool call aborted: execution canceled; retained variables were cleared` |
| 1797586655121 | `turn/end`，reason `aborted`（user） |

- 从 tool/call 到 abort = **3710ms**，从 start 到最后一条 tick = **3610ms**，最后 tick 到 abort = 90ms；日志共 16 行，**没有 `done` 行**。
- **结论**：真实键鼠输入 → `INPUT_IDLE<600` → `interruptGate` 闩锁 → `sessionController.cancel(owner)` → 当前 `cua_run_code` 被中止（tool/result `execution canceled`、turn/end `aborted user`）。**owner 真实输入路径 1 次通过**；与上一节合成注入被过滤形成对照。
- **限制**：真实输入发生的准确时刻没有记录，只能确定在前 3.61 秒内，因此不能从这次算出「输入→停止」的精确延迟；1 次也不是 20 次验收。`stopGraceMs=3000` 导致的 ~3 秒停止延迟仍存在（见上一节）。
- 证据：`bench/e2e/results/t03-owner-real-input-probe.json` + `.log`。

**决定（用户）**：选 B —— **不改 DSH 的 `stopGraceMs`**，300ms 目标记为未达（受 DSH 默认 3000ms 限制），不做改配置的对照实验。保留现状与以下记录：取消成立、真实键鼠路径 1 次通过、延迟下限约 3s 来自 DSH。

## T01 headless e2e runner 初版（2026-12-18，隔离 profile，n=3/任务）

`bench/e2e/runner.mjs` 驱动隔离的 `DSH_E2E_HOME`（headless profile + 真实模型 zz4 + 本地 screen-act link）。任务来自 `tasks.runner.json`，success 由独立校验器给出（文件字节 / 答案含预期码 / runner 侧 `lookTargets` 参考坐标比对），不是模型自述。**这是自动化小任务，不是 tasks.json 的 10 个桌面场景**；原始：`bench/e2e/results/e2e-runner-n3.jsonl`。

| 任务 | success | duration p50 / p95 (ms) | firstFeedback p50 / p95 (ms) | modelCalls | inputTokens p50 / p95 |
|---|---:|---:|---:|---:|---:|
| file-write-marker | 3/3 | 4986 / 6461 | 1671 / 2491 | 3 | 1026 / 1026 |
| file-read-answer | 3/3 | 1881 / 2602 | 1074 / 1119 | 2 | 720 / 784 |
| screen-look-target | 3/3 | 4270 / 4833 | 1321 / 1488 | 2 | 682 / 718 |

- 3 个任务各 3 次，9/9；n=3 的 p95 就是最大值，只能算初步基线，不代表稳。
- headless 里 `sessionController` 不可用（自检 4 项注意），但 `screen_look`、`screen_act_check`、`cua_run_code` 实际可用；web-app 的 cua.patch 以 insert 方式加入后 `cua_run_code` 找到。
- 没有改真实 desktop profile/DSH 配置。临时 profile 里没有保留凭据副本；`ZZ4_API_KEY` 只放在测试进程环境。

**第 4 个任务 `winform-read-code`（桌面窗口，n=1）**：fixture 是 `bench/e2e/fixtures/winform-fixture.ps1`（WinForms 窗口：`CODE: <随机码>` 标签 + `CONFIRM` 按钮）。runner 用子进程起窗口、等 ready 文件；verify 要求答案含随机码 **且**点击结果文件不存在。结果：**success（1/1）**，durationMs 37927，firstFeedbackMs 1524，modelCalls 12，toolCalls 11，toolErrors 2，inputTokens 12163，outputTokens 4192，cacheReadTokens 251904。花了很多次工具调用（模型用 cua 找这个 PowerShell 窗口不顺利，最后靠 PowerShell UIA 读控件文本）——n=1 只是初样，不代表正式桌面场景验收。原始：`bench/e2e/results/e2e-runner-winform-n1.jsonl`。

**第 5 个任务 `winform-click-confirm`（桌面窗口，n=1，失败）**：同一 fixture，要求点 `CONFIRM`，verify 查 `result.txt` 里有没有 `clicked`。结果 **success=false**：模型回报「没能点击到 CONFIRM，窗口文字仍为 `CODE: QX-1753`，没有变成 DONE；电脑操控接口未能找到并接入该窗口」。durationMs 108382，modelCalls 32，toolCalls 31，toolErrors 3，inputTokens 18270，outputTokens 12976，cacheReadTokens 823232。**当前 blocker：cua 没能把 PowerShell 宿主窗口找到并接入**（读码那条是靠 PowerShell UIA 绕过的，点击没有别的合规路径）。失败也被独立校验器如实判为 false。原始：`bench/e2e/results/e2e-runner-winform-click-n1.jsonl`。

读了这次会话的 tool/result 才看清原因：cua 的 `getApp` / 应用接入会走 `userQuestions.ask` 请求「是否允许访问该应用」，而 headless profile 没有能回答这个问题的 UI/answerer，报 `ToolCallError: no user-questions answerer accepted the request`。这是 **headless 下的应用授权阻塞**，不是坐标找错。要解决得给隔离 headless 加一个只用于测试的 userQuestions 应答器，或预先写 cua 的应用授权存储（`CuaPermissionStore` 的 `always` grant）；本轮没做。也试过把 fixture 从 PowerShell 脚本换成独立编译的 WinForms exe（`fixtures/winform-fixture.exe`，6KB，由 `winform-fixture.cs` 用 .NET Framework csc 编译）——`cua.listApps` 能看到 `winform-fixture` 了，但同样卡在 `no user-questions answerer`；绕不开应用授权。

**测试应答器 + exe fixture 的点击（通过，n=1）**：在隔离 profile 装了 `bench/e2e/headless-approver`（只对 cua-app-access / cua-system-input 回 `intent.approve`，其余 next）后，`winform-click-confirm` 仍失败：模型说目标窗口报 Visible=False，cua.listWindows 只有 DSH 一个窗口（PowerShell 宿主的窗口）。改用独立 exe fixture 的 `exefixture-click-confirm`：n=1 **success**，durationMs 12261，modelCalls 7，toolCalls 6，toolErrors 0，inputTokens 6838，outputTokens 509，cacheReadTokens 130816。点击链路本身能通，之前是 PowerShell 宿主窗口对 cua 不可见。原始：`bench/e2e/results/e2e-runner-exefixture-click-n1.jsonl`。

**第 8 个任务 `exefixture-fill-field`（n=1，通过）**：exe fixture 加 TextBox + SUBMIT；填 `ZX-902` 再点 SUBMIT；verify result.txt 含 `text:ZX-902`。success 1/1，durationMs 10275，firstFeedbackMs 735，modelCalls 6，toolCalls 5，toolErrors 0，inputTokens 9361，outputTokens 697，cacheReadTokens 114048。原始：`bench/e2e/results/e2e-runner-exefixture-fill-n1.jsonl`。

### T01 exe-fixture 桌面窗口基线（n=3/任务，2026-12-18）

`node bench/e2e/runner.mjs --task exefixture-read-code,exefixture-click-confirm,exefixture-fill-field --runs 3`（隔离 headless profile + 测试用应答器）。原始：`bench/e2e/results/e2e-runner-exefixture-n3.jsonl`。

| 任务 | success | duration p50 / p95 (ms) | firstFeedback p50 / p95 (ms) | modelCalls p50 / p95 | inputTokens p50 / p95 | toolErrors |
|---|---:|---:|---:|---:|---:|---:|
| exefixture-read-code | 3/3 | 6182 / 10796 | 1160 / 1185 | 5 / 6 | 6277 / 6426 | 0 |
| exefixture-click-confirm | 3/3 | 12422 / 12966 | 895 / 1219 | 6 / 8 | 6973 / 7857 | 0 |
| exefixture-fill-field | 3/3 | 11352 / 18476 | 1135 / 1360 | 7 / 8 | 8230 / 9072 | 0 |

9/9 通过；n=3 的 p95 就是最大值，是初步基线。这几条都是同一台机器、隔离 headless、真实模型 zz4（deepseek-v4.1-flash-1214）。**这不是 tasks.json 全部 10 个桌面设计场景的验收**；跨应用复制、重命名、后台任务、停止/接管等还没接到 runner。

### 追加的两个桌面任务（n=1）

| 任务 | success | durationMs | firstFeedbackMs | modelCalls | toolCalls | toolErrors | inputTokens | outputTokens |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| exefixture-two-step | 1/1 | 12584 | 792 | 8 | 7 | 0 | 7846 | 794 |
| exefixture-close-dialog | 1/1 | 8472 | 947 | 7 | 6 | 0 | 6454 | 652 |

- 两步：先点 CONFIRM（标签变 DONE）再填 `STEP-42` 点 SUBMIT；verify 查 result 含 `clicked` 与 `text:STEP-42`。
- 关窗：fixture 新增 CLOSE 按钮（点击写 `closed` 后 Close）；verify 查 result 含 `closed`。
- 原始：`bench/e2e/results/e2e-runner-exefixture-two-step-n1.jsonl`、`...-close-n1.jsonl`。

### T01 exe-fixture 正式跑量（n=20/任务，2026-12-18）

`node bench/e2e/runner.mjs --task exefixture-read-code,exefixture-click-confirm,exefixture-fill-field --runs 20`。同一台机器、隔离 headless profile、真实模型 zz4、测试用应答器。原始：`bench/e2e/results/e2e-runner-exefixture-n20.jsonl`（60 条）。

| 任务 | success | duration p50 / p95 (ms) | firstFeedback p50 / p95 (ms) | modelCalls p50 / p95 | inputTokens p50 / p95 | outputTokens p50 / p95 |
|---|---:|---:|---:|---:|---:|---:|
| exefixture-read-code | 20/20 | 6699 / 10708 | 998 / 1427 | 5 / 7 | 6158 / 6851 | 450 / 611 |
| exefixture-click-confirm | 20/20 | 8551 / 12907 | 846 / 1339 | 6 / 8 | 7139 / 8075 | 543 / 714 |
| exefixture-fill-field | 20/20 | 11308 / 14807 | 830 / 1064 | 7 / 8 | 8547 / 9201 | 683 / 870 |

- 合计 **60/60 success**；duration p50 9264 / p95 12907；modelCalls p50 6 / p95 8。
- 60 次里出现 **1 次 toolError**（在 read-code 组，模型重试后仍成功）；toolErrors mean 0.017。
- 这三条是桌面窗口任务（读码、点击按钮、填输入框+提交）。**不是 tasks.json 全部 10 场景**；two-step/close 还只有 n=1；file/screen 小任务还是 n=3。n=20 的 p95 也是样本极值（nearest-rank，n=20 → 第 19 个）。

### 追加：two-step / close-dialog 的 n=20 基线（2026-12-18）

`node bench/e2e/runner.mjs --task exefixture-two-step,exefixture-close-dialog --runs 20`。原始：`bench/e2e/results/e2e-runner-exefixture-two-close-n20.jsonl`（40 条）。

| 任务 | success | duration p50 / p95 (ms) | firstFeedback p50 / p95 (ms) | modelCalls p50 / p95 | inputTokens p50 / p95 | outputTokens p50 / p95 |
|---|---:|---:|---:|---:|---:|---:|
| exefixture-two-step | 20/20 | 12897 / 17144 | 825 / 1395 | 8 / 8 | 8593 / 10181 | 868 / 1024 |
| exefixture-close-dialog | 20/20 | 9212 / 11575 | 802 / 1309 | 7 / 7 | 6357 / 6983 | 551 / 735 |

合计 40/40 success，toolErrors 0。加上前一轮，5 条 exefixture 任务现在都各有 n=20 的正式基线（100 条 trial）。file/screen 小任务还是 n=3；PowerShell 宿主窗口的 read-code/click 仍只有 n=1 且 click 失败。

### file / screen_look 小任务 n=20 基线（2026-12-18）

`node bench/e2e/runner.mjs --task file-write-marker,file-read-answer,screen-look-target --runs 20`。原始：`bench/e2e/results/e2e-runner-small-n20.jsonl`（60 条）。

| 任务 | success | duration p50 / p95 (ms) | firstFeedback p50 / p95 (ms) | modelCalls p50 / p95 | inputTokens p50 / p95 | outputTokens p50 / p95 |
|---|---:|---:|---:|---:|---:|---:|
| file-write-marker | 20/20 | 4509 / 6640 | 1247 / 2191 | 3 / 5 | 1159 / 1718 | 350 / 736 |
| file-read-answer | 20/20 | 1570 / 2072 | 911 / 1363 | 2 / 2 | 704 / 720 | 87 / 89 |
| screen-look-target | 20/20 | 4985 / 7585 | 1136 / 2323 | 2 / 2 | 645 / 769 | 93 / 193 |

- 合计 **60/60 success**；overall duration p50 4353 / p95 6640；toolErrors mean 0.133（file-write 组 mean 0.4：20 次里共 8 次工具报错但都重试后成功）。
- 至此 8/10 个自动化任务有 n=20 基线（共 160 条 trial）。PowerShell 宿主窗口的 `winform-read-code`（n=1 通过）与 `winform-click-confirm`（n=1 失败）没跑 20；已由 exefixture 的 read/click 替代。

### 第 11 个任务：跨窗口复制（n=1，通过）

`exefixture-copy-across-windows`：同时起两个 exe fixture 窗口（A 在 x=120、B 在 x=980，top=200），把 A 的 CODE 填到 B 的输入框并点 B 的 SUBMIT；verify 查 B 的 result 文件含 `text:<CODE>`。success 1/1，duration 20984ms、firstFeedback 887ms、modelCalls 10、toolCalls 9、toolErrors 3（重试后成功）、inputTokens 12425、outputTokens 1998、cacheRead 209600。原始：`bench/e2e/results/e2e-runner-exefixture-copy-n1.jsonl`。runner 现在支持 `fixtures:[...]` 多 fixture 和窗口 `-Left/-Top` 摆位。

## T02 多场景 A/B（`delta-scenarios.mjs`，n=3/场景/模式）

底图 `conversation-2560.png`，由 sharp 合成 7 种变化；每个场景 on/off 各跑 3 次，只计第二次 `lookDelta`。原始：`bench/e2e/results/delta-scenarios-n3.jsonl`。

| 场景（合成） | off p50 ms | on p50 ms | on 走增量 | 结果 |
|---|---:|---:|---:|---|
| add-text-bl（左下加一行字） | 1875 | 865 | 3/3 | delta，add/rem 与 off 一致 |
| add-text-tr（右上加一行字） | 1893 | 826 | 3/3 | delta，add 与 off 一致 |
| multi-two（两处加字） | 1932 | 1551 | 3/3 | delta，add 与 off 一致 |
| dialog（中间白框+文字） | 1782 | 1776 | 0/3 | 回退全屏，add/rem 与 off 一致 |
| cover-line（盖住一块文字区） | 1862 | 1788 | 0/3 | 回退全屏，add/rem 与 off 一致 |
| cursor-dot（8×8 小黑点） | 136 | 133 | 0/3 | same（差分没发现，走 same 分支） |
| half-change（下半屏空白，结构大改） | 1590 | 1609 | 0/3 | full（回退全屏） |

**修过的两处**：① `lib/ocr.mjs` 增量路径加 `mergeSameBaselineLines()`（同基线 + 水平重叠/紧贴的相邻行合并），修掉「`DELTA 789` 被切成 `DELTA`、`789` 两行」这种与全屏不同的切分；② 新增 `INCREMENTAL_MAX_AREA_RATIO = 0.02`（原判 0.30）：dialog（areaRatio 0.05）和 cover-line（0.022）面积大，之前走增量时 add/rem 与 off 不一致；现在面积 >0.02 一律回退。修后 add-text-bl 的 add/rem 一致，add-text-tr 与 multi-two 的 added 一致但 removed 仍不一致（详见下文 n=30 更正）；增量只在 areaRatio ≤0.02 的 3 个「加字」场景生效并提速（约 0.43–0.46 倍 p50）。`tests/test_ocr_incremental.mjs` 改用 2560 的 conversation 截图做增量真 OCR 测试（900 小图的 6.4% 变化现在按新阈值会回退）。`npm test` 33/33。

## 追加：第 12 个任务 `file-rename-fixture`（n=1，通过）

setup 在 RUN_DIR 写 `fixture-a.txt`（内容 rename-me-QX-88），prompt 要求改名为 `bench-renamed.txt`；verify `all`：新文件含同一内容、旧文件不存在。success 1/1：durationMs 4792，firstFeedbackMs 1341，modelCalls 3，toolCalls 2，toolErrors 0，inputTokens 1128，outputTokens 559，cacheReadTokens 45952。原始：`bench/e2e/results/e2e-runner-file-rename-n1.jsonl`。

### copy-across-windows / file-rename 的 n=20 基线（2026-12-18）

`node bench/e2e/runner.mjs --task exefixture-copy-across-windows,file-rename-fixture --runs 20`。原始：`bench/e2e/results/e2e-runner-copy-rename-n20.jsonl`。

| 任务 | success | duration p50 / p95 (ms) | firstFeedback p50 / p95 (ms) | modelCalls p50 / p95 | inputTokens p50 / p95 | outputTokens p50 / p95 | toolErrors mean |
|---|---:|---:|---:|---:|---:|---:|---:|
| exefixture-copy-across-windows | 20/20 | 14222 / 17691 | 775 / 1082 | 8 / 10 | 10747 / 11910 | 1133 / 1767 | 0.2 |
| file-rename-fixture | 20/20 | 3697 / 5648 | 1830 / 2343 | 2 / 3 | 1059 / 1200 | 427 / 659 | 0 |

合计 40/40 success。**至此 10 个「有效」自动化任务都有 n=20 基线**（此前 8 个 + 本轮 2 个；总计 200 条 n=20 trial）。两个 PowerShell 宿主窗口任务标 `deprecated:true` 并从默认运行中排除（`winform-read-code` n=1 通过、`winform-click-confirm` n=1 失败；被 exefixture-read-code / exefixture-click-confirm 替代），显式 `--task` 仍可跑。**仍未接 runner**：background-task、stop-mid-cua、takeover-mid-cua（需要宿主功能/真实键鼠）。

### 全进程树内存 / CPU 采样（新增，2026-12-18）

runner 的 `runHeadless` 除了 500ms 的根进程 `Get-Process` 采样，还每 1000ms 用 `Get-CimInstance Win32_Process | Select ProcessId,ParentProcessId,WorkingSetSize,KernelModeTime,UserModeTime` 从子进程 pid 按 ParentProcessId 递归求和（root+后代），写入 `peakTreeWorkingSetMb`、`treeCpuSeconds`（CPU = (Kernel+User)/1e7 秒）；`stats.mjs` 的 RUN_METRICS 同步加这两项。

- 样例 `exefixture-click-confirm` n=1：root-only `peakWorkingSetMb=321` / `cpuSeconds=2.45`；**整树 `peakTreeWorkingSetMb=1357` / `treeCpuSeconds=4.25`** —— 只测根进程会严重低估（子进程在 cua/UI 操作时出现）。
- 样例 `file-write-marker` n=1：root 316/1.98s，树 315/1.98s（这一条没有大子进程）。
- 注意：**之前那批 n=20 基线是在加树采样之前跑的，tree 字段为 null**，没有重跑（重跑 200 条太贵）；要树指标就用新 runner 重采。

### T02 n=30 正式 A/B（三个真正走增量的场景，2026-12-18）

`node bench/e2e/delta-scenarios.mjs --runs 30 --scenario add-text-bl,add-text-tr,multi-two`。原始：`bench/e2e/results/delta-scenarios-active-n30.jsonl`（每场景 on/off 各 30 条）。

| 场景 | off p50 / p95 (ms) | on p50 / p95 (ms) | 比例 p50 / p95 | on 走增量 | added 一致 | removed 一致 |
|---|---:|---:|---:|---:|---|---|
| add-text-bl | 1839 / 1880 | 815 / 867 | 44.3% / 46.1% | 30/30 | 是 | 是 |
| add-text-tr | 1939 / 2571 | 807 / 1184 | 41.6% / 46.0% | 30/30 | 是 | **否**（off 2 vs on 1） |
| multi-two | 1992 / 2200 | 1616 / 1779 | 81.1% / 80.9% | 30/30 | 是 | **否**（off 4 vs on 2） |

**更正前一轮的说法**：n=3 时我们只核对了 `added`，漏看了 `removed`。n=30 复核发现 add-text-tr / multi-two 的 removed 计数仍不一致（off 比 on 多移除）。例 add-text-tr：全屏 off 移除了 `×` 和 `C+`，增量 on 只移除 `×`、保留了 `C+`——无法确定是「增量旧内容残留」还是「全屏 OCR 这次漏检了 C+ 这个小字」（没有标注真值）。**所以「on/off 结果完全等价」仍未通过**，T02 只能判部分完成。

### 新增指标（2026-12-18）

- **retries**（不再是 null）：定义 = **同一 turn 内，某个 tool/call 的 result 为 isError 后，再次发出同名 + 同 arguments 的 tool/call**（`session-log.mjs` 用 callId 关联 result）。已回填 228 条历史 trial：10 个 n=20 任务中 file-write-marker 平均 retries=0.40（与 toolErrors mean 0.40 相等），其余 9 个均值 0；exefixture-read toolErrors mean 0.05、copy 0.20 但 retries 均 0 —— 证明 retries 不是简单等于 toolErrors。`npm test` 新增单测（34 条）。
- **语音计时**：`stats.mjs` 的 RUN_METRICS 预留 `speechEndToFirstFeedbackMs`、`speechEndToFirstActionMs`；本轮 headless runner 用文本 prompt，**没有真实语音输入 → 这两个字段全为 null = 未测量**，没有模拟数字。
- **进程树资源**：见上一节（peakTreeWorkingSetMb / treeCpuSeconds）。

## T02 removed 差异根因（真值核对，2026-12-18）

对 add-text-tr（右上叠加 `TOPRIGHT 123`，rect x=W-390,y=30,w=360,h=54）与 multi-two 重新做了真值核对：

- 真值：被白框盖住的顶部文字 `×`（box 2527,29）应消失；`G`（2421,97，白框下沿 84 之下）**没被盖住，应保留**；`C+`（387,517）离改动区很远，**应保留**。
- base 图连续 5 次 `look()`：每次都识别出 `C+@387,517`（confidence 0.617）与 `×`。modified 图连续 5 次全屏 `look()`：`C+`、`×` 都不再出现 → off 全屏路径把 **应保留的 `C+` 错误地算成 removed**。
- add-text-tr：off removed = `×` + `C+`；on removed = `×`。**on 与真值一致**（留住了仍存在的 C+），off 误伤。
- multi-two：off removed = `×`、`G`、`C+`、`孫家賦`；on removed = `×`、`孫家賦`。`G`（2421,97）在白框下沿之外、`C+` 远离改动区 → 都该保留，**on 与真值一致**。
- 结论：removed 计数差异**不是增量旧内容残留**，而是换图后**全屏整页 OCR 的检测召回下降（漏掉小字）**；增量保留了未变像素的旧行，反而更对。之前「on/off 完全等价」的两种说法都不准；已保留本条真值核对。

## T02 端到端 A/B（n=20/组×3 任务类，修正后）

- 第一版 fixture「大弹窗」areaRatio=0.05 > 0.02 → on 也回退全屏，**无效**；文件保留为 `e2e-delta-ab-dialogfallback-*.jsonl`。
- 修正版 fixture：a=conversation-2560.png；b=左下加 `BENCH-DIALOG 42`（areaRatio 0.008）；c=b 右上再加 `BENCH-STEP2 77`（0.008）。on/off 交错（mode1 20 次每任务，再 mode0；同 task/model/权限）。原始：`e2e-delta-ab-1.jsonl`（on）、`e2e-delta-ab-0.jsonl`（off）；`firstFeedbackMs` 来自 session 事件。
- 结果（p50/p95 ms）：

| 任务 | on 总耗时 | off 总耗时 | on screen_look 累计 | off screen_look 累计 | on/off success | on/off modelCalls | on/off input tokens p50 |
|---|---:|---:|---:|---:|---|---|---|
| delta-e2e-read（读新增文字） | 7799 / 10225 | 8004 / 8765 | 4741 | 5572 | 20/20 vs 20/20 | 3 vs 3 | 2074 vs 2072 |
| delta-e2e-locate（报告新增文字坐标） | 7446 / 8247 | 7878 / 9305 | 4576 | 5544 | **0/20 vs 20/20** | 3 vs 3 | 2026 vs 2029 |
| delta-e2e-two-step（连续两次变化） | 10587 / 14263 | 12923 / 16085 | 5852 | 8061 | 20/20 vs 20/20 | 4 vs 4 | 2329 vs 2411 |

- **locate 失败原因**：on 模式增量返回中心坐标 `(198,1465)`，full 参考 `(195,1466)`（Δ=(3,1)，约 3.16px）；verify 的 `screenLookTarget` 是**精确字符串**匹配，所以 20 次全被判 false（不是模型随机错）。说明增量区域 OCR 坐标与全屏 OCR 有约 3px 偏差（要求 ±3px 时算超了）。真实中心还需另行标定。
- 其余任务 success 无回退；retries 0、toolErrors 0；两模式下 modelCalls 与 token 基本一致（token 有自然波动）。整体 off 60/60 vs on 40/60（因 locate 判据）。**整任务未出现稳定 20–30% 提速**：read p50 -2.6%、locate -5.5%、two-step -18.1%；不能宣称整体提速。
- targets/query 不走 lookDelta（`lookTargets` 直接全屏）→ **未覆盖增量**。

## T02 locate 真值重评 + T01-A 收尾（2026-12-18）

### locate 真值

- 目标文字 `BENCH-DIALOG 42` 在 b.png 的像素文字包围盒（灰度<100 的 bbox）：left 45, top 1453, right 351, bottom 1477 → 真值中心 **(198,1465)**。容器白框 30..390 × 1438..1492。
- 原 `e2e-delta-ab-1.jsonl` 的 0/20 记录**未删、未改 success**；每条加了 `verifierStatus:'verifier_invalid'`、`verifierNote`、`rescore {truthCenter, point, insideTarget, errorPx}`。重评副本 `e2e-delta-ab-1.rescored.jsonl` / `-0.rescored.jsonl`。真值在 `locate-truth.json`。
- 重评：**on 20/20 点 (198,1465)，误差 0px；off 20/20 点 (195,1466)，误差 3.16px；两者都在文字包围盒内**。原 0/20 判为 verifier_invalid（精确字符串判据过严），不是产品失败也不是自动给成功。
- 该任务是静态截图的「报告坐标」，没有真实可点击控件 → “真实点击是否触发预期结果”**N/A（未验证）**；几何命中成立。后续若要有真实点击结果，需要真窗口 fixture。
- 结论：**T02 已验证的小范围变化路径通过**（已验证场景真值一致、无旧内容残留、locate 点进目标区域、大变化回退 full、修正判据后端到端成功率 on/off 均 60/60）。**未覆盖：targets/query（不走增量）、真实多应用/多 DPI/多字号、真正点击结果。** 不宣称所有任务稳定提速 20–30%；已得到：screen_look 累计耗时下降低约 15–27%，two-step p50 总耗时 -18.1%，read 整任务收益小且 p95 未一致改善。

### T01-A / T01-B 拆分

- **T01-A 评测基础设施：完成**：runner/stats/trace、覆盖映射（coverage.json + --check）、retries 定义与回填、树采样、语音字段未测量占位、10 个有效任务 n=20。
- 代表性进程树资源采样（n=1 each，`e2e-tree-sample-n1.jsonl`）：file-write root 348MB/tree 344MB（没大子进程）；screen-look root 644/tree 626MB；exefixture-two-step root 357MB/tree **1400MB**，root CPU 2.64s / tree 4.81s。**之前的 200 条 n=20 tree 字段仍为 null**（不重跑；历史 null 保留）。
- 采样开销粗测（单次，噪声大）：file-write with tree 3144ms vs no-tree 2275ms（+38%）；screen-look 4090 vs 4390ms（-7%）。无法判定明显增耗，未做统计检验；这只是 smoke。no-tree 用 `DSH_E2E_NO_TREE=1`。
- **T01-B 未完成**：background-task（依赖 T05 回执/无 sessionController）、stop-mid-cua 与 takeover-mid-cua（仅模拟链路，真实键鼠待 T03）、语音计时未测、真实多应用/DPI 覆盖。

### locate 重评对外口径（用户指定）

- 该样本上增量坐标与真值中心一致，全屏差 3.16px，两者都落在目标 bbox 内；
- 样本数为 1 张静态图，不构成“增量普遍更准”的结论；
- 几何命中 ≠ 真实点击成功，后者仍未验证。
- 此前只采根进程会显著低估资源占用（two-step root 357MB / 树 1400MB），历史 root-only 数据不可用于横向比较。

## T03 真实物理输入停止：13 条 overlay-input 基线（2026-12-18 重启后）

- 数据：`bench/e2e/results/t03-live-trace.jsonl` 中 `kind='t03-takeover-trace' && path='overlay-input'` 的 13 条（同一 host 实例，active 释放修复后连续采到；旧 2 条无 path 不计）。
- 全部为真实键鼠钩子（QPC REAL_INPUT → host），非 synthetic；`cuaAfterLatch` 非零 0/13。
- 指标（nearest-rank，n=13）：

| 指标 | n | p50 | p95 |
|---|---:|---:|---:|
| ipcMinusInputMs | 13 | 78.7 | 133.5 |
| latchMinusHostRecvMs | 13 | 0.2 | 0.4 |
| latchMinusInputMs | 13 | 78.8 | 133.7 |
| feedbackMinusInputMs | 13 | 78.9 | 133.7 |
| abortMinusCancelMs | 13 | 2.1 | 34.3 |

- 本地停止响应：**这次 n=13 p50 78.8 / p95 133.7ms，≤300ms 达标**（仅此路径）；主要耗时在 IPC（p50 78.7ms），闩锁逻辑 0.2ms。
- 同实例 `screen_act_check` 的 T03 状态：`activeTurn=true latched=false cuaExecInFlight=0 · 最近 REAL_INPUT=2026-12-18T14:48:31.581Z · 最近 latch=2026-12-18T14:47:14.887Z · traces=13 · 最近端到端=76.3ms cuaAfterLatch=0` → 状态快照生效，新用户消息后 latched=false。
- `t03-orphan-abort` 计数 = 0（13 条成功样本期间）；`t03-skip` 486 条（多为空闲/无活跃 turn 时的输入，不能当触发失败）；`qpc-sample` 11575。
- 仍只覆盖「overlay-input」一条路径；click/type/scroll 等动作类型矩阵、stop-overlay/pre-execute-deny 的实测、注入负对照、恢复路径均未完成——T03 整体仍未验收。

## T03 动作类型矩阵 + 恢复/负对照（2026-12-18 晚，多次重启后的真实样本）

- 基线 `overlay-input`（cua 只读循环）：13 条（p50 78.8 / p95 133.7ms）。
- **click**（screen_act_background 起的 cua 点 T03ActionClick CONFIRM）：3 条 overlay-input（seq14–16），`result.txt` 记录 clicked；cuaAfterLatch 0。
- **typeText/paste**（T03ActionType 输入框）：3 条（seq17–19：132.4 / 309 / 0.8ms）。**其中 309ms 超 300**：`ipc=107.1ms`、`latchMinusHostRecvMs=201.9ms` → 逻辑延迟异常，非 IPC 的锅，样本保留。
- **scroll**（T03ScrollTarget 列表）：7 条（seq20–26：0.9 / 64.8 / 65 / 160.3 / 71.5 / 6.6 / 73.7ms）。
- **thinking / 无动作**：修改后（REAL_INPUT 必须在 turn start 800ms 后、600ms 内），真实 mouse 输入 → latch（`abortKind=idle-latch`、`tInputNs` 非空、`latchMinusInputMs=15.7`、ipc 15.5、logic 0.2）、无 cancel，随后的 cua_run_code 被 pre-execute deny。之前两次结果作废（发消息的键击 / 初始 INPUT_IDLE 0 污点）。
- **注入负对照**：在一轮里起 cua 循环、keybd_event 注入 F24 → trace/qpc 行数 14364→14364、qpc 13698→13698，0 新增；不产生 latch 样本。边界：只证明「注入输入不触发闩锁」，不证明管道正确。
- **恢复路径（假 ctx 测试）**：stopFromOverlay 清空队列（不补发）+ 新用户消息解锁，连续 3 次 stop→unlock 状态一致、各写 1 条 stop-overlay trace（`tests/test_stability_diag.mjs`）。真实样本 31 条 overlay-input 期间 `cuaAfterLatch` 全 0；连续多次停/解已发生。
- **全文件汇总**：t03-live-trace 中 `cuaAfterLatch` 非零 0 条（全部 trace，合计 30+ 条 —— 取自 check 前）。旧 2 条无 path 记录保留不计新矩阵。
- **局限**：click/type/scroll 的“动作类型”是人工按我们 orchestrated 的后台 cua 窗口归组，不是自动 trace 字段；恢复的队列清理是假 ctx，不是真实服务。仍需真实“队列里有排队消息”的平台实验；未做时不要称完整 T03 验收。
- 本轮总测试：`npm test` 41/41（新增恢复测试）、syntax 58 files 0 failed。
