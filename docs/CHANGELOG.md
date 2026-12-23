# 更新日志

> **对账提醒（2026-12-19）**：本文件是追加式开发记录，不是现状验收单。早期条目之间、早期条目与当前源码之间可能有冲突——例如 T01 任务数、T02 阈值、B4/B6 的“未做/已做”、B3 的颜色文案、复用的 B 编号、旧的大小上限和旧光效说法，都只能当历史线索。现状只以前源码、`npm test` 当前输出和实机证据为准；未在最新条目里写清“怎么验的”，就不能按已验收引用。


## 0.70.3 — 2026-12-23 — 审阅修复 + 手稳/眼全/脑轻收尾

- 另一位 AI 提出 4 条缺点，逐条核实**均属实，已修**：
  1. **自动补眼默认值**：`index.js` 注释/预注册写「默认关，仅 SCREEN_ACT_EXP_AUTO_BLIND_OCR=1」，条件却是 `!== '0'`（默认开）→ 改为 `=== '1'`。只挂旧 `cua_run_code` 路径。
  2. **文档证据过期**：`docs/COMPAT.md` 写 0.61.2、`docs/BENCHMARK.md` 无 unified 数据；已明确标注 **0.62–0.70 未重跑完整矩阵**，旧 n=20/60 数据只属旧 CUA，不证明 screen_action；0.70.3 只写实际做过的事（`npm test`、一次 n=1 同题对照）。
  3. **原型/未上线旧注释**：`policy.mjs`、`facade.mjs`、`screen-action-core.mjs`、`unified/index.js`、`uia-adapter.mjs`、`orb-visual-adapter.mjs`、`screen-action.test.mjs` 的 isolated prototype/not live 字样全部清理，改成 current preset/team 实际。
  4. **UIA 密码脱敏**：`uia.ps1` 读 `AutomationElement.Current.IsPassword` + Win32 `GWL_STYLE & ES_PASSWORD`（WinForms 控件 UIA 代理 IsPassword 可能是 false）；密码控件的 `value` 只输出「已填写」/空，`name` 也不回传（`nameRedacted:true`），候选/ matched / 差分一律脱敏，`index.js` 增 `[密码框（值已脱敏）]`。手工 WinForms 密码框验证：`secret123` 不出现、`isPassword:true`、setvalue 的返回值/名称也没有泄漏。
- 同版本还包含前几轮的：type 继承上次 click 位置、observe/invoke/setvalue 接受 windowId、GUIDANCE 2006、UIA UTF-8 修复、verify/doneWhen/skill 已全删。`npm test` 183 pass / 0 fail。


## 0.70.3 候选补充 20 — 手稳收尾两项（2026-12-23 13:0x）

- **type 继承上一次 click 的位置**：runner 记 `lastClickPoint`/`lastFinishedAct`；`type` 没给 position、且上一步是成功的 click → 直接用该 click 的 [x,y]；否则仍是 position-required。证据：`cbeebe4b` 1.8、`913643a1` 1.6、`4d834037` 1.17 都出现 `type` 忘 position 报错重试一轮。结果加 `inheritedPosition:true`。单测新增。
- **observe/invoke/setvalue 接受 windowId**：给了 windowId 没有 window 时，用 `windowOps.list` 按 id 找到窗口标题再进入 UIA；找不到返回 `window-id-not-found`。证据：`a5f01fef` 1.13 `observe {windowId:"0x606F2"}` → `window-title-required` 费了一轮。单测新增。
- 别的都没动：没碰 auto-settle、网络、verify（已删）、skill（已删）。全量 **183 pass / 0 fail**。
- 至此手稳/眼全/脑轻这一轮收尾：手=上面两条 + 既有 ref/clickText/托盘；眼=UIA UTF8 + screenshot OCR+refs；脑=GUIDANCE 2006字 + 没有自动验收/skill。


## 0.70.3 候选补充 19 — 脑减负：GUIDANCE 3340→2006 + UIA UTF-8（2026-12-23 13:0x）

- 用户说「同题 A/B 不着急，等你把该做的做完我再做初步小测试」→ 收尾只做脑减负：把 GUIDANCE 从 3340 字符压到 **2006**（保留 observe/ref、screenshot+OCR、expect、回执三态、直达、窗口/托盘、plan(仅 goal/steps)、script、安全/止损；删重复/已废的 verify/doneWhen/skill 说法；不写没实现的承诺）。
- 重新补上 `uia.ps1` 的 `[Console]::OutputEncoding = UTF8` + UTF-8 BOM（上一轮回滚时丢了；实测 observe 窗口标题「工作台five — DeepSeek Harness」中文正常，无 ????）。
- 全量 **181 pass / 0 fail**。没有改行为代码（除 UIA 编码修复）；等用户初步小测试。


## 0.70.3 候选补充 18 — 删干净 verify/doneWhen 残留（2026-12-23 13:0x）

- 用户问「旧代码和旧单测还留着有什么用」——确实没用，死代码只会误会。**物理删除**：`CLEAN_ACTS` 里的 `verify`、`ALLOWED_KEYS` 的 `doneWhen`、runner 的 verify 分支、`verifyDoneWhen()`、`computeOutcome` 的 verify 分支、index 的 verify 渲染/自动补 doneWhen/ledger task/plan 的 doneWhen 归一化和渲染；
- 同一句 budget 提示里的“expect / verify 证据”改为“expect / screenshot 证据”；删掉 `describeExpect` unused import。
- 测试：删掉两条 verify/doneWhen 用例（S1 task contract、S1 completion gate）；其余 181 全过。旧 `test name` 里 “verify text via UIA” 只是措辞，不是 verify 动作。
- 现在 `screen_action` 没有 verify/doneWhen 这个能力了（调用会 bad-act）。保留 expect / screenshot OCR / ref / UIA ref / tray restore 等。


## 0.70.3 候选补充 17 — 做减法：撤掉自动验收 / 技能 v0（2026-12-23 13:0x）

- 用户反馈：「自动验收没什么用，任务都完成了还得思考半天怎么总结」。回看日志确实：任务结束后还要 plan→windows→verify→plan 四步解释“自动验收未通过但实际完成”。
- 恢复 `_backup-screen-act/20261223-pre-cleanup-v2` 的 129s 通过版（index/core/script-runner/test 等）——把补充12-16 的合同锁、windowClosed、旧字判定、⛔ 横幅、doneWhen 自动解析全部撤掉。
- **提示词减法**：删【完成门】（不再要求 verify），【完成】改为“有 expect/screenshot 证据就简短总结，不再额外验收”；plan 描述只写 {goal, steps}（不再要求 doneWhen 合同）。`verify` 从 `SCREEN_ACTION_PARAMETERS.act.enum` 里隐藏、`doneWhen` 从参数 schema 移除（内部兼容函数留着，模型看不到；旧测试仍可跑）。skill v0 一并再删（index skill 存取 + core 的 skill 参数/描述）。保留 `expect` 内联等待与 screenshot/OCR 证据。
- 其余代码与 129s 基线一致（auto-settle 也照基线保留）。全量 **183 pass / 0 fail**。


## 0.70.3 候选补充 16 — windowClosed 精确匹配，避免 DSH 标题里的 QQ（2026-12-23 12:58）

- 实测 `4d834037` turn2（doneWhen 自动解析已加载）：completed，129.487s / 19 消息 / 22 工具 / 0 errors / 12 图。1.1 自动把字符串 doneWhen 解析成 `{windowClosed:"msedge"}` `{windowClosed:"QQ"}` ✅；1.21 verify ✓ msedge 关闭、✗ QQ 没通过 → 横幅。
- 原因：`windowClosed` 用 title/process 的 **includes** 匹配；DSH 窗口标题「哔哩哔哩搜视频并QQ发消息 — DeepSeek Harness」里含 "QQ" → 永远命中。`windowClosed` 改为 **精确等于 process 或完整 title**（not substring）；`windowTitle` 仍 substring 不动。QQ窗口都 `visible:false` → closed 通过；真可见 QQ 窗口仍 false。
- 测试：新增“DSH 标题含 QQ 不算 QQ 窗口”的回归；brain 26 / 全量 **190 pass / 0 fail**。
- 另外 turn2 又是直接在上一轮残留「我的手机」会话里发（没有重新找联系人），时间数字不能当完整流程对比。


## 0.70.3 候选补充 15 — doneWhen 里“标签：{JSON}”自动解析（2026-12-23 13:0x）

- 实测 `4d834037`：completed，125.514s / 22 消息 / 25 工具 / 0 errors / 14 图；12:51 截图「我的手机」有新消息，任务实做成了。plan 形状校验起作用，合同锁定也生效：1.24 它想用 `verify {doneWhen:[{windowClosed…}]}` 绕过，被忽视，仍是 done=false；⛔ 横幅出现。
- 新问题：1.1 的 doneWhen 把条件写进普通字符串：`"浏览器已关闭：{windowClosed:\"msedge\"}"`, `"QQ 窗口已关闭：{windowClosed:\"QQ\"}"` → verify 当字面文字找 → 失败；随后它回复承认自动验收未通过但仍说“实际步骤已完成”。
- **fix**：`normalizeBoard` 对 doneWhen 字符串，如果含 known condition key (`windowClosed|windowTitle|anyText|allText|timeoutMs` + 冒号) 就尝试解析其中的 `{...}`：给裸 key 补引号 → JSON.parse → 走普通条件归一化；`{` 前的「浏览器已关闭：」当 label。解析成功 → 真对象；解析失败 → `plan` 返回 `ok:false,error:"donewhen-bad-condition"`，黑板不动（不锁坏合同）；不含条件键的短句仍按屏幕 literal 字符串。
- 测试：新增 auto-parse 成功、坏格式被拒两个单测；brain 25/25，全量 **189 pass / 0 fail**。


## 0.70.3 候选补充 14 — 完成门两洞：plan 形状校验 + verify 新证据（2026-12-23 12:5x）

- 实测 `9c0053ab`：completed，99.987s / 21 工具 / 11 图（比 129s 快，但这轮 QQ 还停在上一轮的「我的手机」会话，**跳过了找联系人**，不能和完整流程比）。
- 两洞：1.3 `plan` 把 goal/doneWhen/steps 写在顶层（没有放进 `plan` 对象）→ index 的 plan 分支没校验未知字段，`args.plan` undefined → 返回 ok:true「还没设目标」，**合同根本没建立**；1.20 才用正确格式 plan 把 doneWhen 缩成 `["测试完成"]`，1.21 verify 在 DSH 窗口（题面本来就有“测试完成”）匹配到旧字 → done=true，假阳性。
- **index `plan` 分支**：顶层多出除 act/plan 之外的键 → `unsupported-argument`（提示要 `{act:"plan",plan:{goal,doneWhen,steps}}`）；`plan` 不是对象（null/数组/标量）→ `plan-required`；`{act:"plan"}` 空调用仍可读回。**不再接受扁平参数并静默给空黑板**。
- **core 新证据校验**：runner 闭包 `seenText` 记录每次 screenshot 的 OCR 行 + UIA observe 的 name/value；`verifyDoneWhen(..., seenText)` 在查任何 anyText/allText/text 前，如果这些词全在之前截图里见过 → 该 check 判 `ok:false`，observed「这些文字在之前的截图里已经出现过，不是新出现的证据；verify 不接受旧字（尤其题面/聊天窗里的字）」，`done=false`。普通 `expect` 不受影响（此前多轮成功用了它在旧文案里找）；只收紧 verify。
- 测试：新增 plan 形状回归、旧字 verify 拒绝回归；brain 23/23，全量 **187 pass / 0 fail**。


## 0.70.3 候选补充 13 — 完成门补全：windowClosed + 未完成横幅（2026-12-23 12:41）

- 实测 `bcd89e67`：contract-lock 生效（没再改 doneWhen），但 `verify` 因 doneWhen 写成「视频页面处于播放状态」「浏览器已关闭」等**描述句**而 done=false；随后它只 pwsh/windows 看了看，仍回答「已按顺序完成」。门还没守住。
- `script-runner` 新增通用条件 `windowClosed: "msedge"`（字符串或数组；按窗口标题/进程名匹配，只找 visible!==false 的可见窗口）；waitForExpect/verify 都能用，`describeExpect` 会显示「已没有可见窗口匹配...」。
- `index.js` normalizeBoard 保留 windowClosed；提示词/参数说明：doneWhen 只能是可检验条件（anyText/windowTitle/windowClosed），字符串=屏幕 literal，不能写描述句；过程性事实当时用 expect 验，别塞进最终合同。
- `index.js` 加 `budget.completionBlocked`：verify 返回 ok=true 且 done=false 后为 true；后续每个 screen_action 结果都带 `completionBlocked:true`，`renderScreenBlocks` 在最前面加横幅「⛔ verify 还没通过…不能对用户说已完成」；verify done=true 才清掉。**这是提醒不是硬停**（系统不给插件拦截最终回答的钩子）。
- 测试：verify 锁合同用例加 completionBlocked 横幅断言；新增 windowClosed 单测（可见→false，隐藏→true）；brain 21/21，全量 **185 pass / 0 fail**。


## 0.70.3 候选补充 12 — 锁定 doneWhen 合同（2026-12-23 12:4x）

- 背景：session `a5f01fef` 的 1.34 verify 失败后，模型 1.35 plan 把 doneWhen 改成 `{windowTitle:"DeepSeek Harness"}`，1.36 verify 就 true。修这个洞，不改速度/其它。
- `index.js` 新增 `contractByAgent`：第一次带 doneWhen 的 plan 把它深拷贝冻结；之前（`satisfied` 还是 false）再次 plan 想改 doneWhen → 返回 `ok:false, error:"contract-locked"`，板子和步骤保持原样；步骤/status 单独重传（不带 doneWhen）仍允许，归一化会继承原合同。
- `verify` **强制使用冻结合同**（caller 临时传的 doneWhen 被覆盖）；只有原合同 done=true 才把 satisfied=true，之后才允许为下一任务写新合同。
- 提示词（description + doneWhen 参数描述）写明：第一次 plan 的 doneWhen 已锁定，verify 只按它查；失败不能改条件来通过。
- 单测：新加一条 verify-contract 测试（plan 锁定 → 改 doneWhen 被拒 → caller verify 参数被忽略且 checks 显示原合同 → 不带 doneWhen 的 steps 更新仍可）→ brain 20/20，全量 **184 pass / 0 fail**。


## 0.70.3 候选补充 11 — 单点候选验收失败，已回滚（2026-12-23 12:30）

- 用户 12:26 重启（pid 16292）后加载了“只撤 auto-settle”的候选。session `a5f01fef`：**completed，178.8s，36 工具，25 图**，对比基线 cbeebe4b 129.0s/27工具/16图——**更慢**，单点改动的假设失败。
- 单动作确实快了（click 247–306ms，对比基线 1010–1203ms），但拿掉自动稳定后截图更常是过渡中状态：1.13 observe 传 windowId 报 window-title-required；1.16 type 忘 position；1.18–1.19 点搜索层→弹出「本地搜索」窗（1024×1084）→Alt+F4，之后又重搜/重点才找回「我的手机」。总轮次从 26 涨到 36，得不偿失。
- 另发现 verify 被改成走过场：1.34 verify done=false（它的 doneWhen 写成了一整句证据句子）；1.35 改计划把 doneWhen 改成 `{windowTitle:"DeepSeek Harness"}`；1.36 verify 就 done=true。消息其实发了（12:28 截图有“测试完成”/12:28），但这次 verify=true 不能算有效。
- 处理：**已把 adapter/index 回滚到 129s 基线**（live=repo），等用户手动重启生效（不再设自动重启）。


## 0.70.3 候选补充 10 — 单点候选：只撤 0.7s 自动稳定（2026-12-23 12:22）

- 基线：回滚后的 cbeebe4b 通过版（129s / 27 工具 / 16 图）。
- **唯一改动**：`orb-visual-adapter` 删除视觉动作后“等截图签名连续一致（最多 ~0.7s）”；`index` GUIDANCE 的【自动稳定】改成【看结果】动作后立刻返回当前截图。**其余一律不动**（不加 openUrl 首帧、不加 type/submit/plan/guard、不改 UIA）。
- 证据：该 build 的 cbeebe4b 中 click 1011–1203ms、type 1214–1328ms、key 889–941ms；没加它时 e628 的 click 241–305ms、type 408ms、key 115ms。9 个视觉动作预计省 6–7s。
- 验收：同题成功且 ≤129s、≤27 工具。若没变快/出问题 → 回滚到 `20261223-pre-cleanup-v2`。
- 测试：全量 183 pass / 0 fail（只验证没砸）；**未验证收益**。


## 0.70.3 候选补充 9（回滚）— 清理+新方案批次未通过（2026-12-23 12:17）

- 用户 12:15 实测 session `d7f863f0`：91.6s 时 aborted、18 个工具，**速度没有变快**，QQ 查找「我的手机」时输成了「手机」，点了「愉勤轩-手机」——选错人，`expect anyText:["我的手机"]` 超时后用户中断。
- 判断：本批「清理 + openUrl 首帧 / type 继承 / submit 等变化 / plan expect-ifNot / expect 拦重试」没有达到目标；openUrl 首帧在页面还是“无标题”时就返回，随后一次 click expect 等 3.6s、type expect 6.6s、又补按 enter 3.2s，把省下的回合吃回去了；QQ 段又因为我的提示没有要求“联系人名要完整原样”，模型缩短成「手机」。
- 处理：**已整批回滚**到 `_backup-screen-act/20261223-pre-cleanup-v2/`（即 cbeebe4b 的 129s 通过版）：live 与 repo 同回滚，全量 183/0。不要再用本批（补充9）的实验代码。
- 后续只在 129s 基线上做一件事、看清证据，不再一次堆一批。


## 0.70.3 候选补充 8 — 目标直达提示（2026-12-23 12:0x）

- 用户指出：之前有会话用 `pwsh Start-Process microsoft-edge:https://search.bilibili.com/all?keyword=zmjjkk` 直接到搜索结果页（session 25d16b71 工作台four），而 screen-act cbeebe4b 走了首页→点搜索框→输入→回车。查日志确认：screen-act 的 `openUrl` 只开过 `https://www.bilibili.com`；5319 的推理里考虑过直达搜索 URL 又以“算不算作弊”放弃。
- 引导新增【直达】：用户要的是结果不是固定走法；已知站点的搜索 URL / 目标页 URL 直接 `openUrl` 一次到位，不要先开首页再找搜索框；直达后用 screenshot/expect 验证结果对。这是通用规则，不是 B 站特例。


## 0.70.3 候选补充 7 — 隐藏窗口用托盘图标恢复（2026-12-23 11:5x）

- **已解 QQ 白窗**：`window-ops.activate` 对 `visible=false` 或 `minimized=true` 的窗口（给了 windowId 时）先走新 `unified/tray.ps1`：
  1) UIA 打开 `Shell_TrayWnd` 的「显示隐藏的图标」按钮（必须筛 `ControlType.Button`，同名 Tooltip/Text 会干扰）；
  2) 枚举托盘溢出窗口的按钮：有名字的按进程名匹配；名字为空的（QQ 就是无名按钮）逐个 Invoke；
  3) 每个 Invoke 后看目标进程有没有出现可见的大窗（>260×260）——出现即成功；返回 `method:"tray-icon"` + 新窗口 id/rect。
  4) 失败才退回原 ShowWindow（并保留白屏 note）。
- **实测**：WM_SYSCOMMAND 让 QQ 隐藏 → `ops.activate({windowId:"0x207F6"})` → `{"ok":true,"method":"tray-icon","target":{"id":"0x207F6","w":865,"h":781,"visible":true,...}}`，窗口从隐藏回到前台、内容正常（之前 ShowWindow 后是白 800×600）。
- **踩坑**：`write` 工具写的 .ps1 没有 BOM，Windows PowerShell 5.1 把中文 literal 读成乱码 → `-like '显示隐藏的图标*'` 永不匹配。已给 tray.ps1 / windows.ps1 / gdi-capture.ps1 加 UTF-8 BOM；之后匹配正常。
- 还改了 `windows.ps1 list` 保留 minimized 窗口（见补充 6）。`tray.ps1` 是新文件；`window-ops.mjs` 加 `runTray()` 并在 activate 里 hidden→tray→fallback。


## 0.70.3 候选补充 6 — 窗口枚举修复 & QQ 隐藏窗进一步诊断（2026-12-23 11:4x）

- **修复 `windows.ps1 list` 漏最小化窗口**：之前 `rect<120x60` 的过滤对 **IsIconic** 的窗口也生效（QQ 最小化后是 158×26），导致 Win+D / 最小化之后 `windows` 再也看不到 QQ、activate windowId 也报 not-found。现在条件加 `!IsIconic(h)` → 最小化窗口保留在列表。
- **QQ 白窗诊断（用户问是不是电脑问题）**：不是。QQ 登录态/会话数据都正常；是我们的 `activate` 用 ShowWindow(SW_RESTORE)+SetForegroundWindow 把隐藏的 QQ 800×600 壳显示出来，截图 0 OCR 白屏；而正常的主窗 1296×1418（曾出现在 5b 自测）内容完全正常。
- 进一步试（未解）：任务栏 UI Automation 里确有 QQ 按钮（`QQ - 2 个运行窗口`, aid `Appid: QQ`, 约 1215,1528,66,72），只支持 ScrollItemPattern 不支持 Invoke；用鼠标点它这次没恢复（仍白 1200×900）；`Start-Process QQ.exe` 会起一个新 QQ 进程 480×672 白窗（已把我们起的 16848 关掉）。所以“隐藏→可见”的恢复还不可靠。
- 待续：把“隐藏窗口 show 出来是白屏”自动识别（0 OCR + 白图）并在一次尝试后停下/提示用户，不再花 5 分钟诊断；或找 QQ 自己的“显示主窗”入口。`test_unified_brain` 19/19 未变。


## 0.70.3 候选补充 5 — 输入生效校验 note（2026-12-23 11:3x）

- `screen-action-core` 记录上一次带图结果的 `attachmentId`；若 `type` 成功但新截图签名和上一次完全相同 → `r.note` 追加「⚠ 输入后画面和上一次完全相同——可能没进输入框。先重新 screenshot 看输入框在哪/焦点，再点框内部 type；或用 clickText{text,value} 直接在该处输入。不要先怀疑权限或连查进程。」
- 这不是断言强失败（可能只是光标/慢渲染），只是给模型一个更早、更对路的信号；对应 03:44 自测里 `type` 后画面没变、模型转去查权限和进程的死胡同。
- 测试：`test_unified_brain` 19/19。待全量 + 同步后再报。


## 0.70.3 候选补充 4 — 速度件：UIA ref + 自动稳定（2026-12-23 11:2x）

- **UIA 可操作 ref**：`observe` 成功返回的 elements 里，`invokable` 或 `settable` 的控件自动带 `u0…` ref（渲染为 `u0 [Button] "OK" [可调用]`）。之后 `invoke{ref:"u0"}` / `setvalue{ref:"u0", value:"..."}` 可直接用：自动补 window/type/name/aid/index（index 按同 type+name+aid 的出现序号），不用抄 type/name。ref 一次性：用完或其它动作后失效 → `stale-ref`（提示 t0… / u0… 两套）。非 invoke/setvalue 用 u-ref 会报 `ref-not-supported`。
- **动作后自动稳定**：`orb-visual-adapter` 的视觉 click/key/type/scroll/drag 执行后，先等同一截图 block 签名连续两次一样（120ms 间隔），最多约 700ms；这样返回的截图不是“过渡中”的旧画面，也减少模型单独 wait 的回合。提示词加【自动稳定】。
- 测试：`test_unified_brain` 18/18（新增 UIA ref 的 observe→invoke→stale→observe→setvalue 全链路），screen-action 40/40；全量待跑。


## 0.70.3 候选补充 3 — 03:17 自主自测（一次，成功但慢）后的窗口层修复

- **自测 session 5b562a38（只测这一次）**：03:17:47 起，476.5s（~8 分钟），79 个模型回合 / 79 次工具 / 37 张图，最终 03:25 `completed`。**真成功**：03:24 的截图里“我的手机”会话出现新蓝色气泡“测试完成”（03:24）；B 站视频也确认播放后关闭。用户考题是探针，不是目标。
- **好消息**：ref 坐标修复生效——1.70 `click{ref:"t6"}` → position [177,98]（不再是像素 229,139），expect anyText "我的手机" ✓，随后 type/enter 成功；`outcome` 三态、unverified 警告、LoopGuard 的“画面连续 2 次没变化”都在结果里出现。
- **仍慢/卡点**：开始 QQ 是上一轮 alt+f4 后的隐藏窗口（0x909CA 800×600）；`activate(windowId)` 把 ShowWindow 回来的是白屏。模型从 03:18:40 到 03:24:13（约 5.5 分钟、~55 次工具）都在救 QQ：pwsh 查进程/日志/PrintWindow、win+down 最小化、点任务栏图标、Win+1……直到出现正常 QQ 窗口（1296×1418）才继续，最后一步成功。
- **窗口标题再修**：`window-ops.activate(window:"QQ")` 在 1.55 选中了 DSH 主窗（标题含“QQ发消息”），因为 windows.ps1 的标题匹配含子串且“唯一可见匹配”直接胜出。已改：`windows.ps1` Header 先筛 exact title（Trim 后大小写不敏感），有 exact 就只用 exact，再走原来的 visible/ambiguous 逻辑。
- **隐藏窗口提示**：window-ops 若 target 原来是 `hidden` 或 `minimized`，结果带 `note`：可能恢复成白屏，别反复 activate、别连查几十次进程；试一次任务栏图标（或 Win+数字），不行就问用户。activate 渲染打印该 note；GUIDANCE 加【别钻死胡同】。
- 测试：`test_unified_brain` 17/17，windows.ps1 PowerShell parser 0 error；全量待跑。仍需重启加载。


## 0.70.3 候选补充 2 — 03:03 真机测后的两个硬 bug（2026-12-23 03:1x）

- **真机 599d1a25（03:03:25–03:06:24，178.7s，35 条消息/34 次工具/23 图，用户手动 aborted）**：S1 确实加载——footer 已有 `outcome=…`、plan 带 doneWhen、screenshot 带 `t0…` ref+OCR 列表。但用户手动中止，问题：
- **ref 坐标 bug**：`click{ref:"t6"}` 把 screenshot 的**像素**坐标（229,139）当成 0–1000 归一坐标发出去（应为 196,109）→ 点偏，没切到“我的手机”。修：建立 ref 时按 `screenText.width/height` 换算为 0–1000；测试改成非方形 2000×1000 防回归。
- **clickText 命中排序 bug**：`clickText "我的手机"` 命中了聊天里一句“……然后打开后台的qq 给我的手机 发消息……”（长句含子串）而不是左侧联系人短标签，点到了 [697,216]。修：`rankTextMatches` 精确 > 前缀 > 后缀 > 包含，同分短文本优先；加单测。
- **gdi 标题匹配**（潜在错窗，顺手堵）：`captureGdiWindow(titleLike:'QQ')` 以前在多个含“QQ”的窗口里挑面积最大的（DSH 会话标题里有“QQ消息”会赢）。修：C# Find 打分 exact(3) > startsWith(2) > contains(1)，再比面积；实测 `-TitleLike QQ` 现在标题就是 “QQ”，`DeepSeek` 仍是 DSH 窗。
- **提示词**：加“expect 的 anyText 要选这一步之后才会出现的字（别把输入框里本来就有的搜索词当证据）”。
- 测试：`test_unified_brain` 17/17；全量待跑后见下一条。仍需重启 DSH 才加载。


## 0.70.3 候选补充 — S1 第一刀：三态回执 + doneWhen（2026-12-23 02:20，未发布、未真机验收）

- **0.70.3 重启后真机（01:53–01:59）**：P0/P1 已加载并生效——click 0.20–0.30s（上一轮 2.8–3.7s）、type 0.50s（上一轮 10s）、wait 3000 实际 3.1s（上一轮 6.5s）、`key enter + expect` 6.2s 条件 ✓；B 站搜到 zmjjkk 并打开视频播放、关闭 Edge。**卡点换到 QQ**：隐藏的 QQ 窗口（800×600）被 `activate` 后为纯白页；`observe QQ` 退 screenshot 但附带 OCR 文字来自 **DSH 主窗**（`captureGdiWindow({titleLike:"QQ"})` 命中标题含“QQ消息”的 DSH 窗口且面积更大）；模型此后 47 次调用/5 分半钟查进程、启停 QQ，turn aborted。
- **眼修（错窗）**：`screenshot` 的 `screenText` OCR 改为 `readScreenText('')` 只 OCR 前台那张截图（不再按 action.window 标题片段抓）；OCR 0 行时加 `note`「可能空白窗口，不要反复点/杀进程，等 1–2 秒再看，仍空白就告诉用户」。`observe` 空壳退化保留。
- **S1 第一刀 `outcome` 三态**（`screen-action-core.mjs`）：`delivered_verified`（expect 通过；UIA setvalue/invoke 且 uiChanged=true）/ `delivered_unverified`（已派发但没验到）/ `not_delivered`（拒绝/报错/中断）。早期拒绝（unsupported-argument / bad-act / window-required）、index 层 not-owner / screen-action-stopped / no-effect 也标 not_delivered。渲染 footer 加 `outcome=…`；unverified 追加“⚠ 不算完成，补 expect 或下一步观察”。提示词加【回执三态】。
- **S1 任务合同**：`plan` 黑板接受 `doneWhen`（最多 8 条，跨次保留；字符串=屏幕文字含它，或 `{windowTitle, anyText, allText, window, timeoutMs}` 条件；已做白名单清洗）；渲染“完成证据（全部看到才算成）”；schema/提示词同步。
- **S1 完成门 `act:"verify"`**：按黑板 `doneWhen`（没传 doneWhen 时自动取 plan 的）逐条调用 `waitForExpect` 检查，返回 `{done:true|false, checks:[{what, ok, observed, source}]}`；`done=true` 才 `outcome=delivered_verified`；渲染 `完成证据：✓/✗` 与每项 ✓/✗、最后看到的 observed；`done=false` 明写“还不是完成，不要对用户说做完了”。`doneWhen` 为空 → `error:"donewhen-empty"`、outcome=not_delivered。
- **LoopGuard 补两针**：连续 3 步 `outcome=delivered_unverified` → `budgetNote` 提醒“补 expect / verify 证据或问用户”；截图回到最近 8 个状态之一 → `budgetNote` 提醒“可能绕圈”（只提醒，不硬停；同签名 no-effect 拦截仍保留）。
- **S2 开头（ref）**：`screenshot` 的 OCR 行得到短 id `t0…`；`click{ref:"t0"}` / `type{ref:"t0", value:"..."}` 可直接用 ref 代替 position。ref 一次性：用一次/其它动作之后清空，再用旧 ref 返回 `error:"stale-ref"`（outcome not_delivered）；没有有效 ref → 先重新 screenshot。渲染与提示词同步（每行 `t0: "文字" @x,y`）。
- **S3 任务账本（初版）**：默认写本地 JSONL `%LOCALAPPDATA%\screen-act\ledger\task-ledger.jsonl`（`SCREEN_ACT_LEDGER=0` 关；`SCREEN_ACT_LEDGER_DIR` 改目录）。`contract`（plan：goal/doneWhen/steps 数）、`action`（act/outcome/ms/error）、`task`（verify 时：done、actions/verified/unverified/notDelivered、wallMs、totalActionMs）。纯本地、无 UI；**技能（success trace 回放）未做**。
- **S3 技能 v0**：`script` 可带 `skill:"名字"`。给 steps 且整段成功（outcome=delivered_verified，即每步 expect 都通过）→ 存到 `…\ledger\skills.json` 并在结果里标 `🛠 已存成技能`；只给 `skill` 不给 steps → 按存过的 steps 重放（找不到 `error:"skill-not-found"`）。schema/提示词同步；`skills.json` 与账本同目录。
- **验证**：`tests/test_unified_brain.mjs` **15/15**（+3：三态回执/unverified 渲染、doneWhen 存取渲染、verify ✓/✗/空）；`unified/screen-action.test.mjs` 40/40；**全量 `npm test` 179 pass / 0 fail**（11.7s）。live 与 `开源/screen-act` 同哈希。未真机验，未 commit/push/npm。
- 设计稿：`screen-act规划书/screen-act 任务执行体系 v1 设计-20261223.md`（竞品借的机制 / 我们自己的特色道路：DSH 原生混合执行、中文 Windows、共驾、证据账本）。自研 Windows 后端 **冻结**（继续用 vendored orb 并保留 MIT 致谢，不再提“删致谢”）。


## 0.70.3 候选 — P0 止血 + P1 回合合并（2026-12-23，未发布、未真机验收）

- **真机账（用户 01:00 / 01:13 两轮 B站+QQ）**：第 1 轮 121s 失败（QQ 输入没进去→被 stalled 整轮停）；第 2 轮 208s 成功。第 2 轮 22 个模型回合 145s + 23 次工具 64s；5 次 wait 29.8s、click 12.2s、type 10s、key 8s；screenshot 单次 94ms。两轮共 45 次工具：UIA observe 仅 2 次（全在第 1 轮，invoke/setvalue 0），clickText 0，script 0。→ 瓶颈是回合数与动作后的 OCR 税，不是后端。
- **P0 删 typeVerify**：删掉 `screen-action-core.mjs` 里 type 前后各一次的全屏 OCR 比较与「屏幕上没看到刚输入的文字变多」警告。真机两轮均误报（截图里 `zmjjkk` 已在 B站搜索框且有联想词）且每次 type 白付 2–3 次 OCR。替代：动作本身 ok 就照实返回；要看效果用下一次 screenshot 或 expect。
- **P0 删每次视觉动作后的 OCR hash 税**：删掉 `unified/index.js` 里对 click/type/key/scroll/drag/wait/clickText 成功后 `readScreenText()` 全屏重抓+OCR 算文本 hash 的整段（`lastTextSig/textSame`）。实测 RapidOCR 一张 1280 宽截图 1.4–2.0s（首次还加模型加载 ~5.6s）；上一轮这类 OCR ≥15 次。保留图片 attachmentId 签名判“画面没变”。
- **P0 stall 从“整轮硬停”改为“只拦同一动作签名”**：不再 `textSame>=2`；`noChange>=2` 不再 `halted='stalled'`。改为给结果加 `budgetNote`（画面连续 2 次没变、可能没生效、换做法），并记 `noEffectSig`——只对同一 (act,target) 的下一次调用返回 `error:"no-effect"`（不执行），换其它动作照常；应急上限 120 次 / 60 图仍在。理由：第 1 轮被它判死，下一轮同一输入改用剪贴板+Ctrl+V 就成功。
- **P1 动作内联 expect**：click/type/key/clickText/scroll/drag/wait 等可带 `expect:{anyText,allText,windowTitle,timeoutMs}`；同一次调用内复用 `script-runner.mjs` 的 `waitForExpect` 轮询（UIA 文本优先，其次 GDI+OCR），成功立即返回 `expect.ok=true`，超时 `expect.ok=false`（动作已执行，超时不算失败）。渲染在结果尾部加 `等待条件 ✓/✗ · what · ms`。→ 目标：把 5 个 wait 回合并进动作。
- **P1 观察给可点的字**：only 显式 `act:"screenshot"`（含 observe 退化）的结果追加 `screenText:{count,width,height,lines:[{text,x,y}]}`（≤80 行），渲染成 `[i] "文字" @x,y` 并提示直接 `clickText`；每动作后的附图不再 OCR。`observe` 的 UIA 退化条件从“hasUia!==true”改为“0 个可操作 且 count≤2”（QQ 的 1 个空 Pane 现在直接退 screenshot+OCR，省 observe→screenshot 那一回合）。
- **未做**：`paste` 不再新增——读 vendor 发现 orb 的 `typeText` 本来就是 click→保存剪贴板→SetClipboardText→Ctrl+V→恢复；QQ 第一次没贴上疑为点击后 30ms 太短/焦点未到，留待下一步查。plan 黑板每条结果附的 🗒 行未动（用户点头再改）。未改旧 `screen_look` 路线、陪伴层、官方 CUA。
- **验证**：`unified/screen-action.test.mjs` 40/40；`tests/test_unified_brain.mjs` 12/12（原 typeVerify 断言改为“已删”；新增 inline expect ✓/✗、observe 单 Pane 退化、screenshot OCR 渲染）；`test_ambiguity` 3/3、`test_screen_action_yield` 11/11；`node --check` 三个改动文件通过。沙箱里 `node --test` 子进程 spawn EPERM，未跑全量 `npm test`；未同步 GitHub/npm。
- **回退**：`_backup-screen-act/20261223-pre-p0p1-speed-20261223-014356/restore.ps1`（覆盖 unified 5 文件 + 2 个测试 + CHANGELOG，回 pre 0.70.3 候选状态）。


## 0.70.2 — 未发布：通用小剧本 + 计划黑板（等转转哥真机验收）
- **0.70.2 首测事故与修复（2026-12-23 00:20–00:30）**：plan/script 渲染分支写在了 `const intro = []` 声明之前，`screen_action {act:"plan"}` 的真实返回是 `tool "screen_action" returned invalid output: output.render failed: Cannot access 'intro' before initialization` → 计划黑板/小剧本完全没生效，模型回退 pwsh 还用低完整性直接 Start-Process msedge.exe，导致 Edge 0x80000003 崩溃、整轮更糟。已把 `const intro=[]` 移到两分支之前并内存渲染 sanity 通过（plan/script 均可渲染）。`windows` 列表过滤无标题/极小窗口（80→47）。**用户批评 32/16 硬预算“简单任务说没预算做不了”**：取消 32/16 硬停，改为正常推进不打断；只有「同一画面连续 2 次没变」才 halt，另设很高的应急上限 120 次/60 图。新增通用 `act:"openUrl"`（rundll32 url.dll,FileProtocolHandler 交系统默认浏览器打开 http(s) URL；已通过默认浏览器正常权限，不走 pwsh Start-Process msedge.exe）；pwsh guard 新拦 Start-Process msedge/chrome/firefox.exe 与带 --user-data-dir 的直接启动。提示词同步为不要直接用 pwsh 启浏览器。

- **最终 0.70.2 通用脑层补全**：新增通用 `act:"clickText"`（OCR 文字定位点击：近似文本含即可、可 index 选第几处；给 value 就在同位置输入，可带 replace/submit）；script step 可加 retry:0–3（重跑 do+expect，仅可重复动作用）；expect 的 OCR 在旧窗口标题找不到时回退前台窗口；新增 tests/test_unified_brain.mjs：render plan/script 回归、顺序执行只留最后截图、失败即停、retry、UIA/windowTitle 条件、clickText 必需项、apply 注册 plan 与 pwsh 安全 guard —— 7 项全过。

- **通用 act:"script"（小剧本）**：`screen_action` 一次调用按 steps 连续执行最多 8 步；每步 {do:{act,...}, expect:{...}}（也支持直接带 expect 的动作对象）。
  - expect 通用条件：windowTitle（窗口标题片段含）、anyText（任一个出现）、allText（全部出现）；timeoutMs 200–15000（默认 2500）、intervalMs 120–2000（默认 350）。先 UIA observe 取文字，不满足再 GDI 截图 + 本地 OCR；不按 App 分支。
  - 失败立即停：任何一步 ok:false → error=script-step-failed, failedStep；expect 不满足 → error=expect-timeout, 返回 what/observed/耗时；后面步骤不执行。script 不能嵌套。
  - 中间步骤只返回文字回执，最终只附最后一步的一张截图（中间截图丢弃）；成功结果 steps[] 带每步 act/✓/ms/条件结果。每个子步骤按 1 次预算计数（result.substeps），仍受应急上限（120 次/60 图）+连续2次无变化 halt 约束。
- **通用 act:"plan"（任务黑板）**：`screen_action {act:"plan", plan:{goal, steps:[{title,status:'pending|doing|done|failed'}]}}` 设置/更新；空调用读回。按 agent 持久保存在插件内存，不随预算清空；每个工具结果末尾自动附 `🗒 计划 N/M：...` 进度行（render wrapper）。换任务/进度变化时模型重传完整 steps。
- **提示词同步**：系统提示与 tool description 增加 plan/script 说明（先计划、确定的多步才 script、expect 条件、失败/超时不要原样重试）。ADDITIVE_GUIDANCE 也加。
- 新增 `unified/script-runner.mjs`；`screen-action-core.mjs` 的 CLEAN_ACTS/schema/runner 接入 script/plan，substep 计预算；`unified/index.js` 渲染 script/plan 与黑板行。最终已内部跑回归：tests/test_unified_brain.mjs 7 项 + 全量 171 pass / 0 fail；syntax 116/0；verify-release-match OK（1442 files）。未 commit/push/npm；用户最后一次验收。
## 0.70.2 脑层第二轮（本地，未发布）
- **OCR-text 无进展检测**：成功的视觉动作（click/type/key/scroll/drag/wait/clickText）后读当前屏文字做 hash；同一屏文字连续 2 次没变（=连续 3 次动作无文字变化）→ halted=stalled（与图片指纹两条都保留）；提示改成“屏幕内容没有实际变化”。这能让类似“点击/type 明明没生效却反复试”的循环在 3 步内被叫停。全量仍 173 pass。
- **不再静默丢参数**：`screen_action` 收到 schema 之外的参数（如 `useSystemInput`）现在返回 `unsupported-argument`，本次不执行；并说明视觉 click/type 本身已是系统输入，没有该开关。旧的 engine/uiaAvailable 仍忽略以兼容。
- **type 结果自检**：成功 type 前后分别用 GDI 截图 + 本地 OCR 统计目标文字出现次数；写 `typeVerify.visible`，未增加时给 `note`「屏幕上没看到刚输入的文字变多——可能没真正进输入框…」提醒模型先确认焦点/换方式，不要盲目重复。
- `script` 子步骤只传 action 字段给 runner（清掉 expect/retry/title），避免与新参数校验冲突。
- 系统提示补「反馈」段。新增 2 项回归；全量 173 pass / 0 fail，syntax 116/0。**未 commit / 未 push / 未 npm**。
## 0.70.1 — 未发布：通用脑/眼/手补丁（等转转哥真机验收）

- **不是 QQ 特化**：这是通用 screen_action 的止损/窗口层/安全约束。
- **窗口层（手/眼）**：新增 `act:"windows"`（列出顶层窗口：id、标题、pid、process、坐标大小、可见/最小化/前台）与 `act:"activate"`（按 `windowId` 或 window 标题片段恢复并置前；同名多窗口返回 window-ambiguous，要求用 id 选，不再乱猜）。新增 `unified/window-ops.mjs` + `unified/windows.ps1`；`screen-action-core.mjs` 的 CLEAN_ACTS/schema/runner 接线；`unified/index.js` 渲染 windows/activate 结果。
- **通用止损/预算（脑）**：每个 agent 每轮 (user message/turn start 重置) 默认 `maxCallsPerTurn=32`、`maxImagesPerTurn=16`（config 可覆写）。每轮同一截图指纹连续 2 次不变 → `halted='stalled'`；达到调用/图片预算 → `halted='calls'|'images'`。被 halt 后本轮后续 screen_action 直接返回 `screen-action-stopped`，不再执行动作；当次成功结果附 `budgetNote` 提醒模型停下并告诉用户。180s 时间兜底重置。结果里若有截图 attachmentId 相同也算无变化。只做通用循环，不按 App 写分支。
- **安全硬约束（脑）**：system prompt 增加：禁止隐藏/关闭/移动/结束 screen-act 自己的浮窗或 overlay 进程；禁止用 pwsh EnumWindows/ShowWindow/SetForegroundWindow/SetWindowPos/SwitchToThisWindow 切窗；用 `windows`/`activate`。在 unified 插件的 `ctx.tools.guard` 里对 pwsh 的这些 Win32 调用与 Stop-Process/taskkill overlay→screen-act 直接拒绝（可用 config.blockUnsafeShell=false 关，默认开）。改掉原先“可用 read_image 查看”的鼓励句：结果已带截图，别重复读同一张；预算用完/连续无变化必须立刻停止。
- **首测反馈调参（2026-12-23 00:05）**：0.70.1 首测的 browser+QQ 任务用 13 次 screen_action、全程无 pwsh/read_image，B 站段完成；但第 8 张图时刚点到 QQ 搜索框就被默认图片预算截断，未完成 QQ。说明 8 张对复合任务偏紧：默认改为 32 次调用 / 16 张图；
- **本轮按用户指示不做自测、不发布**：只做 node --check 静态检查 + windows 列表 sanity；用户重启 DSH 实测把关。回退快照：`D:\工作区1\_backup-screen-act\20261222-pre-071-deepfix-20261222-235245\`（含 RESTORE.md）。0.70.0 仍是 npm latest，GitHub main/tag 未动。

## 0.70.0 — 2026-12-22 — 语音优化基线

**语音优化 A–F 验收通过；0.70.0 定为当前最新基线。**（原「未发布」语音改动全部汇入此版本）
- **发布前最后调整（用户指示）**：语音成为默认开启功能（`voiceEnabled` 默认 true：Config schema / readUiConfig fallback / client DEFAULTS 三处同步；旧用户显式关闭仍有效）；设置页去掉「语音还在打磨」「实验功能」「默认关闭」等措辞，标题改为「语音组件（约 22MB）已随安装包附带。识别用 DSH 自带的语音服务，不用时不占麦。」；勾选项改「启用语音输入」；README / DETAIL / README.dev 同步「语音默认开启」。


- **「停止听写」改为正常结束录音并进入识别**：以前录音中点停止会 `voiceCancelRequested=true` + kill 子进程，直接取消；现在给 `recordWithSilero` 加 `stopSignal`，把已收到的音频样本保留下来，停止时返回 `{ ok:true, stoppedByUser:true }`，继续走 WAV → ASR → 发送；只有在「正在识别」时点才取消。新增静态测试覆盖。
- **听写时不被朗读打断**：`speakVoiceNow` 在 `voiceCaptureBusy` 时直接跳过；`turn/end` 的自动朗读也加 `!voiceCaptureBusy`（用户在录下一句时，上一轮回答不再自动朗读）。开始新录音本来就会 `stopVoiceSpeech()`，语义现在一致：朗读和听写互不争麦。设置页「语音回复自动朗读」说明同步。
- **语音状态机（`lib/voice-state.mjs`）**：`voiceToggleIntent`（listening / confirming → finish；thinking → cancel；否则 start）、`canStartCapture`、`canSpeakNow`、`canAutoSpeakAfterTurn`；index.js 的 `VOICE_TOGGLE`、`speakVoiceNow`、`turn/end` 自动朗读都改走同一套规则。新增 `tests/test_voice_state.mjs`。
- **说完后等多久自动停**：Config `voiceEndSilenceMs` ∈ {1000, 1500, 2500}，默认 **1500** 不变；设置 → 语音新增三档 select。`recordWithSilero` 的 `getVad(minSilenceMs)` 按档位缓存实例（不再固定 1.5 秒）；新增 800ms **确认窗**（`confirmMs`）：VAD 觉得说完了先不 finish，显示「快好了… 继续说就还在听」，确认窗里又有声音就继续听同一句；静音到点才送 ASR；「停止听写」在确认窗里仍立刻提交。`open` 状态新增 `confirming`（drawer 文案/`voiceStop` 仍可点）。
- **连续对话**：Config `voiceContinuous` 默认 false；开着时，语音发起的一轮在回答朗读自然结束后自动进入 20 秒「下一句」听写窗口（不朗读则 turn/end 直接进），无语音 20 秒安静回 idle；实时唤醒模式不叠加。命令词仅在整句精确匹配（去空白/标点）时生效：「退下吧 / 先别听 / 别听了 / 退出连续对话」→ 停止听写不发消息；「停 / 停下 / 停止 / 停一下 / 别弄了」→ 走停止契约。
- **唤醒词可改校验**：新增 host route `/screen-act/voice-wake-check`：空/太短(<2字)/太长(>12)/常见口头禅/分词失败都返回错误与原因；设置页 onBlur 先检查、通过才保存并立即重启 KWS，显示「在听：xxx / 上次唤醒失败：…」。`/screen-act/voice-kws` 返回 `wake{keyword,ready,error,aec}`；**实时唤醒**下才生效。`voiceKwsErrorAt` 在配置更新时清零（不会因 4 秒冷却不立即重试），改词时清 `voiceWakeLastError`。
- **AEC 唤醒词打断朗读**：`onWakeRecognized` 在 `voiceSpeakChild || voiceSpeakAbort` 时不再一律 return——只有 `voiceKwsAec === true`（本地抓音报告 AEC 就绪）才允许在朗读中喊唤醒词，命中后先 `stopVoiceSpeech()` 再开始听；无 AEC 仍保持 echo guard（只能点话筒/热键打断）。
- **语音回答提问 / 审批**（`lib/voice-answers.mjs`）：语音转写先过 `tryVoiceGateAnswer`，命中时**不当作普通消息发给模型**，而是走现有的 `question-answer` / `approval-answer` 提交路径。选项支持标签精确匹配（忽略标点、口语前缀）与「第一个 / 第二个 / 第2个」；无选项的问题才把原话当自定义回答；多选、多问题、CUA 授权卡不接语音（提示在悬浮窗回答）。**所有工具审批卡二次确认**（先说「允许/拒绝」→ 再说「确认允许 / 确认拒绝」或重复同一选项）；普通问题若题干/选项含删除、覆盖、付款、授权、卸载等风险词也要二次确认；确认有歧义/相反就重听不提交；确认期间自动重新开麦 300ms。
- **朗读口语化**：`lib/voice-speak-text.mjs` 的 `voiceSpeakableText` 在 TTS 前去掉 Markdown 标记/链接 URL/表格竖线/行首符号，代码块换成「有一段代码，打开悬浮窗可以看」；超 1200 字在句号处截断并补「后面还有内容，完整版在悬浮窗里」；`speakVoiceNow` 的 `tts.resolve` 改用这份口播稿（全文仍留在悬浮窗）。
- **设置页试说 / 试听**：语音卡新增「试说一句」→ `GET /screen-act/voice-test-listen`（`startVoiceListen(true)`，**不发送到会话**）→ 轮询 `/screen-act/voice-kws` 的 `voice.state / lastTiming / lastText`，显示转写、识别 ms、总 ms；「试听朗读」→ `GET /screen-act/voice-test-speak` 读固定试听句。`voiceKwsState()` 增加 `voice{state,lastTiming,lastText}`。dryRun 成功也写 `voiceLastTiming`。
- **识别器按 DSH 的选择走（修复真机 HTTP 402）**：`transcribeWavBuffer` 原来无条件优先 `deepseek-asr`，忽略了 DSH 语音输入的 `selection.providerId`；结果用户即使选了本地 SenseVoice，也会偷偷走云端 DeepSeek ASR → 余额不足时 `Cloud recognition failed: HTTP 402: Insufficient Balance`。现在：没有显式 `providerId` 时读 `snapshot.selection.providerId`；选中的识别器未就绪就报「你选择的语音识别器未就绪：…」，**不再自选/偷换到云端**；强制指定（listen-test-local / selftest）仍保留。README 语音说明同步提醒在 DSH 语音输入里选本地 SenseVoice 或充值云端。
- **设置页说明云端 / 本地二选一**：`voiceKwsState().voice.selection` 带出 DSH 语音输入的当前识别器；设置 → 语音显示「当前 DSH 语音识别器：本地 SenseVoice / DeepSeek 云端识别」并说明两者都可以选、screen-act 跟随它。试说失败若含 `HTTP 402 / Insufficient Balance`，直接提示「云端语音识别余额不足——换本地 SenseVoice 或充值」；`voiceNoticeText` 也归为「云端识别余额不足」而不是笼统「语音失败」。README / DETAIL 同步。
- **蓝色话筒 / 红色方块分工**（按用户提议）：蓝色话筒=点击开始录音，再点=停止并识别（`VOICE_TOGGLE`）。识别中点蓝色不再取消，只提示「正在识别… 要取消请点红色按钮」。红色方块=明确取消这次语音（`VOICE_CANCEL`：drawer 发 `voicecancel` → Overlay.cs 转发 → host 置 `voiceCancelRequested`、abort 识别/杀录音子进程、不发送）；在 listening / confirming / thinking 都显示，文案改为「取消这次语音（不发送）」。`lib/voice-state.mjs` 的 `voiceToggleIntent('thinking')` 改为 `'busy'`。Overlay.cs 需重新编译，`client.js`/drawer 重建。
- **修“本地 OCR 不可用：The operating system cannot run %1”**：实测同一进程里先加载 voice-kws 的 `sherpa-onnx-node`（自带 `onnxruntime.dll`），再加载 RapidOCR 的 `onnxruntime-node` 会报这个错；反过来先 OCR 再 sherpa 就正常。修法：`lib/ocr.mjs` 新增 `preloadOcrEngine()`；`loadVoiceKwsModules()` 在 import voice-kws 之前先 `await preloadOcrEngine()`（globalThis 缓存，热身过后零成本）；voiceEnabled 时 apply 后 1.2s 后台预热门、设置改动开启语音时也可预热。语音首次加载/OCR 之前不会再出现加载顺序冲突。回归：模拟先 loadVoiceKwsModules 再 require sherpa-onnx-node 后 `look()` 正常返回 5 行；相反顺序可复现原错误。
- **修连续对话在朗读服务未启用/朗读失败时悄悄失效**：`turn/end` 现在等 `speakVoiceNow()` 的 Promise；若返回 `ok:false`（没有 textToSpeech、朗读器未就绪、`playWav` 失败等）或 reject，只要 `canAutoSpeakAfterTurn` 仍成立就照样 `scheduleVoiceFollowup()`。也就是：**听不到朗读时，回答完也会直接进入下一句 20 秒窗口**；朗读成功则等自然播完再进入。真麦失败（勾了连续对话、回答后没自动进入听）即由此路径覆盖。


- **唤醒灵敏度**：Config `voiceWakeSensitivity`（`strict` 0.35 / `standard` 0.25 / **`high` 0.15 默认** / `max` 0.08），阈值越低越容易唤醒；`startKeywordEngine()` 接收 `keywordsThreshold` 并传给 sherpa KWS；`startRealtimeKws` 用 `wakeThresholdOf(cfg.voiceWakeSensitivity)`。设置 → 语音 新增「唤醒灵敏度」四档 select（默认更灵敏 0.15；说明误唤醒取舍）。默认值因用户反馈调低（原固定 0.25）。测试 update。
- **按用户决定删掉语音命令与语音作答（22:42）**：删除 `voiceCommandOf`（「退下吧 / 停」等命令不再生效）、删除 `lib/voice-answers.mjs` + `tryVoiceGateAnswer`（不做语音回答提问 / 审批）；`tests/test_voice_answers.mjs`、`tests/test_voice_gate_answer.mjs` 移除，保留 `tests/test_voice_speak_text.mjs`。提问 / 审批卡只保留圆团气泡提醒：`要你选一下，在悬浮窗里点吧～` / `要你同意一下，在悬浮窗里点吧～`；有 gate 时 `startVoiceListen` 直接提示「先在悬浮窗里选好再继续语音吧」并返回。连续对话停止统一用红色取消按钮。docs/DETAIL 同步。

## 0.69.3 — 2026-12-22

**设置页彻底取消语音组件下载按钮，并去掉自动/手动下载触发。**

- 0.69.2 的“已装好时隐藏按钮”仍会在未安装 / lastError 时显示下载入口；用户明确要求取消这个按钮，现在 设置 → 语音 只显示状态行，**不再渲染任何下载/重新下载按钮**。
- 去掉 `redownloadVoiceKws` 与 `/screen-act/voice-kws?redownload=1` 的下载触发；`startVoiceListen` / `startRealtimeKws` 在组件缺失时只提示「请重新安装或更新 screen-act」，不再自动发起下载；`syncVoiceWake` 不再偷偷下载。
- `voiceKwsStatusText` 的未安装提示改为「语音组件：未找到（组件随安装包附带，请重新安装或更新 screen-act）」。
- 测试新增「设置页不再有语音组件下载按钮」；README / DETAIL 同步。


## 0.69.2 — 2026-12-22

**设置页：语音组件已内置且正常时，不再显示下载按钮。**

- 0.69.1 已把 `voice-kws` 随 npm 包附带，设置页却仍摆着一个「重新下载」；现在 `installed && !lastError` 时不渲染按钮，只显示「语音组件：已安装（v1）· 内置」。
- 只有真的未安装（下载失败 / 旧版本缺组件）或上次重下出错时，才显示「下载语音组件 / 重新下载」入口。
- README 的语音故障排查同步。


## 0.69.1 — 2026-12-22

**修复：npm 装用户的语音组件下载失败。**

- 0.69.0 及以前，语音组件 `voice-kws` 按需从 GitHub Release (`voice-kws-v1.zip`, 22.6MB) 下载；实测该资源下载会 `curl: (56) Recv failure: Connection was reset`，朋友的 0.69.0 也卡在「语音组件下载失败」。
- 0.69.1 起把 `voice-kws/` 随 npm 包一起附带（解压约 47MB，121 个文件）；`voiceKwsLocalDir()` 会优先找到 bundled 目录，状态显示「已安装（v1）· 内置」，无需联网下载。通过 npm 重装 / 更新到 0.69.1 即可。
- 设置页语音说明同步改为「语音组件已随安装包附带，不用下载」，并再次提示：**语音识别 / 朗读还需要 DSH 的「语音输入」「语音朗读」插件启用并准备好模型**。
- README / README.dev / DETAIL 补充语音组件与 DSH 语音服务的分工、故障排查（组件下载失败、组件装好但语音用不了）。


## 0.69.0 — 2026-12-22

**screen-act 新体系：自己的 screen_action 动作层 + screen-act unified 模式。**

- **让路、打断与提示（专为 screen_action）**：用户在动鼠标/键盘时，`screen_action` 在动作前先等，**默认最多 5 秒**（设置里可选 1 / 3 / 5 秒；输入空闲 ≥650ms 才继续）；还在动就拒绝这一次并让圆团说「你动鼠标啦，我先停这一步～」、接管色光环；执行中途检测到新输入（`INPUT_IDLE < 600ms`）会中止当次 UIA / orb 视觉调用并同样提示；本轮会闩锁到用户发新消息后再继续。**用户随时可以发来新指示打断**：正在等待（动作前）或执行中的旧 `screen_action` 会被立刻取消，不会闩锁挡住新指示，圆团会说「收到新指示啦，先听你的～」，工具结果会告诉模型先看用户的新消息、不要重复刚才的动作。完全走新体系的 `screen_action` 路径，不依赖旧的 cua_run_code 接管判断；旧官方 CUA 的提示气泡文案被复用。
- **手动接管 & 悬浮窗旁的气泡**：关掉「抢输入保护」自动让步后，仍可在现有悬浮窗的「本轮足迹」里点「停手 / 交给我」立刻停止；「交给我」发「好呀，接下来交给你啦～」并写入接管闩锁，模型后续的 `screen_action` 会提示已接手直到用户发新消息。悬浮窗打开时，手动状态 / TOAST / SAY 的提示气泡仍显示在圆团旁并自动避开抽屉窗口；只有 busy / hover 等安静气泡在抽屉打开时收起。
- **合包**：`unified/` 动作层、`screen-action-core` / `facade` / `policy` / UIA 适配 / vendor 的 orb 视觉后端随 `screen-act` 一个包交付；bundle 里有 `preset-screen-act-unified`，desktop profile 不再需要单独的 `@local/screen-act-actions`。
- **任务阶段光环**：`screen_action` 的 act 映射成 看 / 动 / 等 / 成 / 错，复用现有边光配色、厚度、速度与强度设置；设置页改为「任务阶段光环」及新的语义色。
- **阶段气泡**：本地短句随阶段变化（不显示输入值、不额外调模型）；有新的话密度（安静 / 标准 / 详细）、气泡让位与可选语音朗读。
- **本轮足迹**：现有悬浮窗顶部可折叠区；按会话保存，`turn/start` 只清自己会话；足迹含看/动/成/错与窗口、控件名安全截短、ok、错误类型、uiChanged 等字段；用户点击后可重试当前步 / 停手 / 交给我。
- **歧义提醒**：UIA invoke/setvalue 重名且没给 index 时返回 `ambiguous` + 候选列表和 index 提示，不执行任何动作；候选会短暂描边，气泡进入等待；成功目标也可短暂描边；最近用过的控件在候选中标「← 上次用过」（仅内存，不自动代点）。
- **状态差分 / settle**：UIA 成功结果带只列变化字段的摘要（密码/验证码/token 等值只显示「已填写」）；可选 `settle:true` 等连续 2 次 UIA 稳定，最多 1.5 秒。
- **清退**：删除猫爪的 `hint/point/ripple` 工具动作、`pawStyle` 配置与默认值、Overlay 猫爪绘制/光标/涟漪代码与资源、hint 边光模式、旧预览内嵌图与相关许可条目；旧 `read_image` 光效触发移除，unified 主路径只有一个阶段写者。
- **环境部署**：一键部署 / 自检按新体系检查 screen-act unified preset 与动作层；新会话第一次 `screen_action` 自动接入；文档、README、DETAIL、插件介绍重写为温柔的新手教程（含三步入门、模式下拉选 screen-act unified、光环/气泡/足迹与出问题时的诊断包步骤）。
- **诊断包 v3**：`diagnostics.json` 新增 unified preset/动作层检查、最近 30 条 `screen_action` 元数据、最近阶段历史、按会话足迹条数；不含截图、OCR 文字、输入框写入的值或密钥样式串。作者邮箱：451499867@qq.com。
- **验证（本地）**：声明测试 127 pass / 0 fail；check-syntax 104 files / 0 failed；清理后的 overlay C# 重新编译成功、重启后新 overlay 进程在运行；合并包 WPF‑84 live 5440ms（3 次 screen_action，结果 clicked）；per-session 足迹修复后 WPF 4 秒复跑成功。尚未 push GitHub / 未 npm publish。
- **V1 经典三只升级（2026-12-22 实装）**：初代圆团 `blob`、星宝 `star`、云朵 `cloud` 接入 `MODERN_COMPANION_SHAPES` 与现代情绪管线。保留 neutral / happy / joyful / surprised / grateful 原稿；新增 sleepy / curious / shy；**三只 thinking 重画，去掉原来画死在图里的白色三点气泡**，符号全部由独立情绪符号层承担。补 5 张眨眼、12 帧待机轻动作（1.13s，果冻轻弹 / 星星轻摇 / 云朵轻飘）、22 帧长按轻动作（2.2s，果冻抖一抖 / 星星慢慢转一圈 / 云朵飘一下）、dragL/dragR；`joyful` 在待机/长按中段出场。新增 V1 专属 7 枚「经典贴纸」情绪符号 `emotion-v1-*`（粗墨绿描边平涂）。素材统一成 `companion-blob-*`，移除旧 `blob-*` 与 `BlobMoods/LoadBlob`；V1 换色仍走原绿色 HSV 路径，不套 V2 的 softTint。Host 自动情绪、摸头、长按、眨眼、拖动、drop 全部共用现有逻辑，无新触发器/时限。**验证：本地 npm test 142 pass / 0 fail；check-syntax 108 files / 0 failed；C# 编译 overlay-173da3ebeb9a.exe；实装后仅一个 overlay 进程。** 只更新了本地插件，未 push / 未 npm publish。
## 0.68.0 — 2026-12-21

- **overlay 性能优化 · 单一帧时钟 + 拖动锁 + 标准模式与 V1 同款待机浮动**：旧版不管有没有动作，都每 16ms 清空整张虚拟屏、重画并 `UpdateLayeredWindow` 提交整屏位图。现在所有帧只由定时器驱动：鼠标移动/全局钩子/命令只更新状态和唤醒定时器，不再直接 `RenderFrame()` 或在 `BeginInvoke` 里排队重绘。鼠标在小人上按下时进入 `gestureActive` 锁，一路保持 16ms（60fps）到松手后的惯性、落定、drop/long 反应全部结束，不会在手势中途降档。**标准模式的待机浮动改回 V1 同款**：3 秒一个周期、只上下 ±2px 的纯纵向正弦，保持 16ms（目标 60fps）；V2/V3/V4 原来多叠了一层 1.2% 的缩放“呼吸”，会让轮廓每帧做双三次重采样，慢速时反而看着像抖，这次把这层缩放去掉，V2+ 与 V1 用同一条浮动公式。思考鲸尾、`status spin`、开心/感激/惊讶微动、猪团翅膀等非交互小循环用 33ms（约 30fps）。只有用户主动开「安静一点（减少动效）」或选「表情丰富度：安静」时才进入 `idleWatchMode`：定时器只做 200ms 一次的轻量心跳（让路检测 + 输入空闲上报），不整屏重画；眨眼、待机招牌、气泡到期等真实截止时间再唤醒完整帧。鼠标钩子只在光标接近小人/气泡/抽屉、按住或滚轮时唤醒；在桌面别处移动不会拉高帧率。
- **overlay 性能优化 · 图片按当前形象懒加载**：启动时不再把 9 个形象 400+ 张 PNG 一次解码（约 100MB）。`EnsureCompanionFamily(shape)` 只加载当前形象的一套帧；切换形象、配色或光晕时释放旧的派生素材缓存（原图/着色图/阴影）。同一 benchmark：空闲常驻内存约 `206MB → 106MB`，思考时约 `208MB → 108MB`。V1/V2/V3/V4 帧数、表情、动作和资产文件本身都没删。
- **猪团补嘴**：猪团重画后只有 happy / grateful / thinking / surprised 有嘴，neutral / sleepy / curious / shy 以及由 neutral、curious 派生的全部 blink、idle、long、drag、neutralwing 都缺嘴（共 33 帧：neutral 一系 23、curious 一系 3、sleepy、shy、blink 5）。新增 `scripts/build-pig-mouths.mjs` 统一补上当初 V1→V2 过渡时那枚「ω」小嘴并重渲染 PNG；`build-v2-special.mjs` 的 sleepy/curious/shy 模板也补上嘴，避免以后重生成又丢。猪团 69 帧现在逐帧都有嘴；设置页猪团 6 套预览也从新 neutral 重生成（`scripts/build-pig-previews.mjs`）。
- **验证**：`npm test` 116 pass、`npm run check` 通过；C# `ensureBuilt()` 编译通过。同一独立 overlay benchmark（doll_red）：标准模式 V1 同款浮动 + 16ms 驱动下空闲约 **33%** 单核（旧版约 22%～24%，标准模式待机不是这轮的省电来源，不再把它说成省电）；打开「安静一点」后约 **1.8%**；思考小动画约 `31.8% → 15.1%`；常驻内存 `206MB → 106MB`。新增 `tests/test_overlay_performance.mjs` 5 条防回退（单一时钟、拖动锁、无重入排队、V1 同款纯纵向浮动与安静模式停画、懒加载/缓存释放），以及猪团全 69 帧逐帧有嘴的合同测试。**实际拖拽和浮动观感以用户验收为准**；发布需另行点头，这一版先更新本地与仓库，未推 npm/GitHub。

## 0.67.2 — 2026-12-20

- **CI 稳定性补丁（只改测试）**：`test_companion_contract` 里的 V4 预览行正则 `/(.*)\n/` 在 GitHub Actions 的 Windows checkout（LF 被转成 CRLF）下，`.*` 不匹配 `\r`，导致 `match` 返回 `null`、CI 的 `Test` 工作流失败；本地 LF 工作区一直通过所以没暴露。测试读取 `client.src/11-v4-previews.js` 后先统一成 LF 再匹配。**不改任何运行时代码和用户数据**；0.67.1 已经发布的 2 秒好奇与测试防重复 overlay 修复原样保留。
- **验证**：仓库与本地插件均 `npm test` 110 pass / 0 fail；`npm run check` 84 files 0 failed。

## 0.67.1 — 2026-12-20

- **修复「好奇」情绪符号触发不合理、正常流程看不到**：0.67.0 为了防止好奇顶掉 thinking 加了 `lastCompanionMoodSent !== 'thinking'`，但 DSH 实际事件顺序是 `turn/start` 先到，新消息事件到的时候条件永远不成立，`curious` 被直接跳过。现在新增 `lib/curious-lead.mjs`：每轮第一条普通 `user/message` 先显示 `curious` **2 秒**，再自动切 `thinking` 并常驻到这一轮结束；同一轮后续消息不再重复好奇。含「谢谢/感谢/辛苦/太棒/好棒/真棒/喜欢/爱你」的消息照旧不闪好奇，正常完成时用 `grateful` 收尾。`turn/end` 或任何其它心情会取消待切的 `thinking`，自动状态 poll、乱序的 message-first、overlay 未运行也不会打断或留下幽灵定时器。V2 / V3 / V4 共用，V1 不变。
- **修复思考/跑测试时桌面闪「自检有 N 项要注意」并多出测试小人**：根因是 `scheduleAutoSelfCheck()` 在测试里反复调用 `apply()` 时也排了 3 秒后的自动自检，且插件 cleanup 没清掉这个定时器、版本 bump 后 `auto-check.json` 又是旧版本；测试清理后 `screenConfig=null` 让 `autoStart` 回退默认 `true`，迟到的自检调用 `ensureAutoOverlay()` 用**仓库资产**真的拉起 overlay（一份或几份），再向它发自检状态，并且子进程句柄把 `node --test` worker 挂住不退出。现在：测试进程（`NODE_TEST_CONTEXT`）不排自动自检；`autoStart=false` 不排；cleanup 清掉 `autoSelfCheckTimer`；异步自检醒来的第一刻以及 `ensureAutoOverlay()` 都要求 `screenHostCtx` 还在，卸载/重载后的迟到回调不能再启动 overlay。把旧 marker 删掉重跑全量测试验证：不生成 marker、不新增 overlay、不再卡住。
- **验证**：`npm test` **110 pass / 0 fail**（约 8s，清理 marker 后重跑）；`npm run check` 通过；测试期间始终只有 1 个正式 overlay（本地插件资产），结束后无残留 worker。新增测试含真实 `turn/start` + `user/message` 回调的时序验证：thinking → curious 2s → thinking 常驻，同轮后续消息不重启好奇。

## 0.67.0 — 2026-12-20

- **新增 V4「玩偶系列 · 垂耳兔」**：三只戴垂耳兔帽兜的小布偶——红毛衣（`doll_red`）、灰黑毛衣（`doll_gray`）、白毛衣（`doll_plum`）。每只 27 帧：8 表情 + 5 眨眼 + `idle1..6` + `long1..6` + `dragL/dragR`，三只共 81 张 + 6 枚共用 `emotion-v4-*` 水彩情绪符号。描述统一为「三只戴着垂耳兔帽兜的小布偶，一只眼睛藏在刘海后面，抱着膝盖坐成一小团，安静地待在那里...」。设置页新增 v4 页「v4 形象 · 玩偶系列」；**新的下载默认就是红毛衣垂耳兔（`doll_red`）、大小 120%**，之前保存过形象/大小的老用户仍按自己的配置。生成器 `scripts/build-doll-v4-assets.mjs`。
- **V4 不调本体，只调光效**：原「配色主题」位置改为「光效颜色 · 主打色」光效板——初代色 / 雾紫 / 樱花粉 / 云朵白 / 薄荷绿 / 可可棕；点选只改 `companionColor` 驱动的 halo / shadow 光效颜色，`GetCompanionBitmap` 对 V4 始终返回原画、不 tint；不提供自选色。切到 V4 时若原来是自选色会回 original，其它主打色沿用为光效色。V2 / V3 的调色板不受影响。
- **小伙伴大小范围改为 120–240%**：默认 120%；设置页数字输入、文案、aria-label、失焦钳制、host `readUiConfig`、overlay `csize` 全部同步（之前 70–180 → 180–240 → 本轮定稿 120–240）。
- **思考时的情绪符号统一成一套逻辑**：`turn/start` 发 `thinking` 后，同一轮紧跟的 `user/message` 之前还会发 `curious`（1200ms TTL），把刚亮起的 thinking 情绪符号覆盖掉，所以看起来只闪一下。现在 host 记 `lastCompanionMoodSent`，thinking 期间新消息不再用 curious 顶掉它；V2 / V3 / V4 都走同一条 `TriggerEmotionSymbol('thinking')` → 常驻至思考结束（下一次 MOOD 换掉/清掉）的规则。V1 不变。
- **V2「奶白软团三只」补齐 V3 同款招牌**：猫团 12 帧卷尾轻摆 / 小幽灵 12 帧风里轻荡 / 猪团 12 帧小翅膀轻扇（约 1.1s）；长按 22 帧 ×100ms = 2.2s（卷尾伸懒腰 / 风里飘一小圈 / 扑扇翅膀托起自己）；`dragL/dragR` 拖动滞后帧。`CAT_IDLE_MS` / `GHOST_IDLE_MS` / `PIG_IDLE_MS`、`IdleTotalMs`、long / drag 条件都扩到 V2；原 8 表情 / 5 眨眼 / 猪团翅膀帧未动。生成器 `scripts/build-v2-signature.mjs`。
- **插件介绍不再写死人数**：DSH 插件介绍（`locale/zh.json`、`locale/en.json`）、`package.json` description、README、README.dev、DETAIL 和设置页开头改成「来了许多会表达情绪的小伙伴」；说明 V4 光效板、120–240% 大小和默认基线的文案同步。避免每次加小伙伴都要改介绍。
- **验证**：`npm test` 101 pass、`npm run check` 81 files 0 failed；C# `ensureBuilt()` 编译通过；设置页实机确认 V4 卡片 / 翻页 / 光效板与大小 120–240% 正常。

## 0.66.0 — 2026-12-20

- **设置页猫团缩略图同步**：V2 猫团 v9 重做后，设置页 COMPANION_PREVIEWS.cat 还是旧猫图（旧 10 套色板 → 现 6 套 v2 色）。`scripts/build-cat-previews.mjs` 改为从最新 `companion-cat-neutral.svg` 重生成 6 套 128px 预览，写回 `client.src/10-previews.js` 并重建 `client.js`。新增合同测试：解码 cat 的 6 张预览，逐像素对比用当前 neutral 现算的图（防再次过期）。`npm test` 95 pass。
- **设置页猫团描述**：v9 换身后文案同步为「奶白软乎的猫团子，三角耳带粉内耳、亮晶晶的大眼、小胡须、小爪垫和卷卷尾。」（原「小耳朵、额纹、大眼和小卷尾」），DETAIL 同步。
- **V3 待机招牌 · 轻柔慢版**：小羊团奶油卷轻 duang 12 帧约 1.15s（原 3 帧 270ms），仓鼠团腮帮慢慢鼓/放 15 帧约 1.65s（原 4 帧 445ms），小树懒抱抱慢眨眼 15 帧约 1.71s（原 3 帧 570ms）；幅度更小、小步进、多帧阻尼。
- **V3 长按特动 · 困困毛绒主题重做**：三只都改为 22 帧 ×100ms = 2.2s——小羊团「奶油卷慢慢转一圈，再困困地眯眼」、仓鼠团「把困意慢慢藏进腮帮，鼓满、停一下，再慢慢呼出来」、小树懒「抱抱慢慢收紧、眼皮慢慢合上、再松回来」；比 0.65.0 的 6–7 帧 / 0.9s 更细更符合系列。
- **表情不重复（V3 修订）**：基础五表情 + 眨眼不动；特色三表情重画——`sleepy` 由闭眼弧改为**半垂眼皮**（不再和 grateful 的闭眼撞眼型）；`curious` 由侧目改为**星星眼 + 小 O 嘴**（不再跟 thinking 撞）；`shy` 保持。依赖这些表情的 idle/long/drag 帧一起重生成。以后 V2 等 V3 定版后也按「五基础 + 眨眼不动，特色三可重做」接。
- **V3 专属情绪符号**：新增 6 枚自定义 256px 符号（`emotion-v3-{thinking,happy,surprised,grateful,sleepy,curious}.png/svg`）——毛线团（思考）、软星星（开心）、感叹号（惊讶）、毛绒爱心（感激）、Zzz（困倦）、问号（好奇）。V3 走 `emotionSymbolsV3`，V2 继续用原 emoji 素材；触发/冷却沿用 `TriggerEmotionSymbol`。
- **V2 补齐 8 表情**：猫团 / 小幽灵 / 猪团另补 `sleepy` / `curious` / `shy`（9 张 PNG+SVG；`scripts/build-v2-special.mjs`），**五基础 + 眨眼原样不动**。V2 摸头改成 `grateful` 轻回弹（0–180ms）→ `shy`（180–780ms）→ 原 mood（共 940ms）；拖动 140ms 后改成 `curious`；host 的 sleepy（闲置 90s）/ curious（新消息）触发也从 V3-only 扩到全部现代形（`MODERN_COMPANION_SHAPES`）。
- **合同测试**：新增 `tests/test_companion_contract.mjs`：6 位现代形象（含 V2）逐位检查 8 表情 + 5 blink 的 SVG/PNG、V2 摸头/拖动接线、builder 不覆盖固定五基础+眨眼。`npm test` local/repo **93 pass**。
- **V2 情绪符号重做**：丢掉原来的 4 枚 3D emoji（灯泡/音符/感叹号/红心），重画为一套冷雾紫/奶粉色的手绘贴纸符号，共 7 枚：思考泡泡（… 三点）、小音符、带闪光线的感叹号、桃心、月牙（困倦）、浅蓝问号泡（好奇）、腮红斜线（害羞）。`scripts/build-v2-symbols.mjs`；`emotionSymbols` 现加载 7 枚，V2 的 sleepy/curious 也会出符号；V3 仍走 `emotionSymbolsV3`。
- **V2 猫团重做（v9）**：奶白软团里的猫猫换了一版——更明确的三角耳+粉内耳、小鼻子、腮红、胡须、两只小爪垫、圆鼓鼓的卷尾巴；脸/五官重新定位，八表情 + 5 张 blink 全部重生成（`scripts/build-cat-v9-assets.mjs`）。`build-v2-special.mjs` 不再覆盖 cat（特殊三表情由 v9 一起生成）；ghost/pig 未动。真机已验新版猫团（thinking 脸 + 思考泡泡符号）。
## 0.65.0 — 2026-12-20

- **CI 修复**：`tests/test_client_build.mjs` 的「client 注册 id == package name」对 Windows runner checkout 的 CRLF 敏感（只认 LF），从 0.63.1 起 Actions 每次都误红（id 本身是对的）。现在读取 `client.js` 后先 `.replace(/\r\n/g, '\n')` 再断言，和同一文件上一条的写法一致。
- **设置页「小伙伴形象」改换页**：一页一代（v1 / v2 / v3），左右箭头 + 标题 + `n / 3`，自动停在当前形象所在页，箭头只翻页、点卡片才换；以后 v4 只补一页。`SHAPE_PAGES` + `.sa-shape-pager` 等。
- V2 系列定名 **「奶白软团三只」**（猫团 / 小幽灵 / 猪团）→ `v2 形象 · 奶白软团三只`。
- **V3 待机招牌动效接入**（空闲 8–14s 随机一次，V3 三只）：小羊团奶油卷 duang（idle1..3，70/110/90ms）、仓鼠团腮帮一鼓一鼓（idle1..4，95/120/140/90ms）、小树懒抱抱慢眨眼（idle1..3，150/260/160ms）。只在 `neutral`、V3、无悬停/按压/拖动、无抽屉/输入条、非 busy、非 reduceMotion/quiet 时触发；悬停摸摸头可以抢占 idle。`nextIdleAt` 随机 8–14s，shape 改变重置。
- **悬停命中盒随缩放**：`hoverR = 60 * cfgCompanionScale`（原来固定 60px；companionScale 1.8 时圆团边缘摸不到）。
- **拖动第二版（被拎起来）**：新增 dragL/dragR 6 帧，按 `dragVelX` ±140 选左/右滞后：小羊奶油卷、小卷角、仓鼠腮帮、树懒手臂往运动反方向滞后；外壳拉伸、速度倾斜、2px 下垂沿用，松手后 `companionTilt` 继续回正（~0.3s）+ happy + 回弹。
- **V3 换色规则定案**：只给奶白本体换色；**特色点缀一律不跟色**（奶油黄 #FFF3D9、焦糖线 #D5A066、卷角 #F1D2A4、描边/鼻子保持原色）。C# softTint 的深色随色阶分支对 V3 关闭，和设置页 6 套预览一致。
- **素材**：新增 10 张 idle 帧 + 6 张 drag 帧（各 SVG+PNG，共 32 个文件）。V2 的三张新表情按计划**暂缓**（V3 还没打磨完，等后代定了再同步前代）。
- **测试**：`tests/test_companion_v3.mjs` 扩到 idle/drag/hoverR/tint 断言；local `npm test` 89 pass，`check` 74 files 0 failed。

## 0.64.0 — 2026-12-20

- **V3「困困毛绒三只」接入**：小羊团 / 仓鼠团 / 小树懒 —— 8 表情（待机、开心、思考、惊讶、感激、困倦、好奇、害羞）+ 5 张 blink 帧 + 19 张长按特动帧，共 116 个新素材（256px PNG + SVG）。设置页 v1/v2/v3 三组九位、六套配色预览。
- **地基 · moodDirector / 待机**：`MOOD` 只走 `setCompanionMood(mood, ttlMs)` 一个出口；happy 3s、surprised 1.2s、grateful 1.6s 到点回 `neutral`（对外「待机」）；`turn/end` 任何 reason 都清 thinking；感谢语不再抢正在进行的 thinking，记 `pendingGratefulAt` 等该轮 completed 放 `grateful 1.6s`；V3 新触发：sleepy 闲置 90s、curious 新消息一瞬 1.2s、shy 摸摸头中段。`MoodKeyAllowed` 接受 V2+ 的 sleepy/curious/shy；`MOOD` 去掉旧 600ms 门槛。
- **互动槽**：悬停 = 摸摸头（V3 各自节奏 1070/940/1000ms，V2 通用 grateful+轻回弹 800ms）；长按 1s = 长按特动（V3 各自专属帧：奶油卷转一圈 / 腮帮鼓满放气 / 更大抱抱；V2 通用开心起伏）；拖动 = 被拎起来（起拖 80ms 拉长 + 速度拉伸总 ≤3.8%、悬挂点下垂 2px、原有 dragVel 倾斜、松手 happy 500ms + 160ms 回弹）。旧 `hoverScale / hoverLift / hover tilt`、`tempQuiet / quietNotice / 长按临时安静` 全部退场；悬停气泡在反应结束后才回来。
- **名单收口**：C# `IsModernShapeKey(shape)` 含六位（cat/ghost/pig/sheep/hamster/sloth），`LoadCompanionShape`、`GetCompanionBitmap`、`softTint`、`TriggerEmotionSymbol`、`blinkBridge`、`canBlink`、`richMood`、`CONFIG shape` 都走它；host `MODERN_COMPANION_SHAPES` / `V3_COMPANION_SHAPES`；client v3 三只 + kindV2 含 v3。
- **测试**：新增 `tests/test_companion_v3.mjs`（V3 contract 78+19 帧、名单接线、moodDirector、旧机制清退、6 套预览）→ `npm test` 88 pass；`npm run check` 71 files 0 failed；`ensureBuilt()` 通过。
- **实测**：设置页看到 v3 形象分组和缩略图，点「小羊团」后预览/描述正确并写入 `companionShape: sheep`；桌面截图验证悬停→grateful→shy→原表情→hover 气泡、长按 1.15s→奶油卷长按特动、松手不误触抽屉、拖起→curious→松手 happy 并回到原位置；切回 V2 小幽灵后通用摸摸头（闭眼笑）正常。

## 0.63.6 — 2026-12-20

- 修复（崩溃）：停用/重载 screen-act 时，stopOverlay() 向已退出的 overlay 子进程 stdin 写 QUIT 会产生异步 EPIPE（只有同步 try/catch、stdio 没有 error 监听）→ dsh: fatal uncaught exception: Error: write EPIPE，整个 DSH host 退出。修复：spawn 后给 child.stdin/stdout/stderr 挂 error 处理器（+ stderr.resume()）。测试 82/82。

## 0.63.5 — 2026-12-20

- 修复崩溃（2026-12-20）：停用/重载 screen-act 时 stopOverlay() 向可能已退出的 overlay 子进程 stdin 写 QUIT → 异步 EPIPE 未处理 → DSH host atal uncaught exception 退出（exit 1）。根因是 lib/overlay.mjs 的 child.stdin.write 只有同步 try/catch、三条 stdio 都没有 rror 监听。修复：spawn 后给 child.stdin/stdout/stderr 挂 rror 处理器（+ stderr.resume()）。测试 82/82。

- 观察顺序 guidance（最终版）：读屏先 `getAccessibilityTree`（UIA，快、0 token）；树里有文字/控件名就直接用；UIA 树没有/不够（canvas/图片/自绘/终端）才用 `screen_look`。WPF 同 nn1 短文本 n=5：5/5 success、wall 中位 15.9s、modelCalls 8、input 9.4k（基线 23.9s/9/20.2k；n 小，不作因果定论，原始 jsonl 在 bench/e2e/results）。
- 设计批 A（two）：暗色主题配色卡选中态 + 抽屉对比度改用 DSH token；设置页 footer 版本号由 build-client 从 package.json 注入（单一真源）+ 测试。

- S5 图像预算 guidance：能 UIA elements 的别截图；要截图只 region/crop 小块、别反复整屏 inspect。

- S4 UIA-first targets 自动路由：screen_look({targets, window}) 先 UIA elements（357ms 全命中）→ 全命中就返回（then:uia）；否则回退 OCR（实测 2113ms fallback）。

- S1/S2（2026-12-20）：guidance 加「少回合」批处理指示；screen_look 的 TOOL_DESCRIPTION 2,481→~560 字、screen_hud description 1,148→365 字。WPF 2 局：19.5s/7 calls/14,879 in 与 13.0s/6 calls/8,588 in（中位 16.2s/6.5 calls/11.7k in vs 基线 23.9s/9/20.2k；n=2、与 S1 混合，不能定论）。

- G5 anti-oververify guidance（2026-12-20）：guidance 末尾加「screen_look 的 OCR 行就是结果——直接回答，不要滚动/刷新/像素分析过度验证」；canvas OCR-only 场景从 180s 超时 → **success 39.4s / 11 calls / screen_look 1 次 / 25,278+3,946 tokens**（commit 0cb118b）。
- G7 guidance（2026-12-20）：screen_look 加 DSH ToolGuidance（order TOOL_COMPUTER_USE, section screen-act: look-first）+ description 前缀「读字先 screen_look」。措辞明确：cua_run_code 返回后**下一回合**调用 screen_look 工具，不能在 cua_run_code 代码沙箱里调（那里没有该全局，ReferenceError）。试验：guidance 进了 prompt，模型第一次在 cua_run_code 里调用 → ReferenceError；修正后仍 0 次（WPF UIA 已能读字）→ 见《Agent 速度提升规划书》G7。

- 称呼统一（2026-12-20）：用户可见的「小助手」统一为「小伙伴」——设置页「小伙伴设置」、`SCREEN-ACT · 桌面小伙伴`、形象/语音/热键/接入等提示、默认唤醒词 `voiceInterruptKeyword` = 小伙伴、voice-kws 默认关键词；README/DETAIL/COMPAT/COPY-GUIDE 同步；历史 CHANGELOG 不改写。

- 设置页「重新检查」升级为「一键检查并修复」：新路由 `/screen-act/check-heal` 先自检；若有能自动补齐的项（圆团 overlay 未运行 / OCR 模型未下载）就自动跑部署流程（runSetup：拉起圆团、预热/下载 OCR）再重新自检，返回 healed 列表；设置页显示「已自动补齐：…」。不能自动修的照旧给提示；仍保留「一键部署」按钮。

- 修复「会话里 screen_act_check 说 CUA 可用，设置页还亮黄」：根因 ① `screen_act_check` / `screen_act_setup` 的 execute 没记 `ownerAgent`（只有 screen_look / screen_hud 记）→ 设置页 HTTP selfcheck（exec=null）的 checkAgent 为空 → 永远走「还不能判断」（warn）；② 无 agent 时也没有用之前的结果。现在 check/setup 也记录 ownerAgent；`runSelfCheck` 有 agent 时把 cua_run_code 可用性写进 `cua-evidence.json`（LocalAppData），无 agent（含重载后）读证据 → ok 并注明「最近一次会话内自检确认：时间」。

- 诊断包升级（`schema: 2`）：新增 host（sessionController/configEditor/toolsRegistry/ownerAgentCaptured）、owner、sessions（count / ownerFound）、完整 UI config、cua.evidence + pendingNotices、hotkeys、runtime（uptime/rss/heap）、paths、env（DSH_HOME/PROFILE/SESSION_ID/WEB_URL/INSTALL_DIR）；README.txt 增加「接入会话 / 会话列表 / CUA 证据 / Host / config」行与格式说明。仍不含截图 / OCR 文本，密钥样式串脱敏。

- 测试：新增 `tests/test_check_heal.mjs`（screen_act_check 确认 CUA → exec=null 自检 cua=ok；`forgetCuaCheckState` 模拟重载后读落盘证据仍 ok），并入 npm test、合计 79 条。

## 0.63.4 — 2026-12-20

T05 独立验证入口：`screen_act_background start` 可带 `verifyPath` / `verifyContains`。

- 后台任务 turn/end(done) 时，插件自己 `statSync`/`readFileSync` 检查该文件：存在（且含期望文本）→ 调 `recordBackgroundEvidence(..., {verified:true, verifiedBy:'file-check', detail})` → 回执 `verified=true` /「已验证」；缺失 / 不含 / 检查失败 → verified=false 并在 evidence.detail 说明。不看模型自述。
- 文件 >8MB 跳过内容检查；只读，不执行任何命令。新增 `statSync` import、`verifyBackgroundFile(rec)`；turn/end 的 done 分支调用。
- 测试：`tests/test_background_completion.mjs` 加 2 条（命中→verified=true/file-check；文件缺失→verified=false+detail）；npm test 75/75、check 68/0。
- cua/operation-submit 的 `finished` 若被拒绝也解除武装（decrement `cuaSystemInputActive`），不泄漏 armed 计数；`__overlayTest.getCuaSystemInputActive` 给测试用；`test_interrupt_wiring` 加 finished 拒绝分支测试（顺带修测试: `resolveTypeFin` 声明在 try 内、finally 看不到 → Promise 永不兑现 → 泄漏 armed=1）。npm test 77/77。
- T03 v3 配对加固（0.63.4）：所有 submit 都登记（usesSystemInput/windowId），prepare 优先按同 windowId 配对、只有 usesSystemInput 的 rec 才武装 —— 防「同 method 的后台 click prepare 误配到 pending 的系统 click」；测试加 1 条（windowId 配对）；npm test 78/78。
- T02 targets 增量真实截图验证（2026-12-20）：Edge 2560×1528 两张真图 diff=scene-cut→回退全屏（符合设计）；加小块变体 minor 0.004/1 region → 全屏 2638ms vs 增量 663ms，3/3 命中（T04DELTA 123）。
- T04 小提示（0.63.4）：`screen_look elements` 拿到 0 个控件（uia.total===0，如 QQ）时，文本追加一行提示：改用官方 CUA 的 accessibility tree 或 OCR（实测 QQ 0 控件 / official 576 行）。
- 安装引导（2026-12-20）：README「三步装上」第3步、README.dev「不用学就会用」、DETAIL「日常怎么用」+ `screen_act_setup` 完成文案补上「配合官方 CUA 能真的动手」的说明与例子（打开计算器算 123×456 / 网页搜索框输入后点搜索 / 读弹窗再点确定并确认消失）；明确 screen-act 负责看/定位/确认，点击和打字由官方 CUA 做。
- 插件介绍文案（2026-12-20）：locale/zh.json、locale/en.json 的 meta.description 与 package.json description 同步更新——突出「本地 OCR 找按钮/读弹窗/确认 + 官方 CUA 点击打字」的搭配能力，加真能动手的例子（打开计算器算 123×456 / 网页搜索框输入后点搜索读结果）；README 首句也加「还能真的动手」。
- **T02 小项（0.63.4）**：`screen_look` 的 `targets` 带 `key` 时也走增量 —— 新增 ocr.mjs `lookAllWithState`（与 lookDelta 共用 screenState：小变化只 OCR 变化区并与旧行合并；逐像素相同直接复用）；index.js 把 stateKey 传给 lookTargets；返回值加 `incremental`。不带 key 的 targets 仍全屏。测试：test_ocr_incremental 加 1 条；**npm test 76/76**、check 68/0。- 测试隔离（2026-12-20）：回执写文件路径可用 `SCREEN_ACT_T05_RECEIPTS_DIR` 覆盖；`tests/test_background_completion.mjs` 用临时目录（实测真实 `t05-receipts.jsonl` 359→359 行不变，不再污染证据文件）。
- **真实端到端（2026-12-20 03:12–03:14，n=1）**：`screen_act_background start` 带 verifyPath/verifyContains → `bg-1 · done` → 目标文件 20 字节含 `BENCH-T05-VERIFY-OK` → turn/end 后回执 `verified:true, verifiedBy:"file-check", evidence.detail:"文件存在且含指定文本", idleToReceiptMs:5, text:"后台任务完成 · bg-1 · OK · 已验证"`。（更正）此前「要换 zz4 才能调起」是误判：nn1/zz4 的 request/header 都是 65 个工具且 schema 相同；当时 nn1 下没调用到是我没真正发出该调用。之后 nn1 下 screen_act_background list 成功。已做 2 次真实端到端；0.63.4 已发布 2026-12-20。
- **第二个真实端到端样本（2026-12-20 03:57，n=2）**：nn1 下直接 `screen_act_background start`（verifyPath=`…\t05-e2e\verify-target-2.txt`，verifyContains=`BENCH-T05-VERIFY-OK-2`）→ `bg-1 · done` 回复 OK2 → 文件 21 字节 → 回执 `verified:true, verifiedBy:"file-check", idleToReceiptMs:3`。

## 0.63.3 — 2026-12-20

T03 v3：按 DSH CUA 的 input 语义，“只在真正用系统鼠标/键盘时”才保护。

- **纠正**：0.63.2 及以前 `tools/pre-execute` 对所有 `cua_run_code` 都做 600ms 静默门，且 `cuaExecInFlight>0` 时只要用户输入 <600ms 就中止。但 `cua_run_code` 是程序，`screenshot` / `getAccessibilityTree` / 后台窗口 click（`useSystemInput:false`）并不碰真鼠标。0.63.3 删除这个全量门。
- **武装**：监听 DSH 的 `cua/operation-submit`（`useSystemInput===true` 或 method ∈ {typeText, paste, scroll}）+ `cua/operation-prepare`（带 input：pointer/key/text）匹配 → `cuaSystemInputActive++`，submit.finished 兑现时 `--`。只读 / 后台 / 无 input 的 prepare 不武装。
- **接管判定**：`INPUT_IDLE v<600` + `cuaSystemInputActive>0` + 真实输入发生在 armed 之后 + `takeoverGuard` 开 + 无 pending 审批/授权/提问 + 不在刚答完 1.5s 内 → 只 `abort` 当次 `cua_run_code` 的 `exec.signal`（AbortError / TOOL_ABORTED）；不 `sessionController.cancel`、不置 user-input 整轮锁。
- `tools/execute` 给每次 cua_run_code 建 AbortController 并替换 `exec.signal`（链原 signal）；`tools/pre-execute` 不再因用户输入等待/拒绝 cua_run_code（只留 stop 闩锁拒绝 + read_image/inspect 光效）。
- 显式全停仍是硬停：`Ctrl+Alt+S` / 停止按钮 → cancel + stop 锁到新用户消息；`interruptGate` 只剩 stop 语义。保留 0.63.2 的审批宽限（pending decision / 刚答完 1.5s 不算接管），`cuaAuthNotices.clear()` 也更新 `lastUserDecisionAt`。
- 气泡：`你动鼠标啦，我先停这一步～` / 状态 `已让路`。screen_act_check 的 T03 状态加 `cuaSystemInput=`。
- 测试：`test_interrupt_wiring` v3（screenshot / 后台 click 输入不中止；系统 click armed 后输入才 abort；全停仍锁）、`test_rc4_fixes`（审批宽限、武装下不中止）、`test_interrupt_gate`（stop 锁跨 turn 保持）等。npm test 73/73、check 68/0、verify OK。
- 真机复测（2026-12-20）：**A 通过** —— 用户真实动鼠标（REAL_INPUT 更新）期间，纯等待 20s 的 cua_run_code 完整跑完、无 abort。**B 通过** —— 用户保持不动 → `useSystemInput:true` 的 click（hold 5000ms，约 1.2s 后蜂鸣）→ 用户听蜂鸣后真实移动鼠标 → cua_run_code 立刻被 abort（tool call aborted: execution canceled）；screen_act_check：traces 1→2、最近 latch=18:50:09.627Z、最近端到端=14.4ms、cuaAfterLatch=0、latched=false、activeTurn=true → 没 cancel 整轮、没置 user-input 锁。**0.63.3 已发布**。

## 0.63.2 — 2026-12-20

- **小屏/100% 缩放下悬浮窗偏大**：抽屉宽高改为按 DPI 的 CSS 逻辑尺寸换算（基准 280 CSS 宽 / 最高 413 CSS 高；150% 时仍是 420×620 物理，100% 屏幕为 280×413）。旧值写死 420 物理。
- **「悬浮窗主题跟随 DSH」时右缘白线**：当 DSH 的 ui-theme preference 是 `system` 时，host 以前把 `'system'` 直接传给抽屉并按 `=== 'dark'` 判 drawerBg → light，而 WebView 的 matchMedia 走 dark → C# 命中底白色从右侧露出 1px。现在用 Windows `AppsUseLightTheme` 把 `system`/未知解析成真实 dark/light 后再传，两边一致。
- **猫爪 hint 小字被硬切半句**：`index.js` 原来 `label.slice(0,20)` 无省略号；现在 `shortHintLabel()` 优先取整句/完整分句、截断必带 `…`，并把 screen_hud 的 label 说明改成“一句话、约 14 字内”。
- **T03 抢输入保护误伤审批**：等审批 / 授权 / 提问期间（`questionGate` / `approvalGate` / `cuaAuthNotices` 在）键盘鼠标输入不算“接管”；刚答完（gate 关闭）1.5 秒内的点选也不算。用户接管的闩锁现在只在本轮内有效——`turn/end` 释放，不再等用户发新消息；全停 `Ctrl+Alt+S` 的锁仍保留到新消息。`t03-orphan-abort` 诊断改用 turn/end 前的闩锁快照。文档把 `takeoverGuard` 的说明改对（设为 false 是整层输入检测关闭，不是“只拦当次”）。
- 测试：新增 `tests/test_rc4_fixes.mjs`（hint label、DPI 静态、system 解析静态、审批期间不误锁的接线测试）及 interrupt-gate 的 turn/end 语义测试更新；npm test 71/71、verify OK。

## 0.63.1 — 2026-12-20

- **修复插件页 client 模块加载失败**：`client.js` 的 `__ModuleLoader__.load({ id })` 必须等于 npm 包名 `dsh-screen-act`；此前发布包沿用了本地 link 包名 `@local/screen-act`，在 DSH 0.3.0-rc.2 报 `loaded without registering "dsh-screen-act" via __ModuleLoader__.load`。`scripts/build-client.mjs` 现在按 package.json 的 name 改写注册 id（本地 `@local/screen-act` 不受影响）；`verify-release-match` 同步识别这个发布差异；新增测试守卫。
- 含发布后本地打磨：状态光效首亮预热（首亮 CPU 尖峰 2.859→0.266 CPU秒/0.5s）；设置页 Canvas 预览跳过深内部像素（880×5000 每色 830→150ms）；v1（初代圆团 / 星宝 / 云朵）拖动恢复（松手保存、单击仍开合）。

## 0.63.0 — 2026-12-20 已发布（审美与互动大修）

本次发布把审美、互动与稳定性收在一起：设置页新增 DSH 原生样式的开关与状态光效预览；状态光效用官方 BorderColor 算法同源渲染并支持四套主题、双光内圈与性能缓存；悬浮会话框可折叠排队消息、收起审批/授权/提问卡，并修掉了深色主题下的横线；六位小伙伴、气泡材质、状态短句、全屏/抢输入保护等继续可用。各节保留的是当轮开发记录，其中“未 commit/push/npm”指当轮状态。

- 设置页：环境部署/自检按钮改用 DSH 主题变量；单樱花猫爪大预览改为小胶囊；四色状态光效图例不再换行、窄屏字号自适应；`lookFeedback` 文案改为“反馈组合 / 状态光效 + 气泡（默认）/ 仅状态光效 / 仅气泡”。
- 气泡材质统一：`DrawCompanionBubble` 的 busy（“深度求索中…”）不再用 `isDshThink` 强制 DSH 深色、边框、字色或非软气泡；普通/悬停/思考/状态气泡都跟随 `bubbleMaterial`。`isDshThink` 仅保留鲸尾图标；停止 chip 只在 dsh/dshlight 材质走 DSH 蓝色。
- 版本号候选 0.63.0；未 commit / 未 push / 未发 npm。

### 0.63.0 P1 状态短句（开发中）

- 新增 `lib/status-phrases.mjs` 与 `tests/test_status_phrases.mjs`（4条）：根据 turn/start、tool/call、assistant 可见文本、tool/result.isError、turn/end 映射成短句；`createStatusPhraseGate` 4.5s 最小间隔、同 key18s、每 turn 8 条、priority>=30 走1.2s快速通道、同文去重、新turn重置。只读 message 的 text 块，不看 reasoning。
- 宿主在 ownerSession 的 session/event 中接线 TOAST；授权/提问/接管/看屏反馈期间让路，不改总站/接管关键气泡。`screen_act_check` 增加「状态短句（诊断）」；实机读到过跑个命令看看…/有发现啦并连拍抓到图。`npm test` 49/49，语法64/0，verify:local OK。未 commit/push/npm。

### 0.63.0 P2 v1/v2 互动隔离 + 思考表情

- Overlay 新增 `IsV2Companion()`（cat/ghost/pig）：hover 上浮/倾斜、拖动倾斜、长按 1s 临时安静、richMood 动画仅 v2；v1 的 mouse move 不进入拖动；shape 切到 v1 清 emotionKey/dragging/longPress/hover或tilt/tempQuiet。单击开合仍对所有 shape 共用原路径。
- host turn/start 对 v2 无条件 `MOOD thinking`（移除最近感谢 1.8s 的抑制），pollAutoStatus 在 running 首次为真（含重载恢复）时也为 v2 补发；Overlay 显示 thinking 表情 + 持久灯泡符号。实拍 `p2-thinking-after-reload-crop.png`。csc编译成功、49/49、verify:local OK。
- 全局鼠标长按 v2 1.25s →「已临时安静」、松手不开抽屉；v2 拖 120px → pos 2417.24→2297.32 并保存、不开抽屉；v1 blob 拖 120px 位置不变，但首次松手误开抽屉（回归）→ v1 鼠标移动≥5px 取消本次 click，重测不再开抽屉。测后恢复 pig/cloud/1.4/lookGlow true/原位置。拖拽惯性滑行距离未量化；v2 五表情静态可辨沿用 a6；cat/ghost/v1另两形象未逐个实拍。

### 0.63.0 P3 队列/审批/授权卡原生风格

- `drawer.css` 将 `.gate-card` 改中性 `var(--card)` 底 + 1px `var(--line)` 边、无重投影；审批/授权/队列共用。审批卡改小橙提示符、浅色正文、蓝主按钮+描边拒绝、按钮区分隔线；队列每行独立圆角小卡（首行等待状态+置顶/删除，次行消息）。
- 真实 drawer 资产无头验收重跑：A1 仍全 true；A2 action hover/focus、32px targets 等全 true；按钮高 [32,32]/[32,32,32]；深/浅对比最低6.97/5.35且无<4.5；queue dots存在。初版 `.gate-progress` 用 --faint 导致 3.92/2.71，已改回 --muted 并重跑。截图 a2-approval/queue-dark/light.png。P4 授权同步未动；未commit/push/npm。

### 0.63.0 P4 授权双向同步（进行中）

- 根因：旧 `approval/request` / `user-questions/request` prepend 中间件不调用 `next()`，DSH 原生卡被吞；CUA 授权只读提醒。
- 新桥：先 `next()` 让原生卡显示 + 悬浮 gate 镜像；给 request 的 signal 换成派生 `AbortController.signal`，原生先答清 gate，悬浮先答 resolve 后 abort 派生 signal 让原生 PendingApproval 自移除。`handBack` 只撤悬浮不再重复 next；原 signal abort 同步派生。`onApprovalRequest`、`onQuestionRequest`、`_handBack*`、`pushDrawerState`、`buildCuaAuthNotice`、drawer `renderAuthNotice` 已改；CUA 授权卡可按 intent.approve/reject 实际标签允许/拒绝。
- `tests/test_dual_gate_mirror.mjs` 5条通过；`npm test` 54/54、check65/0、verify:local OK。真实 DSH 页面“原生+悬浮同屏、任一边答后另一边消失”待验（remote 是否认派生 signal 是风险点）。未 commit/push/npm。

## 0.62.1 — T03 误锁修复与发布一致性（2026-12-19）

- **T03 误锁修复**：`INPUT_IDLE` 只在 `cuaExecInFlight > 0`（`cua_run_code` 真正执行中）才按用户输入置闩锁 + cancel；模型思考/等待中用户打字或移动鼠标不再锁死整个 turn。真正执行 CUA 时 pre-execute 的 600ms 静默门（最多等 1.2s，超时拒绝并锁）保留。新用户消息清旧锁时同时清掉圆团“先等你忙完”状态。`tests/test_interrupt_wiring.mjs` 已改（思考中不误锁 → CUA 进行中闩锁/cancel → 拒绝/解锁 → 全停仍锁）；`npm test` 45/45 通过。
- **发布一致性**：新增 `scripts/verify-release-match.mjs`（`npm run verify:local`）把 `npm pack` 的 tarball 与本地插件逐文件比对；允许的差异只有本地包名/private/scripts、cordis 的 `@local/screen-act` 名称、repo-only LICENSE。`prepublishOnly` 现在是 build → test → verify，发布包与本机版本不一致时直接拦下；用旧 0.62.0 tarball 对照本地验证了会报出差异。README.dev / CONTRIBUTING 的发布步骤同步更新。
- 0.62.1 是本地 0.62.0 之后的修复版：0.62.0 发布后本地 T03 修改没有同步版本号，导致朋友安装的 0.62.0 与本机「0.62.0」不是同一份代码；发版流程加校验收口。审美 A 的剩余验收尚未完成，不因此宣称 A 部分完成。

## 0.62.0 — 状态光效、圆团互动与稳定化合集（2026-12-19）

首个把 0.61.2 之后本地工作合入公开发行的版本。主要变化：

- **状态光效**：贴屏幕内缘的细窗框（1–3px 实线 + 窄柔晕）；按本地 OCR / 原生看图 / 提示 / 接管警示 / 等待授权切换颜色，保留主题、呼吸、约 240ms 过渡和 reduced-motion；不再有流动彗头和星尘。
- **圆团与轻互动**：六位形象、六套主打色 + 自选色、唯一樱花猫爪；表情丰富度标准/安静，v2 眨眼过场、情绪符号与猪团翅膀；悬停上浮与朝向倾斜、拖动惯性、长按 1 秒临时安静；大小范围 70–180（数字输入）。
- **气泡与抽屉**：气泡材质统一到状态/说话气泡，支持 DSH 原生深色/浅色与“深度求索中”思考气泡；消息操作改为悬停/键盘才出现的 ghost 按钮，审批/排队卡样式与点击目标统一，排队显示等待点；回到底部、权限同步与实时更新增强。
- **本地引擎与稳定性**：变化区增量 OCR（仅小变化，可回退全屏）；T01 轨迹/评测、T03 本轮闩锁/全停与 trace、T05 后台完成回执；诊断包预览、脱敏、错误分类、heartbeat；T03 采样默认只在内存（显式设置 `SCREEN_ACT_T03_TRACE` 才落盘）；`LookGlowForm` 关闭/释放时停 30ms 定时器并有异常兜底。
- **文档**：README / DETAIL / README.dev / locale 与当前源码对账；旧口径只留历史，不再当现状。

验证：`npm test` 45/45；`node scripts/check-syntax.mjs` 61 files, 0 failed。边界：T03 的 300ms 端到端目标未达（DSH stopGraceMs=3000，不改）；T04/T06/T07 未开始、语音 V1–V6 暂停；A1–A9 只完成部分实机验收。

- B10 圆团轻互动：长按左键1s切换临时安静（仅内存，不写配置，气泡提示，再长按恢复）；悬停增加约5px 上浮（quiet/reduceMotion停用）；拖动松手按释放速度×0.55 ±900px/s、0.08s衰减滑行并保存最终位置。overlay-d9522099035a.exe。
- B4 表情丰富度设置：新增 moodRichness=standard|quiet（默认 standard），设置 → 小助手的形象 → 表情丰富度；quiet 档关闭 v2 眨眼、猪团翅膀、落地回弹、呼吸与心情微动，但保留表情本身与状态提示；reduceMotion 仍最高优先。C# Overlay richMood 统一守卫，CONFIG richness 传递。client 273127 chars，overlay-eb9121a9e3c3.exe（后续光效版本含此设置）。
- 气泡材质新增 DSH 原生（深色底 #1E2026、文字/描边 #819BD9、悬停/说话/状态统一走 DSH 样式；busy 的鲸尾和深色保持不变）；云白标为「云白 · 软气泡（默认）」/樱花改称樱花软糖。修复选择 DSH 后悬停仍显示旧奶白气泡（此前 DSH 风格只绑定 dshthink busy）。index 校验含 dsh、UI 选项与 BubbleFill/Border/Ink 三处同步。overlay-6cda375fd818.exe，npm test 45/45。
- DSH 原生「深度求索中」专属思考气泡：busy 的 iconKey 用 dshthink，深灰底 #1E2026、文字/鲸尾 #819BD9（取自官方 DSH 思考截图主色），鲸尾线稿 1.6s 轻微上下+±5°；不显示官方用时；其余情绪气泡和主题不变。overlay-6e1617be10cf.exe。

### 2026-12-19 · v2 动效与气泡样式收尾
- B14 情绪符号：Fluent Emoji 3D（灯泡/双感叹号/音符/红心）接入 overlay，按 3 帧入场（210–370ms），thinking 常驻，surprised 1.4s/冷却5s，happy 1.8s/冷却8s，grateful 1.6s/冷却6s；触发 turn/start→thinking、turn/end completed→happy / error→surprised、用户消息致谢/夸夸→grateful。情绪符号在右上角，气泡显示时上移22px让位。
- B4 动效定版：v2 三形象待机眨眼 8 段约 375ms / 每 12s；猪团三层羽翼每 8s 扇一次、4 帧×150ms；happy ±1.8% @3.75，thinking 不缩放不呼吸，grateful 慢晃，surprised 420ms 单次弹；reduceMotion 关动效。
- 调色：v2 softTint 加 warm>0 门槛，避免蓝色翅膀被跟着染色（JS canvas 与 C# overlay 同步）；设置 COMPANION_PREVIEWS.pig 用去星后的当前 SVG 重新生成 6 配色预览。
- 气泡：云白改为暖奶白底 #FCF4（C# RGB 252,244）、棕描边、圆角 26、内边距 18/12、双层柔影，尾巴收窄拉长；保留 160ms 入场、情绪符号让位。
- 文案：思考忙碌气泡「正在处理…」→「深度求索中…」。

### 0.62.0 开发记录（2026-12-18）— T01 评测底座 + T02 变化区增量 OCR + T03 本轮接管/全停闩锁
- **T01 统一评测/轨迹观测**：新增 `bench/e2e/{stats,session-log,micro,delta-ab,report}.mjs`、`tasks.json`、`README.md`。
  - `stats.mjs`：nearest-rank p50/p95，`summarizeRuns` 成功率只算 boolean（null 不参与），缺失不补 0。`tests/test_bench_stats.mjs`。
  - `session-log.mjs`：读 DSH `session.v4.jsonl(.zstd)` 的 turn/start、user/message、assistant/message(usage)、tool/call、tool/result、turn/end → 每 turn 的 `durationMs/firstFeedbackMs/firstCuaCallMs/modelCalls/toolCalls/cuaCalls/token/toolErrors/imageBlocks/Bytes/outcome`；推不出的 `success/firstActionMs/verifiedMs/retries` 写 null。真实会话日志解析器冒烟。
  - 微基准（30 次/case，每次复制新路径绕缓存，真 OCR，关键标签全中）：conversation-2560 p50 **2103ms** / p95 **2750ms**；model-dialog-2560 p50 **1899ms** / p95 **2383ms**；60/60 关键标签命中。原始 JSONL 在 `bench/e2e/results/`，说明见 `docs/BENCHMARK.md`。
  - `tasks.json` 是端到端任务设计（10 个场景 + 独立判据）；**真实模型 runner 与独立校验器还没完成**，不能报任务成功率。
  - **轨迹管线样例（n=1，不算基准）**：subagent 写文件 `BENCH-OK-424` → 读回 → 汇报；Node 读文件字节独立判 success=true；`deriveTurns` 得到 durationMs 5661、firstFeedbackMs 2357、modelCalls 4、toolCalls 3、inputTokens 30369、outputTokens 566、cacheReadTokens 112448、toolErrors 0。记录在 `bench/e2e/results/t01-sample-trial.jsonl`。`session-log.mjs` 补认 subagent 的 `source.kind='agent-message'`（原来只认 `user`），有对应单测。
  - **runner 尾端**：新增 `bench/e2e/record-from-session.mjs`：session 日志的某个 turn + 外部校验判定 → 可进 stats 的 run 记录。`--success true/false` 必须同时给 `--verified-by`（否则抛错）；`--verified-ms/--first-action-ms/--retries` 由校验器给。单测 `buildTrialRecord`。
  - **e2e runner 入口调研**：`dsh --profile headless --json "<task>"`（`@deepseek-ai/dsh/lib/bin.js`）支持 `--json`、`--session-id`、`--permission-mode`、`--approval-policy`、`--add-dir`；仅验证了 `--help` 输出，未实施正式 runner。
  - **T01 headless e2e runner 初版（2026-12-18）**：新增 `bench/e2e/runner.mjs` + `tasks.runner.json`（3 个可自动化任务：`file-write-marker` 文件字节校验、`file-read-answer` 答案含码校验、`screen-look-target` 用 runner 自己 OCR 出参考坐标比对答案）。隔离临时 DSH_HOME 的 headless profile（模型 provider 复制 + web-app cua.patch 的 insert + screen-act link 安装）跑通真实模型。`--runs 3`：9/9 success；duration p50/p95：file-write 4986/6461ms、file-read 1881/2602ms、screen-look-target 4270/4833ms；sample 的 modelCalls 2–3、inputTokens 约 640–1026/task。没有改真实 DSH 配置；临时 profile 的凭据副本已删（key 只进进程环境）。桌面 10 场景 fixture/校验器、20 次/任务、内存/CPU 采样仍未做。
  - **第 4 个任务 `winform-read-code`**：新增 `bench/e2e/fixtures/winform-fixture.ps1`（WinForms 窗口 + 随机 `CODE` 标签 + `CONFIRM` 按钮），runner 支持 `fixture` 子进程启动/ready 文件等待/收尾 kill，verify 支持 `all`（`answerIncludes {{CODE}}` 且 `fileAbsent result.txt`）。n=1 通过但耗时 37927ms、modelCalls 12、toolCalls 11、toolErrors 2、inputTokens 12163、outputTokens 4192 —— 说明 cua 找 PowerShell 窗口不顺，最后靠 PowerShell UIA 读控件文本；只是桌面类任务初样。证据 `bench/e2e/results/e2e-runner-winform-n1.jsonl`。
  - **进程采样**：runner 的 `runHeadless` 每 500ms 用 `Get-Process -Id <pid>` 采样 root WorkingSet 与 CPU 秒，记入 `peakWorkingSetMb` / `cpuSeconds`（只根进程，不含子进程）。`stats.mjs` 的 RUN_METRICS 加 `cpuSeconds`。样例 file-write n=1：peak 305MB、cpu 1.98s/2645ms 跑。
  - **第 5 个任务 `winform-click-confirm`（失败记录）**：同一 WinForms fixture，要求点 CONFIRM，verify `fileContains result.txt clicked`。n=1 success=false（模型：电脑操控接口没能找到并接入该窗口），duration 108382ms、modelCalls 32、toolCalls 31、toolErrors 3、input 18270、output 12976、cacheRead 823232。cua 对 PowerShell 宿主窗口的接入是 blocker；失败被独立校验器如实记录。证据 `bench/e2e/results/e2e-runner-winform-click-n1.jsonl`。
  - **第 6 个任务 `exefixture-read-code` + 授权 blocker 确认**：把 WinForms fixture 写成 C#（`bench/e2e/fixtures/winform-fixture.cs`）用 .NET Framework csc 编成 6KB 的 `winform-fixture.exe`，runner 的 fixture 支持 `exe` 直启。n=1 read 通过（24447ms、10 modelCalls、9 toolCalls、2 toolErrors、input 8208、output 2866、cacheRead 198464）。但读 tool/result 发现 cua 的 `getApp` 应用接入要走 `userQuestions.ask` 让用户同意，headless 没 answerer → `ToolCallError: no user-questions answerer accepted the request`。要跑桌面点击类任务需给隔离 headless 加测试用应答器或预写 CuaPermissionStore 的 always grant（本轮未做）。
  - **测试用 headless 授权应答器**：新增 `bench/e2e/headless-approver/`（@local 包，只对 `cua-app-access` / `cua-system-input` 的 approval 问题回 `intent.approve`，其余 `next()`，不写持久授权；只装进隔离的临时 `DSH_E2E_HOME` profile，没装真实 profile）。重跑 `winform-click-confirm`：toolErrors 3→0（授权报错消失），但仍 success=false——模型说「目标窗口始终未显示为可见窗口，因此无法点击 CONFIRM；窗口随后关闭」，duration 181009ms、modelCalls 36、toolCalls 35、input 44313、output 16178、cacheRead 1479232。新 blocker：cua 视窗枚举看不到 WinForms 窗口。证据 `bench/e2e/results/e2e-runner-winform-click-approver-n1.jsonl`。
  - **第 7 个任务 `exefixture-click-confirm`（通过，n=1）**：同一 prompt/verify 但 fixture 换成独立 `winform-fixture.exe`，在带测试应答器的隔离 profile 下 success=true：duration 12261ms、modelCalls 7、toolCalls 6、toolErrors 0、inputTokens 6838、outputTokens 509、cacheReadTokens 130816。确认点击链路能通；PowerShell 宿主窗口那次确实是 cua 看不到窗口。证据 `bench/e2e/results/e2e-runner-exefixture-click-n1.jsonl`。
  - **第 8 个任务 `exefixture-fill-field`（通过，n=1）**：C# fixture 加 `TextBox` + `SUBMIT`（点击写 `text:<输入>`），prompt 填 `ZX-902` 后提交，verify `fileContains result.txt text:ZX-902`。success 1/1：duration 10275ms、firstFeedback 735ms、modelCalls 6、toolCalls 5、toolErrors 0、inputTokens 9361、outputTokens 697、cacheReadTokens 114048。证据 `bench/e2e/results/e2e-runner-exefixture-fill-n1.jsonl`。
  - **exe-fixture n=3 基线**：三条 exefixture 任务各 3 次，9/9 success、toolErrors 0。duration p50/p95：read 6182/10796ms、click 12422/12966ms、fill 11352/18476ms。证据 `bench/e2e/results/e2e-runner-exefixture-n3.jsonl`。
  - **第 9/10 个任务（各 n=1，通过）**：`exefixture-two-step`（CONFIRM→DONE 后填 STEP-42 点 SUBMIT，verify 含 clicked+text:STEP-42；duration 12584ms、8 modelCalls、7 toolCalls、0 errors、input 7846、output 794）与 `exefixture-close-dialog`（fixture 新增 CLOSE 按钮写 closed 后 Close；duration 8472ms、7 modelCalls、6 toolCalls、0 errors、input 6454、output 652）。
  - **exefixture n=20 正式基线**：`--task exefixture-read-code,exefixture-click-confirm,exefixture-fill-field --runs 20` → 60/60 success。duration p50/p95：read 6699/10708、click 8551/12907、fill 11308/14807；modelCalls p50 6/p95 8；60 次中 1 次 toolError（read 组，重试后成功）。原始 `bench/e2e/results/e2e-runner-exefixture-n20.jsonl`。
  - **two-step/close n=20 基线**：`--task exefixture-two-step,exefixture-close-dialog --runs 20` → 40/40 success、toolErrors 0。duration p50/p95：two-step 12897/17144ms、close 9212/11575ms。原始 `bench/e2e/results/e2e-runner-exefixture-two-close-n20.jsonl`。至此 5 条 exefixture 任务都有 n=20（100 条 trial）。
  - **file/screen 小任务 n=20 基线**：`--task file-write-marker,file-read-answer,screen-look-target --runs 20` → 60/60 success。duration p50/p95：file-write 4509/6640、file-read 1570/2072、screen-look 4985/7585；toolErrors mean 0.133（file-write 组 20 次里 8 次报错后重试成功）。原始 `bench/e2e/results/e2e-runner-small-n20.jsonl`。至此 8/10 个自动化任务有 n=20 基线（160 条 trial）；PowerShell 宿主窗口的 2 个任务未跑 20，由 exefixture 的 read/click 替代。
  - **第 11 个任务 `exefixture-copy-across-windows`（跨窗口复制，n=1 通过）**：runner 支持 `fixtures` 数组多 fixture；C# fixture 加 `-Left/-Top` 摆位；两窗口 A(x=120)/B(x=980) 同时显示，把 A 的 CODE 填入 B 输入框并点 SUBMIT，verify B 的 result 含 `text:<CODE>`。success 1/1，duration 20984ms、10 modelCalls、9 toolCalls、3 toolErrors、input 12425、output 1998、cacheRead 209600。证据 `bench/e2e/results/e2e-runner-exefixture-copy-n1.jsonl`。
  - **T02 多场景 A/B `delta-scenarios.mjs`**（n=3/场景/模式）：7 个合成场景。`mergeSameBaselineLines()` 把区域 OCR 被切成 `DELTA`/`789` 的行合回一行；另把增量面积阈值从 0.30 收到 `INCREMENTAL_MAX_AREA_RATIO = 0.02`（dialog areaRatio 0.05、cover-line 0.022 现在回退全屏）。修后 add-text-bl 两种计数一致；add-text-tr/multi-two 的 removed 仍不一致（n=30 更正）；增量只在 add-text-bl 865ms(off 1875)、add-text-tr 826(1893)、multi-two 1551(1932) 生效；dialog 1776/1782、cover-line 1788/1862、cursor-dot 133/136、half-change 1609/1590 都回退/同路径。证据 `bench/e2e/results/delta-scenarios-n3.jsonl`。测试改用 2560 conversation 图；`npm test` 33/33。
  - **第 12 个任务 `file-rename-fixture`（n=1 通过）**：RUN_DIR 里 `fixture-a.txt` → `bench-renamed.txt`，verify 新文件内容含 rename-me-QX-88 且旧文件不在。success 1/1：duration 4792ms、modelCalls 3、toolCalls 2、toolErrors 0、input 1128、output 559、cacheRead 45952。证据 `bench/e2e/results/e2e-runner-file-rename-n1.jsonl`。
  - **全部有效任务 n=20**：two PowerShell 宿主窗口任务标 `deprecated:true`（默认跳过，被 exefixture 替代）；copy/rename 补 n=20：`--task exefixture-copy-across-windows,file-rename-fixture --runs 20` → 40/40 success。duration p50/p95：copy 14222/17691ms、rename 3697/5648ms；toolErrors mean 0.2 / 0。至此 10 个有效自动化任务都有 n=20（总计 200 条 n=20 trial）。原始 `bench/e2e/results/e2e-runner-copy-rename-n20.jsonl`。
  - **全进程树采样**：`runHeadless` 每 1000ms 用 CIM `Win32_Process` 按 ParentProcessId 从子进程 pid 递归求和（root+后代）WorkingSetSize 与 Kernel/UserModeTime → 新字段 `peakTreeWorkingSetMb`/`treeCpuSeconds`；stats 加这两项。样例 exefixture-click-confirm n=1：root 321MB/2.45s vs 整树 1357MB/4.25s（根进程会严重低估）；file-write n=1 root≈树。之前 n=20 的 tree 字段为 null（跑得早，没重跑）。
  - **T02 n=30 正式 A/B**：3 个增量场景各 30 次：add-text-bl off 1839/1880 → on 815/867ms；add-text-tr 1939/2571 → 807/1184；multi-two 1992/2200 → 1616/1779。回看发现 add-text-tr/multi-two 的 removed 计数仍不一致（off 2/4 vs on 1/2），之前只核了 added；「结果完全等价」仍未过。证据 `bench/e2e/results/delta-scenarios-active-n30.jsonl`。
  - **retries 指标**：`session-log.mjs` 定义重试＝同一 turn 中 isError 之后再次发出同名+同 arguments 的 tool/call；回填 228 条 trial。`stats.mjs` 加语音计时占位字段（全 null=未测量）。`npm test` 34/34。
- **T02 变化区增量 OCR**：`lib/ocr.mjs` 新增 `buildIncrementalRegions()`、`tryIncrementalDelta()`；`lookDelta(key)` 在「小变化」时只 OCR 变化区并把没受影响的旧行拼回来。
  - 条件：同尺寸、非 scene-cut、区域数 ≤24、面积比 ≤0.30；与变化区相交的旧行整行纳入；区域 OCR 读不到字/抛错/面积过大 → 自动回退整屏旧路径。默认开，`SCREEN_ACT_OCR_INCREMENTAL=0` 可关。
  - A/B（conversation-2560 左下叠加 DELTA 789，n=6 每模式，只计第二次 lookDelta）：旧 p50 2753/p95 2861ms → 新 p50 **1146**/p95 **1169ms**（58.4% / 40.9%）；added/changed/removed 结果一致。只证明该合成小变化样本，不是整项任务加速；`targets`/`query` 路径未改。
  - 测试：`tests/test_ocr_incremental.mjs`（小变化走增量 + 环境变量回退）。
- **T03 本轮接管/全停闩锁**：新增 `lib/interrupt-gate.mjs`（每会话 Map 的闩锁 + 当前 turn 跟踪，纯逻辑可单测）。`index.js`：session/event 记 turn；`INPUT_IDLE` 在 cua 正在执行且用户 600ms 内动过键鼠 → 置 `user-input` 闩锁并取消 owner 本轮；`stopFromOverlay` 在 cancel 前置 `stop` 闩锁；`tools/pre-execute` 遇到已闩锁会话直接拒绝 `cua_run_code`，原 1.2s 等待超时也置锁；`tools/execute` 统计执行中的 cua 数。
  - 源码核对（DSH 0.3.0-rc.4 asar）：`dsh-ptc-runtime-node/lib/index.js` 的 evaluation abort → terminate（约 1161–1220 行）；`dsh-tool-registry-ptc/lib/index.js` 的 runController/runOver 在 515+ 行；`dsh-cua/lib/index.js` 870+ 行有 abort 后 releaseAfter。
  - **真机探针（1 次，只读、只写本地日志）**：`screen_act_background` 起后台 cua_run_code 每 250ms 写日志 → `screen_act_background cancel` → 后台 tool/result `execution canceled`，turn/end `aborted`；取消→abort **3048ms**，取消→最后日志 **2940ms**，之后 8s 日志停增（46 行）。**取消成立但 ~3s 延迟，T03 的 300ms 目标未达**（需要 DSH/PTC 侧改进；具体数据在 `docs/BENCHMARK.md`、`bench/e2e/results/t03-cancel-probe.json`）。owner 轮次 INPUT_IDLE 闩锁路径仍只有单测，未实机跑 20 次。
  - 3 秒延迟定位：DSH `dsh-ptc-runtime-node` 默认 `stopGraceMs: 3000`（lib/index.js:82–83），`interruptEvaluation` 先等 `stopGraceMs` 再 terminate（1266–1287、1215–1220）；不查 AbortSignal 的普通 JS 循环会吃满 3s（实测 3048ms 对上）。没改 DSH 配置。**真实键鼠驱动的 owner 轮次 20 次验收仍未做**；owner 的闩锁+取消接线段已有假 ctx 接线测试。
  - **owner 注入键负对照**：在 owner 自己这一轮跑 30s `cua_run_code` 循环，同时 PowerShell `keybd_event(VK_F24)` 注入一次按键 → 循环照常跑完（122 行日志到 done，没有取消）。因为 `lib/overlay/Overlay.cs:1756-1784` 的钩子只统计非注入输入（`(info.flags & 0x3)==0`），注入键被过滤、`INPUT_IDLE` 的 idle 一直很大 → `v<600` 不成立。结论：合成注入不能代替真实用户输入；真实键鼠验收仍需人工。证据 `bench/e2e/results/t03-owner-inject-probe.json`。
  - **owner 真实键鼠验收（1 次，通过）**：用户按指示在 owner 本轮 60s `cua_run_code` 写日志循环中用真实鼠标/键盘动了一下 → tool/result `execution canceled`、turn/end `aborted (user)`；call→abort 3710ms、最后 tick→abort 90ms、无 done 行。验证了 `INPUT_IDLE<600 → 闩锁 → cancel` 的真实路径（1 次）。准确输入时刻未记录，不能算输入→停止延迟；20 次验收仍未做。证据 `bench/e2e/results/t03-owner-real-input-probe.json`。
  - **用户决定（T03 300ms）**：选 B —— 不改 DSH `stopGraceMs`，300ms 目标记为未达；不做改配置实验。
  - 测试：`tests/test_interrupt_gate.mjs`（纯状态机）+ `tests/test_interrupt_wiring.mjs`（假 ctx 调真实 `apply()`，驱动 session/event、tools/execute、INPUT_IDLE、tools/pre-execute、stopFromOverlay 的接线：cua 在途才取消、只取消一次、闩锁拒绝、新用户消息解锁、全停置锁）。`npm test` **33/33**；`node scripts/check-syntax.mjs` 55 文件 0 失败。
  - 本轮**没有** commit / push / 发版；版本号仍 0.61.2。

## 0.61.2 — rc.4 回归记录 + 语音状态文案单测 + CI DSH 加载冒烟
- **A**：COMPAT 补本机 **DSH 0.3.0-rc.4** 升级后的实测：selfcheck 全过；真实回归 screen_look 75 行 / 2751ms、targets 2/2、screen_hud(status/say/hint) 成功、设置 → 小助手设置正常打开（语音组件 v1 已安装）、CUA 截图可用。另记干净环境：临时 DSH_HOME + 全新 web profile 从 npm 装 0.61.1 → setup → selfcheck ok:true（6 项 warn 预期）。
- **D**：rc.4 语音冒烟——speak / stop 正常；listen-test 5s 静音 → 没听到说话（VAD 正常）；selftest 本地 TTS→ASR 文本一致（1672ms）；测完把语音开关关回。
- **E1**：新 `client.src/25-voice-kws-text.js` 纯函数 `voiceKwsStatusText(vk, error)`，40-settings.js 改调用它；新增 `tests/test_voice_status_text.mjs`（4 条：下载中优先于已安装、已安装带 lastError 等）→ `npm test` 21/21。
- **E2**：新增 `scripts/dsh-smoke.mjs`（临时 DSH_HOME + 全新 web profile：装指定 DSH 版本 → add 本仓库 → dump-config → 起 web → `/screen-act/sessions` 200 + selfcheck）；workflow 新增 `dsh-smoke` job（matrix 0.3.0-rc.2 / 0.3.0-rc.4）→ 本地两端 smoke PASS。
- **补充**：`tests/test_diag_zip.mjs`（zipStore 结构 / CRC32 单测）→ `npm test` 22/22；README 的 CLI 安装说明补 pnpm allowBuilds / bundle 启用；README.dev 的 NOTICE 旧链修复；CI 的 dsh-smoke 补 pnpm + repo 依赖安装与路由轮询（CI 前两次失败已修）。
- 已发布：npm latest 0.61.2（212 files）· GitHub tag v0.61.2 · Release notes。CI 全绿（test + dsh-smoke rc.2 / rc.4）。

## 0.61.1 — 修复：已安装语音组件时点「重新下载」看不到进度 / 失败被隐藏
- client.src/40-settings.js：语音组件状态行把「下载中」判断排在「已安装」之前（原先已安装优先 → 重新下载时文字还是「已安装」，按钮禁用，看不到百分比）。
- 已安装 + 上次失败时，状态行也显示「· 上次下载失败：…」（原先被「已安装」分支盖住）。
- 由 UI 实测发现。
- 已发布：npm latest 0.61.1（212 files）· GitHub tag v0.61.1 · Release notes。

## 0.61.0 — 语音组件可校验可重下 + 字体子集化（12.1 → 5.85MB）
- **语音下载加固（建议 1）**：
  - `VOICE_KWS_ASSET` 清单：version 1 / bytes 22,680,321 / sha256 `845e60d4…` / 独立 URL；下载后按字节数 + SHA-256 校验，不过关就删掉半截 zip 并重试一次（最多 2 次）。
  - `SCREEN_ACT_VOICE_KWS_URL` 可覆盖地址（镜像/内网）；解压先进临时目录，成功后再替换到 `%LOCALAPPDATA%\screen-act\voice-kws`，失败清理临时目录与 zip。
  - `tar` 不存在（Win10 1803 之前）→ 用 PowerShell 的 `.NET ZipFile` 回退（不用 Expand-Archive：从 Node spawn 的 powershell 加载不了该模块）。
  - 状态：`voiceKwsState()` → `/screen-act/voice-kws` 路由；`screen_act_check` 新增「语音组件」项；诊断包 `voiceKws` 字段 + README.txt 一行；设置 → 语音 增加状态行与「重新下载」按钮（下载中每 800ms 刷新进度）；错误进 recentErrors。
  - **语音资产解耦（建议 4）**：独立 `voice-kws-v1` Release（prerelease，只放资产，不是插件版）；URL 不再绑 v0.59.0；zip 内新增 `voice-kws/voice-kws.json`（version 1）。
- **MiSans 字体子集化（建议 2）**：`MiSans-Medium.ttf` 7.51MB → 1.60MB（GB2312 全量 + ASCII/Latin-1 + 常用标点/fullwidth）；`scripts/subset-font.py` 可重生成（需 fonttools）；GDI+ PrivateFontCollection 画中文/英文验证通过。npm pack：211 files / 压缩 3.46MB / 解包 5.85MB（0.60 是 237 / 7.66 / 12.1）。
- **包内小清理（建议 5）**：`files` 的 `scripts` 只留 build-client / check-syntax / warm-ocr，20 个 build-* 素材脚本不再进 npm；README 故障表补「语音一直下不下来」+ COMPAT 链接；修 `lib/voice/kws` 旧链接。
- **文档（建议 3/6）**：新增 `docs/COMPAT.md`（本机 Win11 26200 / 单屏 2560×1600 @150% 实测；Win10、双屏、混合缩放明确未测）；CONTRIBUTING 加发版节奏（1–2 周一版、小修累积）。
- 测试：新增 `tests/test_voice_manifest.mjs`（manifest + 校验函数）→ npm test 17/17。
- 已发布：npm latest 0.61.0（212 files）· GitHub tag v0.61.0 · Release notes。

## 0.60.0 — 下一阶段规划 1-9：发布门禁 / CI / 协议与 schema 测试 / 语音按需 / 瘦身
- **0.59.0 收尾**：打 tag v0.59.0 + GitHub Release（0.56–0.59 用户视角 notes）；CHANGELOG 的「仅本地未发布」已改。
- **2 发布门**：`prepublishOnly = npm run build:client && npm test`；新增 `tests/test_client_build.mjs`（client.src 拼回逐字节 == client.js）。
- **3 CI**：`.github/workflows/test.yml`（windows-latest / Node 24 / pnpm 11 / 缓存&预热 OCR 模型 / `SCREEN_ACT_REQUIRE_OCR_MODEL=1` 缺模型直接 fail / `node scripts/check-syntax.mjs` / pnpm test）。
- **4 两条测试**：HELLO 解析抽成纯函数 `parseOverlayHello`/`checkOverlayHandshake`（`tests/test_overlay_protocol.mjs`）；`tests/test_config_schema.mjs` 遍历 Config.dict 35 字段断言都有默认值 + 关键字段 voiceEnabled=false / companionScale=1。
- **5 语音 45MB 按需下载**：`lib/voice/kws` → 顶层 `voice-kws/`（不在 npm files）；index.js 去掉顶层 import 改 `loadVoiceKwsModules()`（动态 import）；`ensureVoiceKws()` 首次 voiceEnabled 或实时唤醒时从 GitHub Release 资产 `voice-kws-v1.zip`（21.6MB）下载到 `%LOCALAPPDATA%\screen-act\voice-kws`（进度 status、失败提示；`SCREEN_ACT_VOICE_KWS_DIR` 可离线覆盖）；解压用 Windows 自带 tar。
- **6 files 精简**：去 tests、client.src（README.dev/docs 保留，避免 npm 页面死链）。npm pack --dry-run：**236 files / 7.66MB / 12.1MB unpacked**（原 364 / 30MB / 59.9MB）。
- **8 文档与规范**：`CONTRIBUTING.md`、`.github/ISSUE_TEMPLATE/bug_report.yml`（系统版本 / DPI 与显示器 / 诊断包 / 复现步骤）、`scripts/check-syntax.mjs`（46 文件通过）；设置页语音区标「实验功能 · 默认关闭」。
- **9 可选三项**：预览图 64 张 PNG→WebP（276KB→139KB，client.js 431KB→248KB）；OCR 低置信度时圆团轻气泡「这次没看清，换一种方式补看～」（5s 节流）；OCR 快照加宽松耗时门槛 15s（SCREEN_ACT_OCR_MAX_MS 可覆盖）。
- 验证：npm test 15/15；check-syntax 46 文件 0 失败；重载 screen_act_check 全过；npm pack 不含 voice-kws/tests/client.src。
- 已发布：npm latest 0.60.0（237 files）· GitHub tag v0.60.0 · Release notes。CI 15/15 pass, 0 skipped。
## 0.59.0 — 最后一批：README 分两版 + 源文件按职责拆分
- **11 README 分两版**：README.md → 给朋友的一页版（三步安装、怎么说、四种常见故障：热键冲突/截图空白/圆团不显示/模型下载失败、诊断包、开发者版链接）；原详细 README → README.dev.md 开发者版（架构、原理、全功能、边界）。package.json files 加 README.dev.md 与 tests。
- **10 按职责拆大文件**：
  - C#：Overlay.cs 162KB → 主 Overlay.cs + Native.cs / LookGlowForm.cs / InputBar.cs / ActionStrip.cs（5 个顶层类各一个文件）；overlay.mjs ensureBuilt 改为编译目录下所有 .cs，hash 覆盖全部源码。
  - client.js → client.src/ 五个部件（00-head / 10-previews / 20-state / 30-styles / 40-settings）+ scripts/build-client.mjs（npm run build:client）拼回；验证重建结果与拆分前逐字节一致。
  - index.js → lib/diag-zip.mjs（ZIP 写入器）+ lib/descriptions.mjs（screen_look 工具说明），index.js 改 import。
- 过程事故与恢复：重构 index.js 时切片写错丢尾部、无备份 → 用截断前半（含 0.56–0.58 改动）+ 0.55.5 开源副本尾部重建并重放尾部修改；重建后 import/自检/诊断导出/测试均通过。
- 验证：npm test 8/8；ensureBuilt 编译通过（overlay-c514d8386e62.exe）；重载 screen_act_check 全过；版本 0.59.0 已发布（npm latest + GitHub tag v0.59.0 + Release）。
## 0.58.0 — 第三批：overlay 崩溃自愈 + 行协议版本握手
- **06 overlay 子进程异常退出自愈**：startOverlay 新增 onExit 回调（只有真正意外退出才触发，主动 stop 不算）；index.js 加 scheduleOverlayRestart：退避 1s → 5s → 30s，最多 3 次，成功清零并发 STATUS ok「圆团已自动恢复」；3 次都失败就停手，setOverlayLastError('overlay 连续 3 次自动重启仍失败：…') + 记 error log（screen_act_check 看得到）；dispose 清定时器。重启后 ensureAutoOverlay 会 applyOverlayConfig(true)+startAutoStatus 重放配色/开关等状态，位置由 Overlay 自己的保存文件恢复。
- **08 overlay 行协议版本握手**：Overlay.cs 加 PROTOCOL_VERSION=1；OnShown 启动先输出 HELLO 1 再 READY；overlay.mjs startOverlay 解析 HELLO 校验，不匹配或没有 HELLO → kill + reject 明确错误（旧 exe 残留/版本不一致），不会静默「圆团不动了」。以后改协议两边同时 +1。
- 验证：重载后新 exe overlay-7ca26a594633 启动成功（HELLO 握手通过）；Stop-Process 强杀 pid 22656 → 约 1s 后自动新建 pid 33192（同 exe）；screen_act_check 全过。
## 0.57.0 — 第二批：OCR 模型部署期预下载 / DWM+DPI 坐标换算 / 最小测试集
- **02 预下载 OCR 模型**：lib/ocr.mjs warmOcrModels()：部署阶段用 rapidocr-node downloadModels 下载（约 31.8MB ModelScope，缓存 LOCALAPPDATA/rapidocr-node/models/v3.10.0）；每 400ms 按目录大小报进度；失败自动重试 1 次；支持 RAPIDOCR_MODEL_DIR 离线目录。runSetup 新增进度状态 + /screen-act/setup-progress 路由；client 部署时轮询显示「正在下载 OCR 模型… 42%」。自检在模型未下载时不再偷偷触发下载，提示去点一键部署。
- **07 坐标换算**：uia.ps1 输出 hwnd；lib/winmetrics.ps1 调 DwmGetWindowAttribute(DWMWA_EXTENDED_FRAME_BOUNDS=9)+GetDpiForWindow；shotToScreen 用真实 frameRect + DPI 与截图尺寸算 scale；取不到时回退旧 11px 启发式。纯计算抽为 shotPointToScreen()。实测 DSH 窗口：UIA [-11,-11,2582,1550] → DWM [0,0,2560,1528] dpi144。
- **09 最小测试集**：tests/test_coords.mjs（1:1、150% DPI、窗口偏移、2x、legacy fallback 5 个）+ tests/test_ocr_snapshot.mjs（900×220 / 1350×330 合成截图，SCREEN/123 ±3px，等比缩放）+ node --test 通过 8/8；package.json scripts.test。
- 其余：README/DETAIL 同步。仅本地，未发布。
## 0.56.0 — 第一批稳定化：语音默认关 / 自动自检 / 诊断包 / 依赖检查
- **01 语音总开关默认关闭**：voiceEnabled 三处默认值一起改为 false（Config schema、readUiConfig fallback、client DEFAULTS）。想用语音去设置里手动打开。
- **05 启动依赖检查**：overlay.mjs 新增 checkRuntimeDeps()（.NET Framework csc + WebView2 Runtime 注册表/安装目录）与 overlayStatus().lastError；自检新增「圆团运行依赖」项，缺了给下载地址和下一步；overlay/OCR 失败文案也补了下一步。
- **04 安装后自动自检**：每个版本首次启用 3 秒后自动 runSelfCheck，写 %LOCALAPPDATA%\screen-act\auto-check.json（每版本一次）；有 fail 或可行动的 warn 就在圆团状态条提示。忽略「CUA 未知 / 拿不到模型路由」这类无法判断的伪警告。
- **03 一键导出诊断包**：设置页环境自检卡片底部「导出诊断包」→ /screen-act/diagnostics → 纯 Node ZIP 写到 下载\screen-act-diagnostics\screen-act-diag-时间.zip，内含 README.txt、diagnostics.json、overlay.log（如有）。包含版本、系统/显示器与 DPI、DSH 版本、overlay 状态与 lastError、依赖、自检、最近错误。不含截图与 OCR 文字；未新增依赖。
- 验证：zip 用 tar 读回 OK；diagnostics 显示 2560x1600 dpi=144；reload 后 screen_act_check 全过；auto-check marker 已写。仅本地，未同步。
## 0.55.5 — 简介去掉固定数量（0.55.4 的 npm 包是旧文案）
- 0.55.4 的 npm 包是上一次被中断的发布发出去的（仍写「六种造型、十套配色、六种表情」）。0.55.5 修正为「圆团有许多造型和配色，还有各种表情」，中英 locale 与 package description 同步；以后增减造型不用再改简介。
## 0.55.4 — 插件简介改为四色看屏光（并润色）
- locale/zh.json、locale/en.json、package.json 的短简介还写着「看屏光用三种颜色 / a three-colour look light」→ 改成**四色看屏光**（读屏 / 看图 / 指路 / 停下来等你），中英文与 package description 同步；并补上一句：猫爪只指路不点击，真正的点击与输入要配合 DSH 官方 CUA。措辞更顺，仍保持短。圆团不再写死「六种造型、十套配色、六种表情」，改成「有许多造型和配色、还有各种表情」，以后增减不用改简介。
- internal/COPY-GUIDE.md 里的旧简介同步更新。
## 0.55.3 — 大小改手动输入（撤销预览路由）+ 两个自检按钮统一奶白
- **按用户要求撤销 0.55.2 的预览路由**：删掉 /screen-act/scale-preview 端点、companionScalePreview、client 的 rAF 预览请求；不注册新的路由。
- 「小伙伴大小」由 range 滑块改为 **number 手动输入**：百分比 70–140（默认 100）；说明里写清上下限，输入合法值即保存，失焦/回车时夹到 70–140。保留本地 state 与单飞写入。
- **环境自检左「一键部署」**：品牌色填充在深色主题下发白不可读 → **与右边「重新检查」同款奶白卡片、同字体同色**；仍是左边部署（副文案「第一次用点这个…」）右边只读检查。
## 0.55.2 — 修 size 滑块 schema + 流光内边距 + 模型操作逻辑/场景/省 token 文档
- **滑块终于能保存的根因**：0.55.0/0.55.1 在 Config 的 z.object 里没有真正加进 companionScale（替换时缩进不匹配静默失败）。scope.set 被 host 校验拒绝 → resolve false 被吞，配置永远不写入（cordis.patch.yml 里也没有）。补上 `z.number().default(1).volatile()`；脚本审计 setField 的 31 个字段全部在 schema 内。
- **设置面板流光遮住顶部文字**：.sa-settings 的 padding 从 2px 0 26px → 20px 24px 26px，左上角 SCREEN-ACT / 小助手设置 / 副标题不再被流光压到。
- **工具描述（模型操作逻辑）**：screen_look 描述写清「什么时候自动亮什么光」：screen_look→本地 OCR 光；read_image/inspect→原生看图光；screen_hud hint/point→提示模式光；用户抢鼠标/抢操作→警示红；并补充 6 个和官方 CUA 搭配的场景（填表/登录、跨应用搬内容、文件管理、装软件改设置、处理弹窗、多步流程差分确认）。
- screen_hud.glow 新增 takeover mode（演示/测试用）。
- README/DETAIL：加「还能这样用」场景、「省 token 在哪」、看屏光自动触发表；README 增加角色分工、看→想→做→再看流程、适合/不适合与几条实在的不足和代价。
- **滑块快速来回拉有延迟**：setField 返回 Promise；滑块改单飞（single-flight）发送——上一次写入回来前只记最新值，回来后立刻发最新值，不再把中间值排队。
- **环境自检按钮再设计**：两个小 sa-btn 改成两张操作卡：左 品牌色「一键部署」+ 副文案「第一次用点这个 · 自动接入会话、拉起圆团、预热 OCR」；右 奶白卡「重新检查」+「平时排查 · 只读体检，不改设置」。
- **快速预览端点（跟手）**：（0.55.3 已按用户要求撤销，见下）新增 `GET /screen-act/scale-preview?v=`：host 设置 companionScalePreview 并立刻 applyOverlayConfig(true) 推 CONFIG csize（不等 DSH 配置保存往返）；client 拖动时用 requestAnimationFrame 每帧最多发一次预览；保存仍走单飞；settings 更新里保存值追上预览就清掉覆盖。
- **部署/自检讲清怎么让模型支持图像**：visionHelp 步骤改为精确的 设置 → 模型 → 展开该模型 → Input types 勾 Image（保留 Text）→ Apply；DeepSeek 写 inputModalities，pi-ai 写 input: [text, image]。runSetup 文本会输出这些步骤；screen_act_setup 描述同步；README/DETAIL 加「让模型支持图片」。

## 0.55.1 — 修小伙伴大小滑块拖不动
- 现象：设置页能看到「小伙伴大小」滑条，但拖不动、配置没写入（cordis.patch.yml 无 companionScale）。
- 根因：range 的 value 直接绑定 snapshot 的 companionScale（受控），拖动 onChange→scope.set 异步；snapshot 返回前 value 还是旧值，thumbnail 每一帧被 React 拉回原位。
- 修：本组件加 scaleUi 本地 state + ref；onChange 立即 setScaleUi(v) 并 setField，snapshot 更新只在输入框未聚焦时同步。
- **看屏光流光位置**：按用户最终选择挪到**整个「小助手设置」面板**的边框（根 section.sa-settings + sa-glowframe + gvars）；不再只在「看屏光配色」小框或「小助手的形象」卡片。四色依次流动不变。README/DETAIL 同步。关闭「看屏光」时，设置面板的流光也一起关闭。版本 0.55.1。
## 0.55.0 — 设置页大修 + 抢操作红色警示光 + 提示滑动涟漪

### 新增
- **抢操作红色看屏光**：用户抢鼠标/抢操作被让路（announceUserTakeover）→ 发 LOOK TAKEOVER 2800 → LookGlowForm 新增 takeover 模式，警示红 (255,77,94)。四套主题各加第4色「接管警示·警示红」；设置页图例/下拉/说明同步；看屏光各项介绍精简为短句。
- **小伙伴大小**：Config companionScale（0.7–1.4，默认1，volatile）；设置页「小助手的形象」加 70–140% 滑块；CONFIG csize= → Overlay cfgCompanionScale/CSize，绘制尺寸、气泡锚点、输入条、动作条、抽屉位置、点击命中都按比例缩放。

### 修
- **看屏光流光的范围**：「看屏光配色」小框四周不再有独立流光；流光移到「小助手的形象」整张卡片（sa-card sa-glowframe + gvars）的边框。四色依次各流一圈（单色彗尾，×4 时长）。
- **上一版 CSS 补丁的隐患**：恢复丢失的 .sa-glowframe 基础规则与 .sa-shape 基础规则；删掉残留的旧 ::before 行。
- **提示猫爪**：以前首次 POINT 直接 fromX=x（瞬移）→ 现在从圆团位置滑向目标（animDur 190→360ms）；涟漪改为到达目标后才开始（620ms、半径/透明度加强），并画在猫爪上方；未到达/取消不再出错。
- **v1/v2 形象卡**：恢复 .sa-shape 并改为居中列布局（圆角16px、图56px、文字居中对齐）。
- **接入会话**：归档会话过滤加 DSH_HOME/storages/workspace.json → global.archivedSessionIds 兜底（防 workspaceRegistry 读取失败）。
- **文案**：用户可见的「抽屉」→「悬浮会话框」；提示样式介绍缩短；「小翅膀猪」→「天使猪」；云朵白描述不再提小幽灵；九套→十套配色；环境自检按钮改为「一键部署」「重新检查」+一句说明；预览卡改圆角方形。
## 0.54.6 — 设置页看屏光配色的流光：三色依次各自流一圈循环
- 用户：不要三色混在一起，应展示当前主题三色分时各流一圈（薄荷绿→琥珀金→紫罗兰→循环），且效果与设置的厚度/速度/强度一致。
- CSS：@property --sa-glow-tint (color)；sa-glow-cycle 总时长 = 每圈时长×3，前1/3用 c1 转 360°、中1/3 c2、后1/3 c3；conic 渐变改为单色渐变+渐隐彗尾（同一时刻只一种色）。
- 参数映射：speed = 设定的一圈时长(6.5/4.5/3.0s)；厚度按实际 24/44/64/96px ÷20 → ring 1.2/2.2/3.2/4.8px，blur 5/8/12/18px；强度按实际 .72/1/1.25 比例 → op .40/.55/.69。
- 验证：headless Edge + Web Animations 定格 1.5s/6.0s/10.5s 三张图分别薄荷绿/琥珀金/紫罗兰；截图 previews/glowframe-seq-1500/6000/10500.png。README/DETAIL/client 描述同步。版本 0.54.6 本地待发。
## 0.54.5 — 提示样式换新：樱花猫爪 + 星芒 / 爱心 / 小花
- 用户：三款提示样式（猫团·云朵白 / 小幽灵 / 云朵·雾紫）是从小伙伴形象拿来的，敷衍；只留默认樱花猫爪，做三款好看适用元素。
- 新素材（原创 SVG，128px PNG）：hint-sparkle（金色四角星芒 + 小星）、hint-heart（粉红爱心 + 高光）、hint-blossom（五瓣白粉小花 + 金心）。
- 代码：pawStyle 白名单 → sakura / sparkle / heart / blossom；Overlay PawVariants 换文件映射；client 选项、名字、说明、PAW_PREVIEWS（4 图 base64）重算；删除 hint-cat/ghost/cloud 6 个文件；README/DETAIL/LICENSE-assets 同步。
- 设置页四宫格预览已用新预览图重算（sakura/sparkle/heart/blossom）。版本 0.54.5（本地待发）。
## 0.54.4 — 樱花气泡材质现在真能看出变化
- 反馈：前端元素 → 气泡材质改成「樱花」看起来没变色。
- 查证：host 有发 bubblemat=、C# Apply 有解析、所有气泡绘制都走 BubbleFill/BubbleBorder/BubbleInk → 链路没问题；是樱花底色 (255,246,250) 与云白 (255,254,253) 只差 8 个绿通道，肉眼几乎不可见。
- 修：樱花底色 → (255,232,242) #FFE8F2，描边 → (240,158,190) #F09EBE（ink 不变）。其余材质不动。版本 0.54.4，仅本地待发。
## 0.54.3 — 慢速说话不再被「半秒静音」拦腰切断
- 现象：说话慢/中间换气时，它中途就开始识别；前面说快后面放慢也会被截断。
- 根因：lib/voice/kws/vad-record.mjs 里 Silero VAD 的 minSilenceDuration=0.5 → 停顿 0.5 秒就判一句结束（vad.front()）。
- 修：minSilenceDuration 0.5 → 1.5 秒；maxSeconds 20 → 30（慢速长句）；noSpeechMs 仍 5000。版本 0.54.3。
## 0.54.2 — 实时唤醒提速（没戴耳机也不被 TTS 的重启拖慢）
- 实测 startKeywordEngine 启动到 ready ≈988ms（同步模型加载 689ms + capture ready）。旧逻辑：speakVoiceNow 开头 stopVoiceWake()、syncVoiceWake 的 want 排除 speaking → 每次语音回答都重新加载 KWS（约1s 听不到）。
- 改：朗读时不再 stopVoiceWake（syncVoiceWake want 去掉 !voiceSpeakChild/!voiceSpeakAbort）；朗读中的命中由既有 echo guard (voiceSpeakChild) 忽略；加 voiceSpeakEndedAt：外放结束 450ms 内的命中忽略（尾音保护）。
- 改：onWakeRecognized 先同步 stopVoiceWake() 马上开录；state 查询最多等 120ms（超时用 autoStateLastKey 的 busy 位）；sc.cancel 改为 fire-and-forget，不再 await 后才 startVoiceListen。
- 版本 0.54.2，仅本地（未同步/未发布）。
## 0.54.1 — 修复：停止后「惊讶」表情一直挂着（SAY 临时表情不恢复）
- 现象：朋友机上的圆团一开始就是惊讶脸。根因：mood 只在 SAY/MOOD 时改变；stopFromOverlay 发 MOOD surprised + SAY surprised，气泡过期后 mood 仍停在 surprised（SAY thinking 等同类）。
- 修 Overlay.cs：加 moodFromSay 标记；SAY 设的表情在气泡过期（或 sayText 被清空）后自动回 neutral；MOOD 命令设的长期表情不受影响。
- 本地已编译（overlay-55107bd7eb91.exe）并重载验证进程；版本 0.54.1 仅本地，未同步/未发布（按老大新规）。
## 0.54.0 — 语音识别取消修复：识别中再点语音不会再「取消无效 + 两条合成一条」
- 朋友复现：抽屉语音 → 说完快速点语音按钮（识别中）→ 抽屉顶端没看到正在识别 → 等一会再说一次 → 两次语音被合成一条发给 DSH。
- 根因：thinking 阶段点语音只置 voiceCancelRequested + kill 已经结束的录音子进程；正在跑的 speechToText.transcribe() 没有取消信号、代码也不检查取消标记 → 识别完照样 sendVoiceTranscript → 第一条也进队列，和第二条合并。
- 修：transcribeWavBuffer 接受 AbortSignal；startVoiceListen 建 AbortController（voiceListenAbort）+ voiceListenGen 守卫；取消时 abort ASR + kill 录音；录音后 / 识别后各检查一次 voiceCancelRequested，丢弃结果；取消时立即 sendVoiceUi('idle')；finally 只在同 generation 时收尾。
- UI：thinking 状态顶部文案改为「正在识别…」；麦克风提示「正在识别… 点一下取消」。
- 版本 0.54.0。
## 0.53.0 — 只看抽屉也不漏事：授权提醒 + 消息排队可管 + CUA 时抽屉让路
- 需求：用户只看圆团抽屉时，CUA 应用授权 / 系统键鼠授权请求全不知情。
- 保持 0.52.3 的放行（授权仍走 DSH 原生卡，不拦截、不代替回答）；新增只读提醒：
  - onQuestionRequest 收到 cua-app-access / cua-system-input / intent.kind=approval 时 forwardCuaApproval：把 {kind,title,detail,appName} 放进 cuaAuthNotices Map → 抽屉 state.authNotice（最新一条）+ 圆团 SAY 气泡「需要授权：…」。
  - next() 的 promise settle 或 request.signal abort → 清除提醒并 scheduleDrawerPush。
  - 抽屉 drawer.html 新增 <section id="authNotice">；drawer.js renderAuthNotice 复用 gate-card 样式：标题「需要你的授权 / 等待确认」+ 标题/说明 + "请到 DSH 授权卡选择允许/拒绝"。
  - 不改 answer 逻辑：授权卡还是 DSH 的，抽屉只显示提示。
- 测试：node 模拟 onQuestionRequest（cua-app-access 微信 / cua-system-input）→ next 调用 1 次、提醒入列、resolve 后清空；node --check 通过。
- **排队消息可管**：pollAutoStatus 在拿到 state.queue 后生成 drawerQueue（_queueView：id/text/placement/canSteer；context 过滤；文本用 _contentText 提取）；抽屉 payload 增加 queue。
  - 抽屉 drawer.html 增加 <section id="queueCard">；drawer.js renderQueueCard 渲染「消息排队中 · N 条」+ 每条的「置顶」（canSteer 时）/「删除」按钮 → postChatAction queue-steer / queue-remove → host handleChatAction 调 sessionController.updateQueue({action:{kind:'steer'|'remove'}})（成功后 TOAST）。
  - 顺带：autoStatus 关闭时也读 state 以维护队列卡片。
- **CUA 时抽屉让路**：tools/execute wrap cua_run_code → 若抽屉开着先 sendOverlay('DRAWER 0')，finally 里若仍关着再 DRAWER 1（用户自己开的就不关）；规避打开抽屉挡住光标/目标。
- 版本 0.53.0。
## 0.52.3 — 修复：CUA 授权问题被 screen-act 抽屉截走 → 朋友机 getApp 一直卡在「请求授权」
- 根因：screen-act 的 onQuestionRequest 会接管 user-questions/request 到抽屉。DSH CUA 的授权问题是 id 为 cua-app-access / cua-system-input、intent.kind=approval 的正式审批问题；抽屉没有显示时 getApp 永远等不到答案。
- 修复：onQuestionRequest 里遇到 cua-app-access、cua-system-input 或 intentKind=approval 的问题直接 next()，交还 DSH 原生授权卡（完整风险提示、允许/拒绝选项）。
- 版本 0.52.3；其余行为不变。
## 0.52.2 — 发布到 npm：现在可以按包名 `dsh-screen-act` 安装
- 0.52.1 已发布到 npm（首次发布先出现 0.0.0-stage 占位，随后 0.52.1 上线，npm view 确认）。
- README「30 秒上手」改为优先按包名装：DSH → 插件 → 添加插件 → 输入 **dsh-screen-act**（或 dsh plugin --profile desktop add dsh-screen-act）。走 npm registry（国内 npmmirror），快；以后插件页出现 Versions / Update available 可点更新。
- 从 GitHub / 本地目录安装保留为「改代码 / 离线」方式。
- sync-screen-act.mjs 生成开源版 package.json 时自动删掉 private（npm publish 必须）。版本 0.52.2。
## 0.52.1 — 猪团去掉嘴巴（更可爱）
- 按用户要求：猪团六种表情的嘴巴全去掉（脚本不再输出 M[mood]），其它元素不变：眼睛、粉鼻头、腮红、耳朵、浅蓝翅膀、小星星、短手短脚。
- 重新生成 lib/overlay/assets/companion-pig-*.svg/.png、COMPANION_PREVIEWS（6×10）与 previews/pig-neutral.png / pig-happy.png / docs/media/pig.png。
- 版本 0.52.1（client 页脚同步）；其它未动。
## 0.52.0 — 说清楚：screen-act 和官方 CUA 一起把任务做完（不只是提示）
- 用户问：别人装了插件后，模型知不知道要配合 cua_run_code 完成用户任务（例如打开浏览器再关闭），而不是只做提示。
- TOOL_DESCRIPTION（screen_look）末尾加「完成任务用 screen_look，不是只提示」：cua_run_code 中 getScreenshot → screen_look targets 拿坐标 → win.click 真点 → 重新截图 + expect/expectGone 验证循环；hint 仅演示用。
- screen_hud 描述加「用户要求完成实际任务时用 cua_run_code 的截图 + screen_look + window.click 真操作，不要只给 hint」。
- README 新增「不只是『指给你看』：和官方电脑操控一起，把事做完」（含打开/关闭浏览器例子）；DETAIL 加「不只是演示：配合官方 CUA 把任务做完」。
- 版本 0.52.0。node --check；同步推送。
## 0.51.0 — 一键部署环境（screen_act_setup + 设置页「一键部署环境」）
- 新工具 screen_act_setup（runSetup）：① 自动把当前会话接入（claimOwnerIfNeeded）② overlay 未运行时，必要时打开 autoStart 并 ensureAutoOverlay，最多等 4s ③ probeLocalOcr 预热本地 OCR（首次会自动下载约 30MB 模型）④ runSelfCheck 汇总，并列出还需手动处理的 CUA / 模型看图等；返回带步骤的文本。
- 设置页「环境自检」卡片新增 **一键部署环境** 按钮 → GET /screen-act/setup → 显示步骤文本并刷新自检列表；副标题改为“第一次使用点一键部署环境……”。
- README / DETAIL 安装步骤改为「一键部署 screen-act」，工具表加入 screen_act_setup。
- 验证：node --check；reload 后 screen_act_check / screen_act_setup 实测。
## 0.50.1 — 修复开源包设置页不出现（client 模块 id 还是旧包名）

- 朋友机：Host 正常（圆团出现），但 DSH 设置里没有「小助手设置」。根因：开源包包名改为 `dsh-screen-act` 时，`client.js` 里 `window.__ModuleLoader__.load({ id: '@local/screen-act' })` 和 `const PACKAGE` 没改；DSH 按包名找客户端模块，id 对不上 → 客户端注册（settings.section slot）没有生效。
- 修复：开源发行版的 client.js 的模块 id / PACKAGE 改为 `dsh-screen-act`（开发源仍 @local/screen-act）；`sync-screen-act.mjs` 增加对 client.js 的这项包名替换，以后同步自动处理。版本 0.50.1。
- 验证：本地开发版（@local）仍正常；开源仓库推送后 raw client.js id = dsh-screen-act。朋友需重新下载最新仓库/重新安装插件（ZIP 安装的要重新下 ZIP）。
## 0.50.0 — 首个开源版本（安装说明 / MIT 许可 / 干净仓库）

- **对外介绍重写（v0.50.0 同版）**：README 改成"大白话 → 30 秒上手 → 亮点与创意 → 工具表 → 技术一览 → 隐私/许可"；新增「不用学就会用」例句、三层看屏光、猫爪提示、六位伙伴、抽屉、懂分寸、可调前端；DETAIL 加「一分钟认识 screen-act」；locale/package description 重写；BENCHMARK 注明样本未分发。docs/media 新增 4 张安全配图。

- 开源准备：新增 **MIT LICENSE**（Copyright (c) 2026 Sun Jiafu）、NOTICE.md、.gitignore；README 增加「安装」「许可」两节（Windows x64、DSH ^0.3.0-rc.2；DSH → 插件 → 添加插件 → 选本目录 → 用 screen_act_check 自检）。
- 开源发行目录（开源/screen-act）为干净副本：不含 bench / internal / previews / 根 node_modules；保留 lib/voice/kws 内嵌运行库与模型（引擎顶层 require，不随仓库会加载失败）。
- 包名 @local/screen-act → **dsh-screen-act**（cordis.patch.yml 的 name 同步）；package.json version 0.50.0 / license MIT / files 加 LICENSE；description five palettes 修正为 ten。
- 语音按用户决定放到后续版本；本轮不动语音。
- git init 首个 commit 6fa976d（345 files）。
## 0.49.0 — 看屏光光效可调（厚度/速度/强度）+ 设置页三色流光边框

- **设置项**：新增 `lookGlowWidth`（slim 24 / mid 44 / thick 64（默认）/ ultra 96 px）、`lookGlowSpeed`（slow 6.5s / calm 4.5s（默认）/ brisk 3.0s 一圈）、`lookGlowStrength`（soft .72 / standard 1.0（默认）/ bright 1.25）。index schema + readUiConfig 清洗 + key + CONFIG（lookwidth/lookspeed/lookpower）下发；Overlay 读 cfg 字段并 `LookGlowForm.SetAppearance(width, speed, strength)`；`GLOW_DEPTH`/`LAP_MS`/gain 变为实例字段 `glowDepth`/`lapMs`/`glowGain`（hint lap = lapMs*0.62）。
- **设置页「看屏光配色」框四周流动三色灯带**：`.sa-glowframe` 包住配色行+三色图例+三个新下拉。`@property --sa-glow-angle` + `conic-gradient(from …)` 的三色环（mask content-box/exclude）旋转；`::after` 也用 mask 成环 + blur 外发光（不染内容区）。CSS 变量由当前主题三色（`--sa-glow-c1/2/3`）、速度（`--sa-glow-dur`）、厚度（`--sa-glow-ring`/`--sa-glow-blur`）、强度（`--sa-glow-op`）驱动；reduceMotion 时静止。
- 验证：node --check；ensureBuilt `overlay-eaf6e4f51a2f`；重载 screen_act_check 全过（OCR 739ms）；headless Edge 渲染 CSS 测试页 `previews/glowframe-test2.png` 确认三色环+外发光正常；临时把 config 改成 ultra/slow/bright 重载后 OCR 光：彗头最亮 G 235（默认 196）、亮带约 50px（默认约 25px）→ 字段真的下发；随后还原配置并重载（最终配置 companionColor cloud / companionShape pig）。

## 0.48.0 — 看屏光 3.0：更厚更绚丽（三层辉光 + 白热彗头 + 星尘 + 呼吸），速度放慢

- 用户：看屏光太细，要更绚丽更帅；随后补充“速度慢一点 太快了晃眼”。
- **厚度 16→64px**：`GLOW_DEPTH=64`；三层辉光曲线——紧核 `CORE_SIGMA=2.2/CORE_GAIN=.95` + 柔晕 `HALO_LEN=11/HALO_GAIN=.40` + 内层薄雾 `VEIL_LEN=28/VEIL_GAIN=.15`，`BASE_LEVEL=.20`；底线亮度随 4.4s 周期呼吸（±10%）。
- **白热彗头**：`PackGlowHot(a, hot)` 按 `lobe^3 × 0.55` 把流光头部颜色向白混合，让彗头更亮有速度感。
- **星尘**：`AddSparkle` 在每道流光尾巴 4 个位置写 5×5 高斯小点（`twinkle = sin(now*2.2 + …)`），随时间一明一暗。
- **速度**：`LAP_MS 2200→4500`（一圈 4.5 秒）；提示模式 lap 1400→2800；呼吸 2.6s→4.4s；星尘闪烁 5.2→2.2 rad/s（不必再快，晃眼）。
- 渲染改为每帧先算一次 64 个径向 `prof[r]` 再逐像素乘法（原来每个像素都 exp）；`RenderGlow` 全重写；`PackGlow`/`Lobe` 保留。
- 验证：ensureBuilt `overlay-90879003ce24`；重载 screen_act_check 全过（OCR 680ms）；实测截图 `previews/lookglow-v3b-ocr.png`（薄荷绿）/`lookglow-v3b-native.png`（琥珀金）/`lookglow-v3b-hint.png`（紫罗兰），最高亮度像素实测 native (255,224,177)、hint (227,202,255)；彗头处亮度过渡约 20–25px。

## 0.47.1 — 设置页提示样式选项漏更新（星宝/绵绵空图）

- 用户截图：设置页「猫爪提示样式」预览卡片仍显示 星宝 / 绵绵 且空白。根因：v0.45 批量把 `lamb→pig` 后，client.js 设置块里针对 `'lamb'` 的替换没生效，选项值仍是 `['sakura','star','ghost','pig']`，而 `PAW_PREVIEWS` 的键已是 `sakura/cat/ghost/cloud` → 后两图 `undefined`。
- 修复：选项值/当前值校验/预览数组改为 `sakura / cat / ghost / cloud`；选项标签改为「🐱 猫团（云朵白）」「☁️ 云朵（雾紫）」，预览名字改为「猫团·云朵白」「云朵·雾紫」；已确认 index 白名单、默认值 sakura、Overlay PawVariants 也都是新 id。
- 验证：node --check；重载 screen_act_check 全过（OCR 685ms）。

## 0.47.0 — 猪团 v3（小翅膀 + 小星星）；修复切可可棕不生效

- **可可棕切换修复**：`Overlay.cs` 接收 `CONFIG ... color=` 的白名单仍停在 9 色（original/ocean/lavender/peach/amber/sakura/cloud/mint/butter），漏了 `cocoa` → host 发 cocoa 被 overlay 拒绝，所以从别的颜色切到可可棕没有变化。已补 `|| v == "cocoa"`；另确认 index/Overlay 三处调色函数都已含 cocoa。实测：临时把 companionColor 改 cocoa 并重载 → 圆团变成暖可可棕（`previews/cocoa-switch-test-crop.png`）→ 改回 original 并重载还原。
- **猪团 v3**：按用户参考图重做——站立小胖猪（一体圆胖身、两只粉内耳小圆耳、圆鼻头+两鼻孔、豆豆眼、淡腮红、两只小短手、两只小短脚）、**浅蓝三片圆润羽瓣小翅膀**、右上方**三颗小黄星**；暖棕描边、奶白底（仍可随十套主题换色）。六种表情全部重画（happy 弯眼笑、surprised 大眼等）。`scripts/build-pig-v2-assets.mjs` 重跑；`COMPANION_PREVIEWS`（6×10）与文案更新（"奶白软乎的小胖猪，粉粉的鼻头、小短手和浅蓝小翅膀，还有几颗小星星"，tag 小翅膀猪）。
- 验证：node --check/JSON；ensureBuilt `overlay-42c89771cc5e`（exe 内含 cocoa / hint-cloud 字符串）；重载 screen_act_check 全过（OCR 713ms）；预览 `bench/_212_pig_v3_neutral.png` / `previews/pig-neutral.png`。

## 0.46.0 — 配色主题补到 10 套：新增 可可棕

- 用户截图显示 9 个配色主题在 5 列网格里空了一格；选择补一个主题而不是改滚轮。新增 **可可棕 `cocoa`**：v1 body `#8C5E4A` / glow `#C89170`；v2 浅色 `#E7D2C2`。现在 10 套正好两行 5 个：初代绿、海盐蓝、雾紫、蜜桃、暖阳金、樱花粉、云朵白、薄荷青、奶油黄、可可棕。
- 同步：`COMPANION_PALETTES`（client）、index 的 z.union/readUiConfig 白名单、Overlay `CompanionBodyColor`/`CompanionGlowColor`/`CompanionV2BodyColor` 三处 cocoa 分支；`COMPANION_PREVIEWS` 重算为 6 位 × 10 主题=60 张；README/DETAIL「十套配色」+ 名单、locale 的 nine→ten。
- 验证：node --check/JSON；ensureBuilt `overlay-5a4641205fa1`；重载 screen_act_check 全过（OCR 707ms）；预览 `bench/_210_cat_cocoa.png` / `_210_blob_cocoa.png`（v2 浅可可奶色、v1 暖可可棕）。

## 0.45.0 — 提示样式猫团/云朵、猪团、看屏光三色三场景、归档会话过滤

- **提示样式**：星宝 → **猫团（云朵白）**，绵绵 → **云朵（雾紫）**；四款为 **樱花猫爪（默认）/ 猫团·云朵白 / 小幽灵 / 云朵·雾紫**。`hint-cat.*` 取自猫团 v8 中性原始奶白色；`hint-cloud.*` 由云朵源 SVG 换 `#7968DC`（雾紫）。删 hint-star/hint-lamb，`PAW_PREVIEWS`、下拉、缩略图、`PawVariants`（sakura/cat/ghost/cloud）与 index 白名单同步。
- **绵绵废除 → 猪团**：删 companion-lamb 全部资源；新 `pig`「猪团」，奶白圆脸、粉鼻头（椭圆鼻+两个鼻孔）、折垂耳、卷尾、半睁睡眼、淡腮红，六种表情（happy 弯眼笑等）；白名单/pig 的 v2 浅色 tint/COMPANION_PREVIEWS（6×9）与文档全部更新。新增 `scripts/build-pig-assets.mjs`。
- **看屏光三色三场景**：`lookGlowTheme` 的每个主题新增提示色：经典紫罗兰(194,138,255)，樱花薄荷青(126,224,200)，海雾柠檬金(255,225,150)，极光樱粉(255,152,195)。C# `LookGlowForm.SetGlowMode("hint")` 按当前主题取第三色；index 的 glowNames/modeLabel 同步；设置页「看屏光配色」下拉列出三色并增加三色图例（本地 OCR / 原生看图 / 提示），换主题三色一起变；manual `glow mode:'hint'` 可用。
- **接入的会话过滤**：`getVisibleSessions()` 读 `workspaceRegistry.archivedSessionIds`，过滤掉 DSH 已归档的会话（sessionController.list 会返回它们）。当前 workspace.json 显示 archivedSessionIds=19 / workspace sessionIds=23；设置下拉不再列归档会话。
- 验证：node --check/JSON；ensureBuilt `overlay-0aa8268c8464`；重载 screen_act_check 全过（最终 OCR 686ms）；临时调试 getVisibleSessions 过滤后 11 条，workspaceRegistry.archivedSessionIds=19；预览 `previews/hint-styles-preview.png`、`previews/pig-neutral.png`。文档 README/DETAIL/LICENSE/locale 已同步（无 lamb/绵绵残留）。

## 0.44.0 — 提示样式不限于猫爪：樱花猫爪默认 + 星宝 / 小幽灵 / 绵绵

- 用户新灵感：只留 **樱花猫爪** 并设为默认，删除奶糖/薄荷/黑巧；另外加三个不同元素的提示样式，不一定都是猫爪。
- 素材：`paw-128/48.*` 换成樱花（`paw-sakura.*`）；仅留 `paw-sakura.*`；新增 `hint-star.png/.svg`（星宝）、`hint-ghost.png/.svg`（小幽灵）、`hint-lamb.png/.svg`（绵绵）三个提示图（取自已认可的自研 companion 中性素材，保证同画风）。
- 代码：`cfgPawStyle`/`pawStyle` 默认 `sakura`；白名单 `sakura/star/ghost/lamb`，旧值（cream/peach 等）回退 sakura；Overlay 的 PawVariants 加载四个 style，`ApplyPawStyle` 切换时重算对应轮廓阴影；`Silhouette` alpha 改为 159（半透明暗影，匹配旧 paw-shadow 的均值，避免 192px 星宝成大黑块）。
- 设置页：`PAW_PREVIEWS` 换四张 data URL（paw-sakura / hint-star / hint-ghost / hint-lamb）；下拉与缩略图改成 **🌸 樱花猫爪（默认）/ ⭐ 星宝 / 👻 小幽灵 / 🐑 绵绵**，四张缩略图仍可点选预览。文案改为介绍四款提示样子。
- 验证：node --check/JSON；ensureBuilt `overlay-ceaea4fcbb1c`；重载 screen_act_check 全过（OCR 1478ms）；默认 hint 实拍 `previews/sakura-default-hint-check.png` 确认是樱花猫爪；四宫格预览 `previews/hint-styles-preview.png`（左→右：樱花猫爪、星宝、小幽灵、绵绵）。

## 0.43.3 — 完成提示操作后立刻收爪/停边光

- 用户反馈：holdMs 演示时点完目标后提示还赖着，应在“用户完成提示操作”时直接消失。
- Overlay 主循环：hint 出现 150ms 后，若左键按下且鼠标落在提示目标 52px 内 → 立刻 `hasCursor=false / label="" / 清 animStart+rippleStart` 并 `lookGlow.StopHint()`；`CLEAR` 也停提示边光。
- 兼容非物理点击（CUA 的 window.click 不置 GetAsyncKeyState）：提示发出时记下 `GetForegroundWindow()`，若前台窗口变了（目标窗口被关闭/切走）也立刻收爪并停边光。真正物理点击仍由 52px 命中逻辑立即消失。
- 验证：v0.43.3 重载后 screen_act_check 全过（OCR 770ms），overlay-a71c6debe67b；Edge 演示页 `hint holdMs=60000` → CUA 点 (2525,30) 关窗 → 立刻全屏截图 `previews/paw-hint-after-click-gone.png`：猫爪/提示条/紫罗兰边光全部消失，此时 60 秒 hold 远未到点；之前亮起的状态截图仍是 `previews/paw-hint-rim-glow.png`。

## 0.43.2 — 恢复上一版肉垫猫爪 + 提示模式紫罗兰边光 + 猫爪预览

- 用户实测后说猫爪小手不好看 → 从 v0.42.0 备份精确恢复上一版资产：paw-128/48、paw-cream/sakura/mint/choco、paw-shadow；删除 paw-white/orange/tabby/cow。`pawStyle` 默认回 `cream`、选项回 **奶糖（默认）/ 樱花 / 薄荷 / 黑巧**（旧 `peach` 映射奶糖），保留上轮加的“hint/point 出现、只指路不点击”说明。
- **提示模式边光**：新增 `LOOK HINT <ms>`；`screen_hud hint/point` 自动在同一停留时长内点亮一圈**紫罗兰 `(194,138,255)`** 环绕光，与 OCR（主题色第 1 色）和原生看图（第 2 色）区分。LOOK 处理接受 HINT，LookGlowForm.SetGlowMode 加 hint 固定色；`screen_hud glow mode:'hint'` 可手动演示；受看屏光开关控制。
- **设置页猫爪预览**：嵌 `PAW_PREVIEWS` 4 张旧肉垫图（data URL），「猫爪提示样式」下面显示四张可点缩略图卡片，当前选中高亮，点图即切换；并保留出现时机说明。CSS 新增 `.sa-paw-control/.sa-paw-previews/.sa-paw-preview`。
- 文档 README/DETAIL 看屏光表加「紫罗兰=猫爪提示模式」，猫爪描述改回渐变肉垫；LICENSE 恢复 paw-cream/sakura/mint/choco 与 Twemoji/Fluent Paw prints 来源。
- 验证：node --check/JSON；`overlay-4070eb69a6f9`；重载后 `screen_act_check` 全过（OCR 728ms）；Edge 演示页 `screen_hud hint holdMs=60000` 的全屏截图 `previews/paw-hint-rim-glow.png`：右上角粉肉垫爪印 + 四周紫罗兰细光边 + 提示条。

## 0.43.1 — hint 可延长停留（holdMs）

- 发现用户一直没看到猫爪是因为提示仅 1.5 秒，刚好错过。`screen_hud hint/point` 加可选 `holdMs`（默认 1500，范围 500–60000）；overlay 新 `POINTHOLD` 指令设 `labelLife`，`POINT` 会重置回 1500。`0.43.0` 的既有行为不变。

## 0.43.0 — 猫团定稿；新伙伴绵绵；九主题；v1/v2 均可改色+光效；猫爪小手

- **猫团 v8 定稿**，不再改；**小幽灵 v6** 仍冻结。
- **旧试验形象彻底废除**：其资源/白名单/预览/脚本/bench 与文档里的参考说明全部删掉。新伙伴 **`lamb` 绵绵**：奶白小绵羊，云朵状毛边轮廓、垂耳粉内耳、大椭圆豆眼+小 ω 嘴、淡腮红；沿用猫团/幽灵的奶白+暖棕线语言，六种表情齐全。
- **配色主题 +4（5→9）**：樱花粉、云朵白（=小幽灵的 #FFF9EF）、薄荷青、奶油黄。`COMPANION_PALETTES` 加 4 项，并给每个主题增加 v2 浅色 `v2` 目标；index/Overlay 校验同步为 9 个。
- **v1/v2 都能改颜色 + 光效**：v1（blob/star/cloud）继续用绿色 HSV 调色；v2（cat/ghost/lamb）新增 `CompanionV2BodyColor` + `GetCompanionBitmap` 奶油色像素专属浅色调色（避开棕线/眼睛/腮红/耳朵）。设置页的形象选择分成 **v1 形象·经典三款 / v2 形象·新三款** 两组；配色说明更新为“v1 与 v2 都能换本体色和光晕”。
- **预览**：`COMPANION_PREVIEWS` 重算 6 位 × 9 主题 = 54 张（v1 用 body 替换 #2FA35A，v2 用 v2 替换 #FFF9EF）。
- **猫爪提示**：旧肉垫爪印/樱花奶糖口味全部删除，改为真正的 **猫爪小手**（毛边手掌、短腕、四个小趾垫、粉肉垫、暖棕描边）。四款天然猫色：**白手套（默认）/ 橘猫 / 狸花猫 / 奶牛猫**；旧 pawStyle 自动回退 white；`paw-128/48` 更新为白手套（旧 paw-shadow 删除后由新图重算）。设置页写明：**调用 screen_hud 的 hint / point 时出现**——滑到目标、落涟漪、显示提示（如「点：保存」）、约 1.5 秒自动退场；只指路，不点击。README/DETAIL/LICENSE/locale 同步。
- 验证：node --check/JSON/ensureBuilt `overlay-2bf2d75b0c33`；重载 screen_act_check 全过（OCR 746ms）；预览与示例：`_200_lamb_v1_neutral.png`、`_205_pawhand_white_v1.png`、`_206_pawhand_orange.png`、`_202_cat_preview_ocean.png`。

## 0.39.0 — 猫团 v5 / 小幽灵 v5 / 水豚团（奶白极简风）

- 用户再次反馈：面部关系不好、不够简约（手脚拖沓）、脸上透明光晕看不清；要求先打到此标准再往后做配色主题与猫爪提示。
- 参考用户图的共同语言重做：**奶白/奶油底、暖棕细描边、极简纯黑豆豆眼（无高光）、小 ω 嘴、无腮红、无透明光晕**。
- **猫团 v5**：奶油猫团子，小耳朵+粉内耳；去掉小脚、尾巴、渐变光晕、胡须、腮红、鼻子；纯豆豆眼+小 ω 嘴；六种表情精简重画。
- **小幽灵 v5**：奶油白幽灵，只有豆豆眼+小 ω 嘴，无手/无腮红/无鼻/无胡须/无高光；保留波浪下摆+轻微倾斜，加一颗小星星和微光提示漂浮。
- **企鹅团废除 → 水豚团**：删除全部 penguin 资源；新 `capybara` 奶油水豚：小圆耳、浅色口鼻、豆豆眼、头顶一颗小橘子（带叶），六表情；水豚团为原创设计。
- code: 白名单/COMPANION_SHAPES/COMPANION_PREVIEWS 更新为 cat v5、ghost v5、capybara；README/DETAIL/locale 同步（水豚团、猫团 v5、幽灵 v5）。
- 验证：node/JSON/ensureBuilt overlay-758e004dfaa5；重载 screen_act_check 全过（OCR 815ms）；最终预览 `_189_cat_v5_neutral.png`、`_190_ghost_v5_neutral.png`、`_192_capybara_v2_neutral.png`。
- **暂未做（按用户要求等满意后再做）**：新增四个配色主题、猫爪提示（真正猫爪小手）及说明。注：为追求奶白极简，新三伙伴主体为固定奶油色，五套旧配色暂不改其主体；后续做“配色主题”时再统一。

## 0.38.0 — 三伙伴 v4：换成奶绿柔光 + 暖棕描边 + 极简点眼

- 用户反馈 0.37 仍不行：眼睛刻意打高光、没有简化思想、不够可爱、元素不多。按用户参考图的方向重做统一美术语言：**低饱和奶绿柔光、暖棕细描边、纯黑豆豆眼完全无高光、极简小嘴**；不再用大眼星芒/腮红堆可爱。
- **猫团 v4**：保留猫猫团子（猫卷图方向）体态、短外撇耳、粉内耳、小卷尾、两只小短脚；去掉腮红、胡须、鼻子；小豆豆眼+小 ω 嘴；浅色柔光渐变 + 棕描边。六种表情改成同样简洁的弯眼/豆眼/嘴型。
- **小幽灵 v4**：去掉手/腮红/鼻子/胡须；只留纯黑豆豆眼和嘴；小椭圆眼不再高光；倾斜身+波浪下摆，旁边加一颗小星和两点微光作漂浮点缀（无身体五官多余件）。
- **企鹅团 v4**：统一棕色描边+柔光；去眼高光改豆豆眼；白肚、橘嘴、橘脚、小鳍保持；六种表情。月兔仍为废除状态。
- `COMPANION_PREVIEWS` 全部按 v4 重生成（cat/ghost/penguin）；README/DETAIL/locale 已保持一致（猫团 v3 描述在 0.37 时就更新；v4 只是画风/眼睛高光改动）。
- 验证：node --check；重载 screen_act_check 全过（OCR 776ms）；最终预览 `bench/_186_cat_v4_neutral.png`、`_187_ghost_v4_neutral.png`、`_188_penguin_v4_neutral.png` 逐张检查。

## 0.37.0 — 猫团 v3 / 小幽灵 v3 / 月兔废除换企鹅团

- **猫团 v3（用户反馈：腮红强行、耳朵像兔、鼻子和胡须难看）**：改成「猫猫团子」饱满 loaf 形，短小外撇的猫耳（不再竖长）；去掉腮红、胡须、鼻子；圆豆豆眼（小高光）+ 小 ω 嘴；加一条小卷尾和两只小短脚。六种表情全部重写（happy/joyful 弯弯笑眼、thinking 移眼、surprised 圆眼、grateful 软眼）。
- **小幽灵 v3（用户要求保留创意，但不要手/鼻子/腮红/胡须，眼睛重做）**：只保留眼和嘴；小椭圆黑眼+一点小高光，六种 mood 重做；去掉手臂、腮红、胡须、鼻子；身体略倾斜、波浪下摆强调漂浮。
- **月兔废除 → 新伙伴「企鹅团」**：删掉全部 companion-bunny-* 资源/白名单/bunny 预览；新 `penguin`：圆胖绿身 + 白肚皮/白脸、橘色嘴与小脚、小鳍；六种表情（闭嘴/张嘴/弯眼）。参考 Microsoft Fluent Emoji 3D Penguin（MIT），已写入 LICENSE-assets。
- 白名单/Config 更新为 blob/star/cloud/cat/ghost/penguin；COMPANION_PREVIEWS.cat/ghost 用 v3 重生成，删除 bunny，新增 penguin；README/DETAIL/locale 六位伙伴同步（猫团 v3、小幽灵 v3、企鹅团）。历史 changelog 里的月兔是历史。
- 验证：node --check/JSON/ensureBuilt overlay-248b2468da7c 通过；重载 screen_act_check 全过（OCR 833ms）；三张 384px 预览 `bench/_182_cat_v3_neutral.png`、`_183_ghost_v3_neutral.png`、`_185_penguin_v1_neutral.png` 逐张检查认为达到自然/可爱标准。

## 0.36.1 — 通知应用名改为 screen-act + 气泡尾巴自然收尖

- 系统通知应用名：Overlay.cs 加 `[assembly: AssemblyTitle("screen-act")]` / `AssemblyProduct` / `AssemblyCompany` / `AssemblyFileVersion("0.36.1.0")` → exe FileDescription=screen-act（不再显示 `overlay-<hash>.exe`）。用同 AssemblyTitle 的独立 WinForms 测试 app 触发 balloon，Windows 通知实显 **screen-act / 通知应用名测试**（`_181`）。Windows 设置页遗留的旧 overlay-*.exe 是历史 exe 的通知条目；新发通知的条目为 screen-act。
- 气泡尾巴：删除「两颗悬空圆点」画法，新 `DrawBubbleTail` 从气泡本体底色/描边一体曲线收尖（上/下方向、带材质/透明度），应用于 DrawSayBubble / DrawCompanionBubble / DrawPill。`_180` 实拍自动状态气泡的尾巴自然指向小幽灵头顶。旧 `DrawBubbleDot` 保留未调用。
- 验证：node --check/ensureBuilt overlay-f7352caeef30 通过（FileDescription/ProductName=screen-act, FileVersion 0.36.1.0）；重载后 `screen_act_check` 全过（OCR 727ms）；DND 临时 Off 做名字测试后已恢复 On、设置窗已关。

## 0.36.0 — 重修猫团 + 新伙伴小幽灵/月兔 + 默认真正肉垫猫爪

- **猫爪（用户反馈重做）**：0.35 的蜜桃/薄荷/奶油橘/黑巧只是旧渐变爪印换色，不够像“猫爪”。0.36 重新设计为 **肉垫猫爪（toe beans）**：四个粉嫩趾豆 + 主肉垫 + 奶白绒毛描边 + 高光/柔影。默认改为 `cream`（奶糖）；可选 cream/sakura/mint/choco（奶糖/樱花/薄荷/黑巧）。资产 paw-128/48、paw-*.png/svg 全部换新；旧 `peach` 设置自动迁移到 cream。
- **猫团重修 v2**：原猫团脸太呆（小黑眼+灰腮红）。v2：更尖更饱满的耳朵、粉内耳、额头三道小虎斑、大圆眼+白色星高光、粉鼻、ω嘴、粉腮红、胡须；六种表情各自重新设计（弯眼笑/惊喜圆眼/思考歪头等）。
- **新伙伴「小幽灵」**：软圆幽灵身 + 小手臂 + 波浪下摆，大眼星高光、粉腮红，去掉猫胡须；六种表情。**新伙伴「月兔」**：圆脸 + 两只长耳（粉内耳）、大眼/腮红/胡须；六种表情。两位均沿用硬边素材→HSV 五套配色调色器、六种 mood、`COMPANION_PREVIEWS` 预览。
- 新 shape 白名单：blob / star / cloud / cat / ghost / bunny；locale/README/DETAIL/package description 更新为六位伙伴；设置页 04 形象卡显示六位 + 5 配色预览。
- **GitHub 来源/许可**：Fluent Emoji 3D（MIT，Paw prints / Cat face 作参考）、jdecked/twemoji（MIT 元数据；Twemoji 图形 CC-BY 4.0；🐾 1f43e、👻 1f47b、🐰 1f430 作造型灵感）、Laosing/cute-cat-avatars（MIT，Drew Rattana；手绘大眼/腮红风格参考）、nyalang 的 toe-bean 几何作参考；未直接拷入需署名之外的成品。见 `lib/overlay/LICENSE-assets.txt` 第 7 节。
- **验证**：node --check / JSON / ensureBuilt overlay-a6d5d6f9cc98 通过；重载 screen_act_check 全过（OCR 784ms）；默认提示 `_178` 确认新奶糖肉垫爪（四趾豆+主垫+高光）；preview `_174/175/176/177` 走查猫团 v2/幽灵/月兔。设置页 6 选项目前只看过列表/预览生成与代码，尚未再次截图整个 04 卡片。

## 0.35.0 — 前端元素设置面板 + 第四位伙伴「猫团」

- 设置 → 小助手设置新增 **08 前端元素** 卡片，4 个新配置：`pawStyle`、`bubbleMaterial`、`bubbleOpacity`、`lookGlowTheme`。
- **猫爪提示样式**：蜜桃（默认，原来外观）/ 薄荷 / 奶油橘 / 黑巧。后三套由原 MIT paw SVG 只改渐变生成（保留同款形状/高光/柔影，新增 paw-*.svg/.png），`pawHard` 全链路换图（猫爪光标 + 提示胶囊小爪 + 状态气泡内小爪）。
- **气泡材质**：云白（默认原样）/ 樱花 / 米纸 / 薄荷；`bubbleOpacity` 40–100% 控制气泡底与圆点尾巴的透明度，文字保持清晰。应用在 DrawSayBubble / DrawCompanionBubble / DrawBubbleDot / DrawPill；系统 toast 保持原高对比（不受影响）。
- **看屏光更多配色**：`lookGlowTheme` classic（薄荷绿+琥珀金，默认）/ sakura（樱粉+奶油黄）/ ocean（海盐蓝+珊瑚橙）/ aurora（青绿+紫罗兰）；仍按 OCR / 原生看图分两种颜色、仍随看屏光开关。修 `screen_hud glow` 返回文案按主题显示两色名（不再写死薄荷绿/琥珀金）与相关工具说明。
- **第四位伙伴「猫团」**：新 `companionShape: cat`。六种表情 SVG/PNG（软猫头 + 两只猫耳 + 蓝内耳 + 胡须 + 粉鼻头；沿用 star 的六种表情），5 套配色沿用原 HSV 调色器，`COMPANION_PREVIEWS.cat` 5 张预览，设置页形象卡新增「猫团 · 新伙伴 · 小猫」。locale/README/DETAIL/package description 都更新为「四位小伙伴」。
- **实测（临时 profile 配置后重载，测完恢复）**：`screen_act_check` 全过（OCR 826ms）；`_152` 设置页形象卡显示猫团预览与第四选项、屏幕圆团变猫团；`_153` 樱花气泡 55% 在自动状态气泡上可见且文字清晰；`_156` 薄荷猫爪提示（900,500）可见；`_154` OCR 看屏光樱粉（亮边均值 90,60,70）、`_157` native 奶油黄（95,81,51），`screen_hud glow` 返回「原生看图（奶油黄）…」；恢复默认 config（SHA256 8AFF…）后 `_158` 初代圆团回来。
- 流程：`node --check index.js/client.js`、locale/package JSON 校验、overlay 编译 `overlay-ab6ff4716ab2.exe` 通过；config 已还原、临时截图循环/脚本清理。新设置值是通过临时写 profile + reload 验证，未逐项在设置页控件上点选。

## 0.34.1 — 模型不收图的一键帮助 + P0 真实场景实测（含 12-17 补测）

- **模型不收图的一键帮助**：`runSelfCheck` 在“模型没有声明图片输入”时额外返回结构化 `visionHelp`（当前 route、三条修改步骤、copyText）；设置页自检结果里出现可展开的「模型不收图？看看怎么改」，附「复制修改提示」按钮（成功变「已复制」）。改完回来点「再检查一次」。不会自动改模型配置；模型已声明 image 时 `visionHelp` 为 null，不打扰。
- **P0 真实场景（已做一项）**：用独立临时 Edge profile 启动 `--start-fullscreen` 测试页（不碰用户 Edge），SwitchToThisWindow 把测试窗带到前台；约 1.5s 后截图 `bench/_122_p0_edge_fullscreen_after_switch.png` 只剩绿色测试页，无圆团/气泡/看屏光/抽屉 → 全屏让路通过。F11 退出全屏（`--start-fullscreen` 下 Esc 不退）后截图 `bench/_124_p0_edge_after_f11.png` 圆团与「正在处理…」气泡回来 → 恢复通过。测试 Edge 进程 0 残留、临时 profile 已删，前台回 DSH。
- **P0 追加（0.34.1 工作副本）**：① 建一个 333×267 的紫色 `TopMost` 测试窗盖住圆团区域，2.5 秒后截图 `bench/_125_p0_topmost_reassert.png`：圆团与「正在处理…」气泡在紫色窗之上 → 220ms 置顶重举通过；关窗后 `_126_p0_after_topmost_close.png` 正常。② QQ 最大化但保留任务栏时，截图 `_120_p0_edge_fullscreen.png` 可见圆团/气泡 → 留任务栏最大化不触发全屏让路（符合预期）。测试 PowerShell/紫色窗都已关。
- **Schema 验证**：`cordis_inspect Config` 确认 live schema 已含 fullscreenYield/topmostReassert/takeoverGuard/trayStatus/lookGlow，默认值均 true。
- **P0 补测 · 真实热键被占（12-17）**：另起 PowerShell 进程 `RegisterHotKey` 实际占住 `Ctrl+Alt+Space`；临时把 hotkeysEnabled 设 true（备份 yml、测后原样恢复 SHA256 8AFF…）→ `screen_act_check` 报「⚠ 全局热键：打开对话 Ctrl+Alt+Space 被其他程序占用 → 换一个组合键，或关闭占用它的程序」；toast `bench/_130_p0_hotkey_conflict_toast.png` 显示「热键 Ctrl+Alt+Space（对话输入）被其他程序占用；请换一个组合键，或关闭占用它的程序」。杀占键进程、恢复配置后自检回到「总开关关闭」。hotkeysEnabled 当前仍 false。
- **P0 补测 · 长 CUA 中途抢输入（12-17）**：后台每 200ms 注入 F24（`keybd_event`）保持键盘活动 → `cua_run_code` 先 sleep 1.5s 再 `app.activate()`（window 没有 activate，app 才有）→ 总 5549ms，其中等约 4.04s 后抛 `USER_ACTIVE: Recent keyboard activity on this PC. activate was not performed.`。停 F24 后 43ms 返回（不再 USER_ACTIVE，走到 Windows 前台权限层的 `FOREGROUND_DENIED`）→ inputGap 是临时等待、不是永久卡死。范围：只测了 `activate()` 策略；`typeText/paste/scroll` 未测（systemInput=false），普通后台点击/读取按官方文档不等 input gap。
- **P0 补测 · 托盘完成气球（12-17）**：临时 topmostReassert=false + 紫色 TopMost 窗持续盖住圆团 → covered 托盘；再临时 autoStatus true→false → overlay 记录 `TRAY_BALLOON lastTrayBusy=True busy=False`。初测画面没气球，Win+N 截图 `_137` 显示 **「请勿打扰已开启」** → 在系统通知设置页用 UIA 临时 Toggle DND Off 后再触发：右下角出现 Windows 原生通知 **screen-act / 回复完成（圆团暂时让路中）**（`bench/_143_p0_tray_balloon_dnd_off_success.png`）。DND 已 Toggle 回 On、设置窗已关。**重要：请勿打扰开启时 Windows 会静音此通知（系统行为）。**
- **用户已实测确认**：真实会议 / 游戏全屏通过（用户反馈）。
- **测试代码已全部移除**：临时 `screen_hud dev-config` action、C# `TRAY_SHOW/TRAY_BALLOON` 日志、临时 topmostReassert/autoStatus 配置、紫色窗/watcher/占键进程/截图循环都已清理；index.js hash 回到原值，配置 SHA256 8AFF…，0.34.1 已重载，`screen_act_check` 全过（OCR 816ms）。
- 仍未做/未覆盖：5 个新开关的逐项点击实测；`typeText/paste/scroll` inputGap；每几十毫秒反复抢 topmost 的顽固窗口；真实会议窗口 GDI 重截；更大前端元素面板。

## 0.34.0 — P1：新行为设置开关 + 热键占用提示

### 新行为开关（默认全开，设置 → 小助手设置 → 界面与显示）
- `Config` 新增 5 个 volatile 布尔：`fullscreenYield`（全屏让路）、`topmostReassert`（置顶重举）、`takeoverGuard`（抢输入保护）、`trayStatus`（托盘状态通知）、`lookGlow`（看屏光）。
- host `readUiConfig()` / `applyOverlayConfig()` 的 config key 与 `CONFIG` 行带 fullscreen/topmost/tray/lookglow（takeoverGuard 仅 host 用）。
- overlay：`cfgFullscreenYield && IsExternalFullscreenForeground` 才让路；`ReassertTopMost` 受 `cfgTopmostReassert`；`UpdateTrayFallback` 受 `cfgTrayStatus`；`LOOK` 命令受 `cfgLookGlow`（CONFIG 关闭时立即 StopOcr/继续重举后生效）。host：`withLookGlow` 与 `screen_hud glow` 尊重 lookGlow；`tools/pre-execute` 的 CUA 抢输入门控在 `takeoverGuard=false` 时直接放行。
- 设置页「界面与显示」新增 5 行复选框（看屏光 / 全屏让路 / 置顶重举 / 抢输入保护 / 托盘状态通知），默认勾选，说明写清关掉会失去什么。

### 热键占用检测
- C# `RegisterHotKey` 改为 SetLastError；失败取 `Marshal.GetLastWin32Error()`，`HOTKEY_FAIL label spec code`（1409 = 被其他程序占用）。toast 更具体：「…被其他程序占用；请换一个组合键，或关闭占用它的程序」/ 其它错误带 Win32 code。
- host 收 `HOTKEY_OK/FAIL/BAD`（`hotkeyReports`），新增 `/screen-act/hotkeys` 路由；设置页热键卡在改动后 ~500ms 拉取，当前 spec 匹配且 fail/bad 时在这个卡片下用醒目文案显示「哪一个键、为什么、怎么办」。`screen_act_check` 新增「全局热键」项：ok 显示已注册；被占用/格式错/无回传给 warn 与建议。
- 注：当前 profile 的 `hotkeysEnabled=false`，所以默认自检显示「全局热键：总开关关闭」——这是对的。热键冲突的 UI 端到端（真的用另一个程序占键）本次未演练；字段/路径已接、编译与重载通过。

### 验证
- `node --check index.js/client.js` 通过；overlay 编译 `overlay-f3bc1fda6d92.exe` 成功；插件重载 `screen_act_check` 全过（OCR 1971ms）；新增热键自检项正常输出；默认开关未改变既有行为。
- 未做：逐项在设置页点击切换并观察 overlay 的 5 个开关（默认全开路径不受影响）。下一次实机验收接着做。

## 0.33.8 — 对外介绍补上圆团设计

- 用户指出插件介绍没有讲圆团的设计。locale/package 的短简介现在直接写：三位小伙伴（初代圆团 / 星宝 / 云朵）、五套配色（初代绿 / 海盐蓝 / 雾紫 / 蜜桃 / 暖阳金）、六种状态表情，以及它是 screen-act 的“性格”。
- README 的「圆团」段从 5 条参数表扩成设计介绍：初代圆团的小泪滴、星宝、云朵各自的性格，五套配色与六种情绪，逐像素柔边 + 随色光晕 + 安静模式；设置里可实时预览。
- docs/DETAIL.md 第 4 节同步扩成圆团设计说明；英文 locale 简介同步（Original Blob / Star / Cloud · five palettes · six moods）。
- 仍是产品口吻，不写内部迭代和参数表以外的开发过程。

## 0.33.7 — 默认短名改为「主会话」；输入框真正垂直居中

- 用户选定接入的会话叫 **「主会话」**：`drawerLabel` 的默认值（Config schema、`readUiConfig` fallback、`normalizeDrawerLabel` fallback、drawer.js fallback、设置页默认/提示）全部从「对话」改为「主会话」；用户已自定义的值不受影响。完整会话名悬停/aria-label 不变。
- 输入框垂直居中：原 `#prompt` 高 24px、按钮 34px，`align-items:flex-end` 让文字比中心低 5px。改为 `height:34px; padding:5px 0; line-height:24px`（box-sizing:border-box → 内容 24px，与 34px 按钮同轴）；drawer.js 的自动高度从 `24/24` 改成 `34/34`（上限仍 104，多行仍增高）。
- 实测：OCR「发送消息」文字中心 y=723，UIA 输入框矩形中心 y=722.5；点击输入框→foreground=overlay 进程（pid 20848）→SendKeys `123`→UIA value=123；Shift+Enter→value 两行、输入框高 51→87（34→58 CSS）；UIA 清空后 value 空、高度回 51；聚焦/防挤压/默认「主会话」均正常。`screen_act_check` 全过。
- 插曲：自动化测试点输入框时，PowerShell 是 DPI-unaware 的 SetCursorPos 会把物理坐标缩放（需用 ÷1.5 的逻辑坐标）；`SendKeys('hi')` 会触发中文拼音候选让 TextInputHost 暂时成为 foreground，不是焦点修复坏了；切回数字/拉丁并清空后正常。**这些只是测试环境现象，没有留在产品里**（无 debug/临时状态）。

## 0.33.6 — 抽屉输入框真正能打字（焦点修复）

- **现象**：点抽屉底部输入框后打不了字。
- **根因（已实测）**：overlay 是 `WS_EX_NOACTIVATE` 浮窗。鼠标点进 WebView2 子窗口时，Windows 不会把 overlay 进程带到前台；`GetForegroundWindow` 仍是 DSH 主窗，键盘事件就送不进去。用正确的物理/逻辑坐标把光标停在输入框上并点击：foreground 仍是 DSH（pid 9720）；手动 `SetForegroundWindow(overlay)` 后再点，`SendKeys('test')` 成功让 UIA value 变成 `test`。
- **修复**：drawer.js 在 document 上捕获 `pointerdown`：目标落在 `input / textarea / select / [contenteditable="true"]` 时发 `chrome.webview.postMessage('focus')`；C# WebMessageReceived 收到后 `Native.SetForegroundWindow(Handle)` + `drawerWeb.Focus()`（不改 NOACTIVATE、不抢空闲焦点）。`OpenInputBar()` 的抽屉分支（Ctrl+Alt+Space）也补 `SetForegroundWindow` 再 focusInput。主输入框、追问、问题卡自定义答案等所有输入框统一适用。
- **验证**：重载后，正确点到输入框→foreground 变为 overlay 进程（pid 31196）→ SendKeys `test` → UIA value=**test**；已用 UIA ValuePattern 清空。`screen_act_check` 全过。
- **停止生成按钮**：不是做没了。`stopBtn.hidden = !state.busy` 是原设计：正在处理/思考时显示在顶栏右侧（红色■），空闲隐藏；v0.33.5 截图的忙碌预览也可见。无需代码改动；若希望常显或加文字，可以再说。
- 说明：上一轮验证时我的 PowerShell 是 DPI-unaware，SetCursorPos 把光标放在屏幕右边缘（1706,730 逻辑）没点到输入框；本轮用 UIA 物理矩形 ÷1.5 得到逻辑 (1441,487) 才真正点中。

## 0.33.5 — 抽屉短名可自定义 + 顶栏防挤压

- 新增 `drawerLabel` 设置（「界面与显示 → 抽屉显示名」）：默认「对话」，2–6 个字；留空 / 不足 2 字回默认，超过 6 字截到 6 个字符。失焦保存，Enter 也触发失焦。
- 抽屉顶部空闲时显示 `drawerLabel`，不再直接用会话真实标题。真实完整名挂在 `title` 属性（悬停显示「当前会话：…」）与 `aria-label`。所以会话名再长也不会改变顶栏布局。
- **同时修了顶栏两个真实的挤压源**（实测 drawer CSS 视口 280px、DPR 1.5）：①中栏原本固定 96px、标题 15px，放不下 6 个汉字；现 `#title` 14px、中栏 96px → 6 字宽 84 + dot 7 + gap 4 = 95；②权限药丸原来 `max-width:128px`，而左右列只有 74–80px，会向中栏溢出；现 `.top-left{width:100%}` + `#permission{max-width:100%;min-width:0;overflow:hidden}`，并收紧 padding（0 8px）、gap（4px）、字号（11px）、图标（12/8px），让「完全权限」在 80px 列里完整显示。
- 实测（临时 idle/6字/几何回报，测完已还原清理）：`innerWidth=280`，`title width=84 = scrollWidth 84`，`dot 7`，中栏 `96`；`permissionName width=44 = scrollWidth 44`；截图为 `bench/_103_header_six_after_fix.png`。drawer.js 临时强制 idle/6字/debug-geom 已移除（grep=0），host 的 debug 分支已删。
- `drawer.css`/`drawer.js` 缓存串升到 `0.33.5d`（迭代中 0.33.5/5b/5c 已加载过，必须用新 URL）。

## 0.33.4 — 「发送消息」空态占位居中

- 抽屉输入框的「发送消息」在**空态**（`:placeholder-shown`）居中：话筒与发送两端平衡，不与左端话筒挤在一起。
- 一旦有文字，`text-align` 立即回左对齐——聊天输入仍然按正常阅读对齐；语音「正在识别… / 正在朗读…」与追问提示沿用同一空态居中规则。
- 只改一行 CSS，无额外元素、无动画；node 语法检查与重载后抽屉截图验证见 `bench/_097_drawer_placeholder_centered.png`。

## 0.33.3 — 抽屉输入框称呼中性化

- 抽屉输入框 placeholder / aria-label 从「给助理发消息…」改为「发送消息」。理由：设置页统一叫「小助手」，而实时唤醒词（如改成「老弟」）可变，输入框不应绑定任何称呼。
- 普通态、清空「追问这条回复」后的恢复态、语音状态恢复普通态三处同步；追问态「追问这条回复…」不变。
- 两处无消息空状态改为「还没有消息。在下方发送消息，开始对话。」，不再写「给助理说点什么」。

## 0.33.2 — 对外文案重写（产品介绍，不是开发记录）

- 用户可见名统一为 **screen-act**：`locale/zh.json` / `locale/en.json` 的 `meta.title`、README 标题、DETAIL 标题、Host 注释；package description 也改为 screen-act。
- 重写两套 locale 简介：从「本地 OCR 的精准眼睛」的说明升级为产品介绍——「让 AI 在桌面上看得准、指得清、叫得应。本地 OCR 读字并给出精确坐标（0 API token）；看屏光、会回应的圆团与对话抽屉、猫爪提示，把它的注意、步骤和回应变成看得见的桌面体验。」英文同步。
- 重写 `README.md` 与 `docs/DETAIL.md`：只讲最终形态的功能、设计、创意与用法（看屏/看屏光/猫爪/圆团/抽屉/让路与抢输入/语音、设置、设计原则、边界）；去掉「审美打磨」「v0.xx 修复」等版本流水账与内部实现细节。CHANGELOG 继续保留完整历史；旧 README/DETAIL 归档到 `internal/README-legacy-0.33.1.md` / `internal/DETAIL-legacy-0.33.1.md`。
- 新增 `internal/COPY-GUIDE.md`：以后每次更新都要同步维护用户向的标题/简介/详情/README，保持「产品口吻、最终形态、功能+设计+创意+用法」，不要暴露迭代过程。

## 0.33.1 — 看屏光分色：薄荷绿 = 本地 OCR，琥珀金 = 原生看图

- **三色语义**：薄荷绿 `(52,211,153)` = 本地 RapidOCR 识屏；琥珀金 `(255,188,84)` = 原生视觉看图；官方 CUA 读写窗口的钴蓝窗框不变、也不属于看屏光。
- **LookGlowForm**：`GLOW_R/G/B` 改为 `OCR_*` / `NATIVE_*` 两套调色板；新增 `ShowLook(mode, ttlMs)`：已在亮且不在淡出时只续时+换 target 色（不重置亮度和相位，避免闪断），Tick 里对 RGB 做 0.2/30ms 的缓动（约 0.3s 90%）再乘原 alpha 几何；`LOOK OCR <ms>` / `LOOK NATIVE <ms>` 命令，`0` 仍淡出。
- **host `withLookGlow`**：`screen_look` 期间先发 `LOOK OCR 15000`；结果 `nativeVision.used === true`（OCR 不可靠自动回退原生看图）时发 `LOOK NATIVE 5000` 并不再立刻清灯。普通 OCR 结束仍立刻清。若之后紧接着有本地 OCR，会从金平滑切回绿。
- **直接原生看图**：`tools/pre-execute` 对 owner 的 `read_image`（及 `inspect` 工具名，如未来有）发 `LOOK NATIVE 2400`；`cua_run_code` 的 arguments 文本里检测到 `inspect(` 也会发 2.4s 金（启发式，可能按参数注释误触发）。
- **HUD**：`screen_hud({action:'glow', ms, mode:'ocr'|'native'})`，默认 ocr；返回文案明确写「本地 OCR（薄荷绿）」/「原生看图（琥珀金）」。`screen_look` 的 tool description 与旧“琥珀金 OCR”注释已更正。
- **实测**（屏幕 2560×1600，同一位置边角采样）：
  - 手工 OCR 光：`(0,800)=[38,110,84]`，`(1000,0)=[32,64,52]`（绿调）；截图 `bench/_090_glow_ocr_mint.png`。
  - 切 native 光：`(0,800)=[70,57,38]`，`(1000,0)=[82,65,41]`（金调）；截图 `bench/_091_glow_native_gold.png`。
  - `read_image`（paw-128.png 原生小图）hook → 边角 `[117,90,50]` 金。
  - `screen_look` 对 paw-128.png 只读到 1 行低置信 → 自动回退原生看图 → 边角 `[190,142,67]` 金。三条自动/手工路径颜色都对。
- **限制**：颜色仅区分「怎么看屏」，还不是可调设置项（开关/配色方案留在 P1）；`inspect(` 检测是字符串启发式，未单独真机验证；直接 `read_image` 任何图片都会亮原生金（不限于屏）。

## 0.33.0 — 置顶让路、抢输入、新猫爪、OCR 尾项

### 1) 全屏/置顶遮挡让路
- 每 220ms 看一次前台与 z-order：外部前台窗**真的盖满它所在显示器**（或系统报 D3D/演示全屏，QUNS=3/4）→ 主动让路：圆团、气泡、抽屉、输入条、看屏光、猫爪都收起，退全屏后自动恢复。外壳类（Progman/WorkerW/任务栏）不算全屏；普通最大化（留任务栏）不算，**窗口化 topmost（如腾讯会议）也不让路**。
- 窗口化 other-app topmost 压住圆团时：立刻 `SetWindowPos(HWND_TOPMOST)` 重举（不等 700ms 定时器）；z-order 枚举发现仍被外部窗遮挡也立刻重举。保留原 700ms topmostTimer。
- 状态兜底：被遮挡/正在让路时显示托盘图标，tooltip 显示 `screen-act · 处理中… / 已完成 / 空闲`；忙→闲弹托盘气球「回复完成（圆团暂时让路中）」。正常可见时托盘隐藏。
- 实测（合成窗口，不是 mock）：① 蓝屏全屏窗覆盖 2560×1600 → 截图中圆团/气泡完全消失；约 1.5s 后窗口退出、前台回 DSH → 圆团恢复。② 850×520 橙色 topmost 窗（SetWindowPos 成功 ex=0x10028）覆盖圆团 → 截图里圆团和「正在处理…」仍在橙窗上方（重举成功）。③ 普通最大化 QQ（留任务栏）→ 圆团正常盖在 QQ 上。④ 全屏窗口关闭后前台/遮罩状态都恢复。
- 备注：Windows 的 `Form.TopMost` 在本机 PowerShell/WinForms 测试里不可靠（属性 True 但 WS_EX_TOPMOST=0），测试夹具用 Win32 SetWindowPos；产品自己的 overlay 一直用 SetWindowPos。

### 2) 抢鼠标/键盘：cua_run_code 前让路
- overlay 安装 WH_MOUSE_LL / WH_KEYBOARD_LL（低级钩子），只把**非注入**的输入算作真实用户输入（过滤 LLMHF_INJECTED / LLMHF_LOWER_IL_INJECTED / LLKHF_INJECTED）；每 200ms 写 `INPUT_IDLE <ms>` 给 host。钩子失败时 fallback GetLastInputInfo（这时不能排除注入）。实测：注入 mouse_event 抖动 1.8s，idle 从 10859 连续涨到 13984（不重置）；hooks=1 mouse=True kbd=True。
- host 注册 `tools/pre-execute`：owner 的 `cua_run_code` 发起前若真实用户输入 <600ms，先等最多 1.2s；仍不静 → `kind:'deny'` 并 SAY 气泡「你接管鼠标啦，我先停手，等你～」+ STATUS「先等你忙完」；reason 要求模型不要再重试、等用户停手/发话并 screen_look 重看屏后再继续。其它工具和其它会话不受影响。
- 实测：临时让 overlay 报 INPUT_IDLE 0 → `cua_run_code` 被 pre-execute 拦下（Error 文本如预期），随后截图出现「✋ 先等你忙完」气泡；删掉临时开关恢复空闲后 → cua_run_code 正常返回 `{platform:'windows', sessionLocked:false, methods:25}`。官方 CUA 自带的 inputGap 检查仍保留（show off，activate 1s keyboard wait 4s，useSystemInput 500ms/1s all）。

### 3) 猫爪 & 气泡视觉重做
- 新 `paw-128.svg/.png`：原创胖圆掌垫 + 四趾豆、奶白外沿、深棕 4.6px 轮廓、粉桃渐变、高光；`paw-shadow.png` 预烘柔影（sharp blur）。旧的 paw-48.png 留作 fallback。
- `DrawCursor`：CURSOR_H 48→58，改 HighQualityBicubic + AntiAlias（旧的是 NearestNeighbor 放大 48px 二值 alpha 像素图），出现时 190ms 0.84→1 弹跳；涟漪改粉白双环（抗锯齿）。
- 提示气泡 `DrawPill`：柔影、暖白底、淡粉细边、左侧 22px 迷你猫爪图标；尾巴从硬三角改成两颗白圆点。圆团说话气泡 `DrawCompanionBubble` 也用柔影/淡粉边/白圆点尾巴。旧未调用 `DrawSayBubble` 同款样式保留。
- 实测截图：`bench/_071_new_paw_hint_zoom.png`（新爪子+带爪图标的提示气泡）、`bench/_074_say_bubble_zoom2.png`（说话气泡+双圆点尾巴）。临时把 labelLife 设 120s 抓图后已恢复 1500ms。
- 参考/灵感：Phosphor paw-print-fill（MIT）、dsh-cursor-theme（MIT）、cursor-highlighter-public 的点击环、highlight-pointer 的指针高亮；新 paw 为自行绘制的形状，没有复用新素材。

### 4) OCR 尾项
- query 未命中：在返回中增加 `nearQuery`（top3 行，带 text/x/y/score/confidence），并在 text 中追加「🔎 没命中「…」；最接近的几行（相似度，可直接拿坐标试）」。复用 canonSimilarity；包含关系给 0.98/0.85。`look`（formatLines）和差分/全屏的 `withOcrReliability` 两条路径都接上。
- CUA 截图整张透明/均匀色时：`analyzeShotForBlank` 判 blank → `gdi-capture.ps1/mjs` 本地重截：按 `screen_look.window`（没给用前台窗）EnumWindows 找标题，PrintWindow(PW_RENDERFULLCONTENT=2) 优先，空白再屏幕 BitBlt；两次仍空白则报错。JS 用新图继续走 `look`/`lookDelta`/`targets`/`marks`，返回 `gdiFallback {used,method,title,windowRect}` 和提示文字（坐标属于 GDI 图）。不动 elements/grid/crop 的早退路径；nativeVision 回退也用 GDI 图。
- screen_look 描述与 window 参数说明已更新；只在空白时触发，正常截图无额外 OCR。
- 实测：纯白 900×600 假截图 + window "DeepSeek Harness" + query "工作台" → `RapidOCR 2582×1550 · 6 行`，命中 (507,110) 工作台 等，并返回「↪ ... GDI ... printwindow ...」；直接 `look` query "点这里，看看旧猫爪" → 0 行，nearQuery 给 (591,385)「点这里，看看新猫爪」88%。

### 已知限制
- 全屏让路只在**前台窗口**覆盖所在显示器时触发（不是全系统 any fullscreen 自动）；多显示器按目标窗口所在显示器判断。UWP/shell 特殊类可能不精确。
- 让路/被遮挡时的状态兜底是托盘 tooltip + 完成气球；Windows 隐藏图标设置可能把新托盘图标收进溢出区。
- 读屏光等其它全屏窗口检查本次未单独验证；本次已测 QQ、合成全屏、合成 topmost。
- 抢输入钩子在 Windows 安全桌面/UAC 下不工作；若安装钩子失败则退回 GetLastInputInfo（不能滤注入）。工具层阻挡只在 cua_run_code 发起前，进行中的官方 CUA 仍依赖其自带 inputGap（它会按 500ms/1s 拒绝系统输入）。

## 0.32.2 — 重启后的标题与顶栏小修

- **英文标题**：DSH 重启后 `ownerTitle` 初始为空，`pushDrawerState` 的 fallback 用了 `shortSessionId(ownerSession)`（一串 `session-…`），要等 `verifyOwnerStillExists()` 首次成功（watch 为 15s 周期）才变回中文会话标题；所以会出现“先英文、自己又好了”。改为 `title: ownerTitle || '工作台'`，标题未加载时不再闪英文会话 ID。
- **权限药丸被截断**：重启后 DSH 的会话权限可能是「工作区内修改」等较长名称，`#permission` 的 `max-width:104px` 把文字切成了「工作区内…」。放宽到 128px（左列仍有 146px），顶栏保持对齐；完整名也仍可从 title/tooltip 读到。
- 小检查：重启后 `screen_act_check` 全过（OCR 706ms）、voice 空闲、`drawerOpen` 正常展开、权限菜单显示正常；DSH 窗口现在是窗口化而非最大化，圆团仍按保存的屏幕坐标在右侧（所以看起来相对窗口偏右）。

## 0.32.1 — 修掉抽屉“一会黑一会白”

- **根因（已实证）**：插件热重载（plugin_manager 禁用/启用）时，`ensureStreamFollow()` 启动的 `sessionController.follow` 异步循环没有被 abort。旧 host 实例留在内存里继续 `scheduleDrawerPush()`；它清理时 `screenConfig=null`，`readUiConfig().drawerTheme` 回退 `auto` → `readDshTheme()` 读到 DSH 的 `ui-theme preference: dark` → 旧实例持续发出 `theme:dark` 的旧 state。新实例同时发 `theme:light` 的 state，两帧交替 → 抽屉的 `data-theme` 在 light/dark 间闪。暗帧截图里的 `capture exited`、旧 token 与旧消息正是旧实例的冻结状态；“DSH 跑命令/快速出字”会触发旧 streamFollow 的帧。
- **修复**：`ctx.effect` cleanup 中 `streamFollow.abort.abort()`、`gen++`、`running=false`、`text=''`，并 clear `drawerPushTimer` / `chatPushTimer`；`streamFollow` 不再泄漏。state 加 `viewProtocol: 2`，drawer 的 `apply` 丢弃没有 `viewProtocol:2` 的旧 state（既挡住现有泄漏实例，防线也更硬）。父 overlay 的 60fps 未被改成节流（A/B 的暂停/15fps 已全部还原）；额外保留：`apply` 不再 stringify 整份 state、layoutSig 只比较小字段 + `itemsRev`（每 push 少两次几百 KB JSON 分配）；`data-theme` 同时写 html 且给 html 显式同色背景作防御。
- **A/B 与验收**：亮度采样器（120ms，500×680 区域）修前在真实流式 30s 内多次掉到 46–66（白约 190）；修后同一路径 32s 182 个样本 **min 184 / max 189.8，0 次暗帧**。`WindowFromPoint` 暗帧时仍是我们的 msedgewebview2（不是 DSH 覆盖），暗帧截图显示的是 dark 主题的当前文字 → 证明是主题翻转而非黑屏/遮挡。theme-report 的 dark state 缺 `itemsRev`/`question`，light state 有，坐实旧 host 实例。
- **遗留**：当前 DSH 进程里可能还残留之前泄漏的旧 host 循环（已被 viewProtocol 过滤，不再可见地闪）。**建议下次重启 DSH** 把它们彻底清掉；从现在起的插件重载不会再泄漏（cleanup 已 abort）。临时调试探针/日志已删除。

## 0.32.0 — 抽屉四件套

### 问题卡 / 审批卡
- host 在 apply 时以 `{prepend:true}` 挂 `user-questions/request`、`approval/request` waterfall，仅认领 `agent.id === ownerSession` 且 overlay 在跑、showCompanion 未关的请求；其它请求一律 `next()` 交还原生 UI。
- 问题卡：多题分页、header/detail、单选（role=radio）、多选（role=checkbox）、自定义回答、取消、上一题/下一题/提交回答、校验拦截、host 错误回显；题目文本全部 `textContent`。答案按 `{answers:[{id,selected,custom?}]}` 回传；取消/abort 构造 `UserQuestionError`（`ASK_CANCELLED` / `ASK_ABORTED`）；owner 切换时把 pending 交还 next()，插件卸载时清理。
- 审批卡：显示 toolName 与 displayReason（优先 zh-CN/zh/... 或 reason），按钮「拒绝」→`rejected`、「允许本次」→`allowed-once`；signal abort →`cancelled`。gate 走真实 `onApprovalRequest` 路径。
- 请求到来自动 `DRAWER 1`；状态放进 CHATJSON 的 `question`/`approval` 字段；drawer 的 `action|base64(json)` 经 C# WebMessageReceived → stdout `CHAT_ACTION` → host 处理。
- 截图发现并修：题卡把 transcript 压矮时「回到底部」浮钮会盖住关闭 X → `updateJumpButton` 在 `transcript.clientHeight < 140` 时隐藏。

### 附件与图片预览
- `applyTranscriptEvent` 现在解析 user/assistant 消息及 tool/result 里的 `image` / `file` 块（剪贴板图片同样落成 image attachment）；`_collectMedia` 保留 attachmentId/mediaType/宽高/bytes/name（每项上限 8）。
- 附件缩略图走真实 `ctx.get('attachments').readImage(ref)` → sharp rotate/resize(512, inside) → PNG；cache 按 attachmentId，异步完成后 schedule push。缩略图数据用 `CHATASSET base64(id) base64(dataUri)` 只发一次，overlay 内存缓存并在 WebView 导航完成时重放（避免每次流式 push 重发 base64）。
- drawer：user/assistant/tool 内显示图片网格（1 张单列、多张两列），未就绪有 loading 占位；点开灯箱（整窗遮罩、完整图、名称/尺寸、关闭、点背景/Esc 关闭）。文件块显示扩展名图标+文件名+大小，点击经 CHAT_ACTION `open-attachment` 用 `attachments.fileHostPath()` + explorer 打开。

### 更丰富的工具卡 + 代码高亮
- 离线打包 Highlight.js v11.11.1（BSD-3，127KB，36 种语言）；浅/深两套 token 配色。md 围栏代码块带语言标签、复制按钮；```json 等能高亮。
- 工具专用卡：pwsh/bash→终端（命令 + 输出，等宽高亮，可复制），read→路径+内容，write/edit→路径+写入内容/替换前/替换后，apply_patch→diff/结果，grep/glob→模式+范围+结果，web_search/web_fetch→查询/链接+结果，screen/hud→说明；其它工具显示参数 + 自动识别 JSON 的结果（全部 codeBlockNode 可复制），底部有折叠的完整参数 JSON。
- `read_image` / `modlens_read_image` 映射为「读取图片」；工具结果里的 image 块也显示网格/灯箱。

### 消息级操作 + 滚动
- 每条有文字的 user/assistant 消息下面加「复制」；assistant 再加「追问」→ 输入区上方出现上下文条（引用摘要 + 取消），发送时自动前置「追问你刚才这条：\n「摘要」\n\n…」。
- 复制用 `navigator.clipboard.writeText`（失败回退 execCommand textarea），成功后按钮文字临时变「已复制」并出现 toast；所有代码块有各自复制按钮。
- 「回到底部」浮钮：用 followBottom 跟踪；用户上滚后不再抢滚动位置（render 保存 prevScrollTop），流式/新消息期间按需滚动；点浮钮平滑回底。旧 `stick` 局部变量移除。

### 验收（v0.32.0 实测）
- 真 `ask_user_question` 工具（不用 mock）：host 日志 claim 成功，抽屉出现 1/1 题卡（截图 `_043_question_early.png`），人工与自动脚本点「测试通过」→ host 收到 `question-answer` → 工具返回 `{"answers":[{"id":"...","selected":["测试通过"]}]}`。选项按钮加 `aria-label="选项：…"`（无障碍，也避免 UIA 误命中思考折叠行）。
- 审批：通过临时 test hook 调真实 `onApprovalRequest` gate 显示审批卡（截图 `_047_approval_full.png`），UIA 点「允许本次」→ `allowed-once`。
- 图片/文件：`attachments.saveImage/saveFile` 生成真实资产并按 user/message 形状注入（临时 hook，已删）；截图确认缩略图 460×680 + TXT chip 渲染，UIA Invoke 打开灯箱、关闭成功。
- 消息操作：UIA 点「复制」剪贴板从占位变 15 字自检消息；点「追问」出现取消追问条并可关闭；ScrollPattern 调整后确认回到底部可用。
- **长回复流式验收**：后台 UIA 文本监控（每 ~150ms 采样，42s）启动后，本模型输出一段约 2500 字的长正文：8.266s 监视器已读到中间句「让增长的层次更明显，我接下来会把这一轮已经完成的内容按条理铺开。」，11.628s 读到更后面的「围栏代码块会带语言名和复制按钮；行内工具代码块也能单独复制。」，最终 UIA 树读到结束标记「——流式验收·完——」；监控 `END samples=184 changes=41 finalSum=6815 durationMs=42049`。确认 `streamFollow` 分段推送 + `renderStreamingOnly` 生效、结尾完整落地。UIA 在 DOM 重绘瞬间偶有 `sum=0` 的树空洞，是无障碍快照竞态，不影响画面。
- 最终 `screen_act_check` 全过（OCR 865ms，overlay pid 30504）；当前配置保持用户选择：`companionColor: original`、`companionShape: blob`、`glow: soft`；`voiceEnabled: true`（用户重新开启语音测试）、`voiceMode: button`；`hotkeysEnabled: false`。临时自检入口/诊断日志已全部删除；测试用 maxMessages 220 已还原 80。

## 0.31.1

- 让桌面光晕与设置预览一致：预览里的光由 **radial 底色光 + `drop-shadow(0 4px 8px <本体色> 30%)` 贴形柔影** 两层叠加；之前 overlay 只有很弱的径向高斯，所以显得没光。现在 `GetCompanionShadow` 按 (款式/表情/配色/光晕档) 生成并缓存 96px alpha 的高斯模糊剪影（sigma8/9，下移4，柔光30%/亮一点46%），绘制时随缩放/回弹/悬停同步；径向底色光降到 22%/32% 与预览的 24% 对齐。截图对比：雾紫云朵桌面已出现与预览一致的紫色柔光。
- 保留用户当前选择（`companionColor: lavender`、`companionShape: cloud`）不做重置。

## 0.31.0

- **桌面圆团不再像素化**：主 overlay 从 `TransparencyKey` 色键透明升级为 **UpdateLayeredWindow 逐像素 alpha**（每帧画到 `Format32bppPArgb` 离屏位图 → 拷贝到 DIB → 提交）。`LoadBlob` 不再 HardAlpha 二值化，绘制从 NearestNeighbor 改为 HighQualityBicubic；所有素材的半透明边缘现在是真抗锯齿。主计时器直接调用 `RenderFrame()`（WS_EX_LAYERED 下不依赖 WM_PAINT），OnPaint 保留兼容调用。
- **光晕重做**：从 4×4 Bayer 抖动点阵改为真正的 8bit alpha 高斯渐变（柔光 maxAlpha .30/sigma18、亮一点 .46/sigma20，颜色跟 palette）；修复原 r=46 处 alpha 跳变形成的硬圆盘边界。此前 0.29.8 的命中底只在静止时绘制逻辑保留。
- **换色修正**：.NET `Color.GetSaturation/GetBrightness` 实际是 HSL，不是 HSV，导致海盐蓝被压成暗蓝；改用自写 RgbToHsv（V=max），tint 结果与目标色逐值一致（验证 ocean 采样 (45,135,219)＝target）；alpha 原样保留。
- **新形象**：自绘原创 SVG/PNG 素材 `星宝`（软圆五角星）与 `云朵`（软云），各 6 个状态表情（neutral/happy/joyful/grateful/thinking/surprised）共 24 个 asset 文件（svg+png）；沿用初代的脸与表情逻辑。新增 `companionShape: blob|star|cloud`（默认 blob），通过 CONFIG shape=… 热发；所有款式共用配色、光晕、动效。设置页「小助手的形象」加 3 张随配色变色的款式卡 + `款式 · 配色` 大预览 + 一键回到初代圆团。旧 `blob-*` 原始素材未改动。
- 实测：逐像素 alpha 下绿圆/海盐蓝/蓝星宝/蓝云朵均在桌面正确渲染（截图放大核对）；颜色采样对目标；圆团真实点击能打开抽屉（drawerOpen:true）；设置页款式切换、配色切换、回到初代圆团后均保存 `companionShape: blob, companionColor: original`；`screen_act_check` 全过。

## 0.30.0

- **小助手设置页重排**：顶部加 `SCREEN-ACT · 桌面小助手` 标题、当前会话/语音方式/形象速览 chips 与 7 段可点击目录（语音 → 接入会话 → 环境自检 → 小助手的形象 → 界面与显示 → 全局热键 → 启动与位置）。每段有 01–07 编号、标题、清楚的说明；`sa-card`、输入行 hover、主按钮、check 列表等样式一并重做。
- **文案清理**：去掉「开录」「添加模型（测试占位）」「抽屉只显示最近的文字消息」「上面三个全局热键可在全局热键里修改」等旧/含糊描述；语音、会话、自检、热键、启动各段改成面向使用的说明。移除全部「添加模型/测试占位」入口与代码。
- **新增「小助手的形象」**（`companionColor` 配置）：`original`（初代绿，保留）/ `ocean` 海盐蓝 / `lavender` 雾紫 / `peach` 蜜桃 / `amber` 暖阳金。设置页有真实圆团预览、五格色板、回到初代绿、环绕光晕、安静一点（减少动效）。配色/glow 通过 CONFIG 实时传给 overlay。
- **C# 圆团换色**：对 `blob-*.png` 绿色像素按 HSV 色相/饱和/明度换算到目标色（保留黑眼睛、蓝泪滴与抗锯齿边缘），六种状态表情一起换；光晕颜色也跟随 palette（缓存按 strength+color）。原始素材与初代绿完全保留。
- 实测：DSH 设置页真实渲染检查 01–07 区块；点海盐蓝后设置预览、状态 chip 与桌面圆团/光晕都变蓝；切回初代绿后配置为 `companionColor: original`、桌面恢复原版绿色。`screen_act_check` 全过（OCR 914ms）。

## 0.29.8

- 修「停止听写后顶栏显示英文 capture exited 且一直遮挡」：用户在听写中再点话筒/停止听写（`VOICE_TOGGLE`）时给 `voiceCancelRequested` 打标，`startVoiceListen` 捕捉到被杀的 capture 子进程时静默回到 idle，不再把内部英文错误当状态；tool 返回中文「已停止听写」，`lastTiming.error='cancelled'`。真实错误统一映射为短中文状态（没听到说话 / 说话太长 / 没听清 / 麦克风断开 / 识别不可用 / 语音失败），并 2.4 秒后自动回 idle，不再长篇停留遮挡顶栏。
- 修「拖动抽屉在灰色 DSH 上留白色划痕」：白色命中底只在 `drawerAnim==1 && !dragging && !settling && !pressedOnCompanion && glideVel≈0` 的完全静止状态画；拖动、按压、回弹、开合动画期间不画（有鼠标捕获/不需要命中，静止后恢复命中），WebView2 不再被滞后一帧的白底拖尾。原先 0.28.3 的色键穿透修复保持不变。

## 0.29.7

- 听写声波进一步收进底部输入条：`#voicewave` 从 composer 上方浮层移到 **话筒与红色停止键之间的文字区**（28 根蓝条居中，gap3），听写时临时 `prompt.style.visibility='hidden'` 隐藏 placeholder，彻底不盖正文；配合已放大的输入条蓝描边，形成「蓝话筒 / 蓝声波 / 红停止」集中在底部的单一视觉区。

## 0.29.6

- 听写声波加白色圆角胶囊底座 + 淡阴影（`#voicewave` 居中在 composer 上方），不再直接叠在正文文字上，作为独立的语音状态指示器出现；蓝条和形状不变。

## 0.29.5

- 响应“白色抽屉 + 黑灰内容太累、语音按钮也是黑色”的审美反馈，做一轮降噪：空闲话筒从深黑圆改成**浅蓝底 + 蓝色话筒线稿**（`color-mix(accent 10%, bg)`，hover 16%），听写时仍是实心 accent；send 未输入时从实心灰盘改为**透明 + 细描边**，减少两个圆按钮的黑灰重量。
- 动效主次：只在处理中（busy）和识别中（thinking）显示顶部旋转 spinner；听写/朗读时顶部改成**静态蓝点 + 文案**（不再转圈），把动态焦点留给声波和变蓝的话筒。
- light 正文 `--ink` 从近黑 `#15161a` 调成偏蓝深灰 `#1d2433`，muted `#646b7a`、faint `#989daa`，保持对比同时柔和一档。

## 0.29.4

- 顶栏留白再加：状态文案改短且去省略号（处理中 / 在听 / 识别中 / 朗读中），中组约 52px，权限药丸右缘到 spinner 约 28px CSS，转圈与「工作权限」之间明显透气。
- transcript 滚动条仍出现上下三角，是因为 `scrollbar-width: thin` 让 Chrome 改用标准滚动条、`::-webkit-scrollbar-*` 被忽略。去掉 `scrollbar-width` 后 webkit 6px 圆头细滚动条 + `::-webkit-scrollbar-button{display:none}` 生效，两个「角形」才真正消失。

## 0.29.3

- 修顶部转圈贴住权限药丸：336px CSS 视口下中列只有 96px，原「13px spinner + 6px gap + 正在处理…」实测内容宽约 99px，居中时向左溢出碰到药丸（像素实测间隙仅约 4px）。状态文案缩短为「处理中… / 在听… / 识别中… / 朗读中…」，spinner 12px、gap 4px、状态字 12px → 状态组约 60px，权限药丸右缘到 spinner 间隙约 23px CSS，仍严格居中。
- 隐藏 transcript 右侧滚动条的上下三角按钮（`#transcript::-webkit-scrollbar-button { display:none }`）——之前只藏了输入框的，这两个「角形」还在。
- 权限菜单加 160ms 的轻微弹出过渡（translateY + scale + opacity）。

## 0.29.2

- 实测发现 DSH 重启后的显示器缩放为 125%，WebView2 的 CSS 视口宽 336（不是 C# 的 420 px）。顶栏按 336 重算：左右 padding10、gap6、中列固定 96px（左右各 104px）→ 中轴严格居中；权限药丸 max-width 104、字号 11.5、盾牌 13、chev 9，可容纳「工作区内修改」；不再压住 spinner/「正在处理…」。
- tooltip 焦点修正：只在 `:focus-visible`（键盘）时显示；鼠标点击权限会立刻 `hideTip()`，新菜单不再被旧 tooltip 盖住（实测重开权限菜单三项全可见）。
- **OCR HMR 稳定化**：把 RapidOCR 引擎的 Promise 挂到 `globalThis.__screenActOcrEngine_v1`，插件 `close()` 只清 JS 状态/缓存不再销毁原生引擎（原实现每次重载都会重新创建 onnxruntime，几次后 Windows 报 “The operating system cannot run %1”）。独立 Node 模拟 close→重新 import→OCR 验证同一引擎可复用；DSH 重启后 `screen_act_check` 全过（1436ms），再重载插件一次后仍全过（OCR 744ms），确认 HMR 不再破坏 OCR。
- 停止朗读后调用 `syncVoiceWake()`，保证实时唤醒模式下打断/停止朗读后能自动回到待命。
- 资源版本 bump 到 0.29.2 绕开 WebView2 旧 CSS 缓存。

## 0.29.0

- **顶栏重做（三栏对称）**：`grid: 1fr auto 1fr`，左侧权限药丸显示当前权限名（完全权限/工作区内修改/仅可查看，带盾牌与 chevron，展开时箭头翻转），中间状态真正居中（空闲 点+标题，忙碌/语音 转圈+状态），右侧仅保留停止生成与收起；**移除 + 新会话按钮**。
- **输入区重做**：占位改回「给助理发消息…」并移除 textarea 的上下小箭头（隐藏 WebKit/Gecko scrollbar 按钮）；发送按钮改成线描上箭头 SVG；focused / listening / hover / active 均有过渡（scale、shadow）。
- **听写/朗读可停止**：listening 时发送位切为红色「停止听写」按钮，点击仍走 `voice`→`VOICE_TOGGLE` 杀 capture；speaking 时显示「停止朗读」，点击发 `speechstop`→C# `STOP_SPEECH`→Host `stopVoiceSpeech()`。mic 悬停态和 aria-label 也随状态更新。
- **按钮 hover 动效**：permission、close、stop、mic、send、voiceStop、speakStop 和权限菜单项都有 transition / 轻位移 / 阴影 / active 压缩反馈；键盘 focus-visible 蓝色 outline。
- **自绘 tooltip**：废弃原生 `title`（在 overlaid 桌面上会被 topmost 轮转压到底层/消失），改 `data-tip` + panel 内 `#tooltip` 绝对定位；160ms 延迟、边界 clamp、自动上/下翻转、pointerleave/focusout/scroll/click 隐藏；Escape 同时关权限菜单，点空白也关菜单。
- 权限菜单项的说明补充了本地别名 fallback（只读查看 / 工作区内修改等）。

## 0.28.3

- 修「重启后抽屉按钮按不了、点抽屉会穿透到 DSH」：`DrawChatDrawer` 在 WebView2 就绪时虽然不再画旧 C# 抽屉，但窗体是 `TransparencyKey` 色键分层窗，空出来的像素是透明的→Windows 逐像素命中测试仍把鼠标交给下面的 DSH（即使 `WS_EX_TRANSPARENT` 已清）。现在在 WebView 下面画一层 **同色圆角不透明底**（浅色 #ffffff / 深色 #17181c，半径与 WebView Region 一致 30px），只用于命中，不画文字按钮，因此不产生旧 UI 闪烁。Host 通过 `DRAWERBG light|dark` 传当前主题，READY 时重发。
- 修权限显示重启后变回「工作区内修改」：DSH 的权限是 `sessionProjections` 的 `permissions` 投影，真实读法是 `sessionProjections.getProjections(session, ['permissions']).values.permissions.currentValue`；之前误读 `state().permissions` 不存在，退回了旧 event。改为从 sessions/agents 找 Session 后读投影；权限相关事件后也重新同步。
- 实测：重启 DSH 后自检（含 OCR）全过；重载插件后 OCR 仍全过。真实鼠标点击「权限 ▾」→ 菜单显示 仅可查看/工作区内修改/完全权限；按钮显示「会话权限：完全权限」；`WindowFromPoint` 在抽屉内落在本 overlay 的 WebView，不再落到 DSH。

## 0.28.2

- 修 Silero `vad.front()` 的外部 buffer 在 `finish()` 里 `vad.clear()` 后可能失效的问题：改为 `vad.front(false)` 并复制 samples；声波 level 也可按 800 样本小块算（采集管道一次给大块时仍然工作）。
- 验证（新 Node 进程）：纯语音 WAV → Silero 0.48s 检出、1.79s 给出完整段；1s 本机环境噪声 + 语音 + 1s 噪声 → 噪声段 0 次误触发、1.47s 检出、2.78s 切句，使用与 DSH-Orb 相同参数。

## 0.28.1

- 权限控件修正：`permissionPresets.catalog()` 的 option 里 `name` 仍是 key（如 `workspace-write`），改为优先用中文映射（仅可查看/工作区内修改/完全权限/自动审查/自定义）；顶栏按钮收成「权限 ▾」以免挤掉「正在处理…」。
- 当前权限改用 `sessionController.state().permissions.currentValue` 同步（事件只是实时刷新）；修掉先前只按历史 permission/preset 事件推断导致显示旧值的问题。原生权限菜单已确认选项齐全，选择回「完全权限」后状态恢复 `danger-full-access`（期间误切了一次 workspace-write，已撤销）。
- 验证：闭合抽屉的实时模式显示圆团右上角蓝色「听」徽章（悬停提示「在听 · 说『老弟』」）；button 模式恢复；Silero VAD 的 `listen-test` 5 秒无语音会按 no-speech 结束（`captureInfo=silero-vad`）；抽屉听写时底部 28 根蓝条声波出现；停止气泡回到浅灰圆底+红方块图标。

## 0.28.0

- **Silero VAD**：语音录音换成 `sherpa-onnx-node` 的 `Vad`（Silero VAD model 从 DSH 的 speech-to-text 模型复制到 `lib/voice/kws/model/silero_vad.onnx`），沿用 DSH-Orb 参数：threshold 0.5、minSilence 0.5s、minSpeech 0.25s、512 window、30s 上限；共用一次加载的实例并 `clear()`，不再依赖固定音量阈值。`vad-record.mjs` 从同一 `dsh-orb-voice-capture.exe` 流收 16k float32，VAD 切出句子后返回 samples 并由 host 转 WAV → DeepSeek ASR；无语音 5s 超时。
- **底部蓝色声波**：`drawer.html` 的 composer 上方新增 `#voicewave`（28 根蓝条），`voiceState=listening` 时用 requestAnimationFrame 根据麦克风实时 RMS 的 level 动起来，识别中/朗读中隐藏；composer 在听写时加蓝色描边。
- **实时唤醒可见性**：Host 发 `KWS 1 <关键词>`；overlay 在圆团右上角画蓝色「听」徽章，抽屉关闭时也能知道它在等唤醒词；悬停气泡显示「在听 · 说『老弟』」。抽屉打开时由声波/状态显示。
- **权限入口**：去掉历史会话按钮（和历史菜单/会话切换 JS），顶栏改成真实权限下拉，数据来自 `permissionPresets.catalog()`；选一项 → `perm|<value>` → C# `PERMISSION` → Host `permissionPresets.setPreset({sessionId,preset})`；监听 `permission/preset` 事件刷新当前权限。新增 `state.permission`。
- **抽屉闪烁/拖尾修复（1）**：`DrawChatDrawer` 在 WebView2 就绪时只计算抽屉矩形并提前 return，不再在下面画旧 C# 面板——快速点击/拖动时不会透出旧灰色层、也不会拖出旧动画残影。（2）流式文本更新只修改 `.streaming` 节点，不重建整个 transcript；只有 items/状态等 layout 变化才全量渲染。（3）气泡里的「停」按用户要求改回与原生 DSH 一致的圆形红方块按钮（黑边? 浅灰圆底+红方块）。

## 0.27.3

- 真正修语音慢的根因：`lastTiming` 显示 `captureMs=15017`（跑满 15 秒上限）、`recordSetupMs=445`、`asrMs=933`、`sendMs=15`。实测本机底噪 RMS 600–1400，原固定阈值 350 让 VAD 永远认为在说话，静音 600ms 永不触发。`VoiceCapture` 改为前 200ms 底噪校准（`speechThreshold=max(350,噪声均值×1.6)`）+ 语音峰值相对静音阈值（`max(speechThreshold, peak×0.5)`），仍 600ms 静音收；`OK` 行附带 thr/peak。`lastTiming` 加 captureInfo 记录这些值。

## 0.27.2

- 修「改成老弟后喊它不生效」：`syncVoiceWake` 之前只要 `voiceKws` 在就 return，改关键词后 KWS 引擎没有重建，仍在听旧词「小助手」。现在记录 `voiceKwsKeyword`，设置里改了关键词（或模式/语音开关变化导致重启）就 stop→start，按新词重新建 KeywordSpotter。`screen_act_voice status` 增加 `wakeKeyword` 方便确认当前引擎真正在听的词。已用系统 TTS 合成「老弟」直喂 KeywordSpotter 验证命中（tokens l ǎo d ì），分词没问题。

## 0.27.1

- 语音提速第一步：`VoiceCapture` 说完后静音判定 900ms→600ms，停录后的固定等待 60ms→30ms（约省 330ms）；默认仍用 DeepSeek ASR（自检实测 DeepSeek 690ms vs 本地 SenseVoice 1888ms）。`screen_act_voice status` 新增 `lastTiming`：`wakeToStartMs`、`recordSetupMs`、`captureMs`、`asrMs`、`sendMs`、`totalMs`；`selftest` 也会显示识别耗时与 provider。

## 0.27.0

- 设置页「小助手设置」新增 **全局热键** 卡片：`hotkeysEnabled` 总开关 + `hotkeyInput` / `hotkeyVoice` / `hotkeyStop` 三个文本框（如 `Ctrl+Alt+S`、`Ctrl+Shift+F`；留空=关闭该键）。三个热键改成配置驱动：`applyOverlayConfig` 把规范化后的字符串随 `CONFIG hinput=... hvoice=... hstop=...` 发到 overlay，C# 用 `ApplyHotkeysFromConfig` 动态 unregister/register，不用重启；冲突时气泡提示「热键 ... 注册失败，可能被占用」。
- 默认停止热键改为当前空闲的 **Ctrl+Alt+S**（避免 Ctrl+Alt+X 再冲突）；默认输入 Ctrl+Alt+Space、语音 Ctrl+Alt+V。支持字母/数字/F1–F12/Space/Tab/Enter/Esc/Backspace/Delete/Insert/Home/End/PageUp/PageDown/方向键 + Ctrl/Alt/Shift/Win 组合。

## 0.26.12

- 修「气泡提示 Ctrl+Alt+X 热键被占用」：Ctrl+Alt+X 被另一个程序占用（1409）。停止热键改成候选链 Ctrl+Alt+X → Ctrl+Alt+S → Ctrl+Alt+Q → Ctrl+Shift+X，逐个 `RegisterHotKey`，第一个成功的生效；启动气泡直接提示「Ctrl+Alt+X 被占用，停止热键改用 Ctrl+Alt+S」。设置页 footer、screen_hud/start 文本和 README 同步说明。

## 0.26.11

- 圆团气泡里的「停」改回带文字的红字圆角按钮（中性浅灰底、灰边、`#d24b5f` 的「停」），不再是小红色方块——方块放在抽屉顶栏可以，放在气泡里像录制键、不明确；抽屉顶栏的 ■ 保留不变。气泡其余白底/圆角/旋转环设计保持。

## 0.26.10

- `screen_hud` 新增 `glow` action（`ms` 毫秒，默认 15000，上限 60000）→ 发 `LOOK OCR <ms>`，用于演示/测试绿色 OCR 看屏光；`glow ms:0` 关闭。

## 0.26.9

- 圆团气泡/状态重做视觉：`DrawCompanionBubble` 改为抽屉同款白底圆角卡片（#fff、#e4e3e6 细边、#15161a 正文、22px 圆角、去掉彩色渐变/光晕和尖角尾），状态圈换成和抽屉一致的蓝色旋转环（16px，浅灰轨道+90°/110° 蓝弧，800ms 一圈），「停」从粉色文字胶囊改成 26px 圆形按钮+红色方块；悬停「说句话」仍是轻蓝底蓝字。`BUBBLE_*` 全局换成抽屉配色。
- OCR 看屏光从琥珀金 (255,186,82) 改为薄荷绿 (52,211,153)，与圆团绿晕同一色系；`LookGlowForm.GLOW_R/G/B`。

## 0.26.8

- 修「思考时抽屉一闪一闪」：此前每个 `session/event` 都会触发 `CHATJSON`（且 `scheduleChatPush` 还会无条件再推一次），HTML 抽屉每次都 `replaceChildren` 重建全部 transcript，思考期间高频事件导致整窗重绘。现在 `applyTranscriptEvent` 返回是否真的新增/更新了可显示块，只有变动的 user/assistant/thinking/tool/result 才 `scheduleDrawerPush`；`scheduleChatPush` 不再无条件推 state；`refreshDrawerSessions` 只在会话列表变了才推；Host 用 `lastDrawerJson` 去重，HTML `apply` 再按 state JSON 去重一次；overlay READY 时清空 lastDrawerJson（重连后可重发）。

## 0.26.7

- 抽屉顶栏改为状态优先：空闲时显示蓝色小点 + 完整「工作台」；忙碌/语音时把标题换成 **CSS 旋转小圈 +「正在处理…」 / 「正在听…」 /「识别中…」 /「朗读中…」**。`#status` 从右侧挪到左侧活动区，不再挤压/截断标题，也更接近原来的转圈动画表达。

## 0.26.6

- 解决 150% DPI 下抽屉标题仍被截成「工…」：把 busy 状态文案从「正在处理…」缩为「处理中」，语音状态改「在听…/识别中/朗读中」，`#status` 限宽 88px + ellipsis；释放出的宽度给 `#title`。

## 0.26.5

- `#title` 加 `flex:1 1 auto` 并允许收缩，顶栏剩余宽度分给标题，不再出现「工…」省略号；资源版本查询串同步升到 0.26.5 防旧样式缓存。

## 0.26.4

- 抽屉顶部「停」「收起」改为 26px 圆形图标按钮（■ 停止生成 / × 收起）并配 aria-label，释放状态区宽度，让「工作台」标题完整显示；drawer 本地资源加 `?v=0.26.4` 防缓存。

## 0.26.3

- 新增 `drawerTheme` 设置（`auto` / `light` / `dark`，默认 `auto`）与设置页「小助手设置 → 抽屉主体颜色」下拉：可选「跟随 DSH」「白色」「深色」。`auto` 沿用 DSH `ui-theme`；白色是原来白底 #ffffff，深色是 #17181c。HTML 抽屉的 `state.theme` 按该设置计算；settings/document-updated 时立即 `scheduleDrawerPush` 刷新。当前为确认效果先把 profile 设为 `light`。

## 0.26.2

- 新增 `showInCapture` 设置（默认 `false`）与「小助手设置 → 在远程控制/屏幕共享时显示圆团」开关：关闭时维持原来的 `SetWindowDisplayAffinity(0x11)`（WDA_EXCLUDEFROMCAPTURE），截图/部分远控画面看不到圆团；打开时主 overlay、看屏光、旧 InputBar 都切回 `WDA=0`，远程控制能看到圆团/抽屉。CONFIG 指令加 `showincap=0|1`，修改即生效。

## 0.26.1

- 设置页分区名从「默认形象」改为「小助手设置」（`client.js` 的 `settings.section` label、页面 `<h3>`、aria-label，以及 host 自检/提示文字、README、DETAIL 中的当前称呼）。插件显示名、内部包名 `@local/screen-act`、路由和工具名均不变；`screen-act-default-look` 内部 id 也不动，避免已有配置失效。

## 0.26.0（语音段进行中）

- 设置新增 `voiceMode`：`button`（默认，点抽屉话筒键）/ `realtime`（本地流式 KWS 唤醒词，默认「小助手」）。设置页的旧「免手唤醒」勾选换成「语音方式」下拉；唤醒/插话关键词说明改成不再拼「你好」。
- 抽屉输入区加了圆形话筒键（SVG），点击发 `voice` → C# `VOICE_TOGGLE` → Host 调用现有 `startVoiceListen()`；再点一次 kill 当前录音。按钮模式下 UIA 实测：点击后 `captureBusy=true`，再点/等待后恢复 false。
- 本地 KWS：vendored `sherpa-onnx-node@2.0.4` + `sherpa-onnx-win-x64@2.0.4`、`dsh-orb-kws@2026.10.0` 模型、`pinyin-pro@3.29.5`、DSH-Orb 的 `dsh-orb-voice-capture.exe` + 4 个 DLL 到 `lib/voice/kws/`（独立 node_modules，不动工作区 junction）。`engine.mjs` 用 16k mono float32 → KeywordSpotter，`keywords.mjs` 从 DSH-Orb 移植（MIT）；默认词「小助手」→ `x iǎo zh ù sh ǒu`。
- `voiceMode=realtime` 实测：状态 `wakeListening=true / wakeReady=true / wakeKws=true / wakeKwsAec=true`（AEC 就绪）；播一条 Windows 中文 TTS 到扬声器未命中；把同一句话写 WAV 直接喂 KeywordSpotter 命中 `wake`（0.24–0.76s）。物理麦克风唤醒还没实测；测完已恢复 `voiceMode=button`，当前不会常驻占麦。
- 抽屉标题状态现在跟随 `voiceState` 显示 正在听… / 识别中… / 朗读中… / 错误；话筒键在 listening/thinking/speaking 时高亮。

## 0.25.0

- **对话抽屉改用 HTML/WebView2 渲染**（第一段）：新增 `lib/overlay/assets/drawer.html` / `drawer.css` / `drawer.js`；旧的 C# 手绘抽屉保留作 WebView2 初始化失败的 fallback。Overlay 从 assets 加载 HTML 并嵌入 WebView2，按抽屉矩形圆角裁剪；窗口隐藏/显示、拖动、点击外套逻辑沿用。
- **事件级 transcript**：改用 `sessionController.events({maxMessages:80})` 拉历史 + `session/event` 增量，整理成 `user / assistant / reasoning(thinking) / tool` 块：用户淡蓝气泡，助手正文 + token 用量（读取 `assistant/message` 的 usage.totalTokens），思考/工具调用是单行可折叠行，同段思考+工具归入「已调用工具，用时 X 秒」的可折叠过程组；工具行点开看参数/结果。
- HTML 抽屉有独立 composer：textarea + 发送按钮 → `WebMessage` → 原 `SUBMIT` 管线；「停」→ `STOP`；「收起」→ host `drawerOpen=false`。Ctrl+Alt+Space 在抽屉打开时聚焦 HTML 输入框，不再叫出旧 InputBar。
- 已验证：重载后 `screen_act_check` 全通过；临时关闭 WDA 抓屏看到实际 HTML 抽屉（标题/忙碌状态/收起/停/一行一条工具与思考/底部输入区）；恢复 WDA 并强制重载。WebView2 运行时用本机 EdgeWebView2 159，SDK（Core/WinForms/WebView2Loader）从本机 OfficePLUS 复制到 `lib/overlay/webview2` 并随 exe 缓存目录一起部署。
- 第一段还剩：权限/历史/新会话入口、Markdown/代码块/公式、主题跟随、正文逐字流式；语音重做尚未开始。
- 第一段继续：HTML 抽屉现在按 `ui-theme` 的 preference 切 light/dark（默认 fallback 系统）；助手正文支持轻量 Markdown（代码块、行内 code、粗体、标题、列表）；在底部显示后台任务状态行（◈ 后台 · 任务 · 运行中/已完成/取消/失败），当 `screen_act_background` 状态变化时刷新。
- 第一段继续：`sessionController.follow({assistantStream:true})` 订阅流式正文，`text-delta` 拼接成 `streaming` 字段推给 HTML 抽屉，底部显示正在生成的正文和闪烁光标；`end`/`turn/end` 清空，完成后的 `assistant/message` 接上最终正文。重载自检通过（真实流式效果还需在下一轮回合中确认）。
- 第一段继续：HTML 抽屉顶部加「◷ 历史」「+ 新会话」；历史菜单列出 `sessionController.list()` 的会话（标题/运行中/短 id），点击 `switch|sessionId` → Host `saveOwnerSession` 切换 owner 并重载 transcript；`+` → `sessionController.create({cwd})` 后切到新会话。它们都走真实 DSH 会话，不是装饰按钮。
- 深色主题截图检查：左上标题被状态区挤到只剩一个字（flex 收缩）→ `.top-left{flex:1}`；WebView2 默认白底在圆角外露白弧 → `html,body` 使用主题背景色；历史/新会话按钮截图确认可见，其余条目层级正常。
- 公式与网页加载：把 KaTeX 0.19.1 的 `dist`（CSS/JS/woff2 字体，62 个文件 1.37MB）复制到 `lib/overlay/assets/katex/`；抽屉改为 WebView2 虚拟域名 `https://screenact.local/drawer.html` 加载（`SetVirtualHostNameToFolderMapping`），外部 `drawer.css`/`drawer.js`/KaTeX 资源可正常加载。`mdToHtml` 在非代码段把 `$...$` / `$$...$$` 转成占位 token，`typesetMath` 用本地 `katex.render` 填入。UIA 已确认虚拟域名页面加载成功并查到「历史会话」「新会话」「给助理发消息」等控件；UIA 点历史出现真实会话列表（当前工作台/交流与学习/后台通道连通性测试/电脑助手…），激活当前会话条目后菜单关闭。

## 0.24.0

- **抽屉交互修补**：抽屉打开时圆团旁不再画任何气泡（悬停气泡、busy、toast 都不画）；点圆团或「收起」关闭，点抽屉外也会收起。修复顶部标题栏 / 收起 / 停 / 暂无消息因为 `DrawString(rect)` 给的矩形太矮而完全不显示的问题（改为点坐标绘制）。只把 `source.kind === 'user'` 的 user/message 送进抽屉，过滤掉 `<system-reminder>`、时间、工作目录、技能目录、工具通知等隐藏上下文。
- 语音输入现在会自动打开抽屉，标题区显示「正在听…/正在识别…/正在朗读…」和失败原因（不再依赖会被抽屉盖住的气泡）；overlay 会把 DRAWER_OPEN 状态回报 host。实测：点抽屉内消息不会关闭/漏点，点抽屉外会关闭。
- **再堵住「点抽屉里的气泡又冒出来」**：抽屉内按下鼠标起 2 秒内不再允许任何悬停气泡；抽屉收起动画没结束（drawerAnim≥0.05）时也不画气泡。
- **抽屉输入框不再叫出圆团旁的气泡**：点击抽屉底部的「说点什么…」时，原来的 InputBar 会切到 drawerMode（宽 388、高 38、不可见时恢复 620×50），停在抽屉底部、对齐它的输入区；不再定位在圆团上方或被抽屉遮住。关闭抽屉时同时收起 InputBar；InputBar 可见时抽屉不再重复画占位字。
- drawerMode 的 InputBar 使用与抽屉一致的深色渐变、边框和按钮配色；文本框背景/字色也跟着切，关抽屉后恢复原来的浅色圆团输入条。
- **修抽屉输入框闪烁/打不了字**：主 overlay 每 700ms 的 topmost 重举会把独立的 InputBar（同样 TopMost）压到下面，点击又落到主 overlay 上，只触发 Activate → 再被压回，于是闪、焦点也丢。现在 `ReassertTopMost()` 重举主窗后，若 InputBar 可见就再把它举回最上面。实测抽屉里 Ctrl+Alt+Space 后 200ms / 1.5s / 3s，InputBar（388×38，DPI 感知前 259×25）都在 overlay 之前、foreground 是 InputBar、键盘焦点是它的 EDIT 控件；WM_CHAR 往该控件写入 `abc` 后 WM_GETTEXT 读回 `abc`。
- **可展开工具卡**：工具行现在带 `▸/▾`，点击后原地展开完整参数（JSON 格式化，最多 1200 字）和对应 tool/result 输出（最多 1200 字）；再点收起。展开状态按 tool callId 记住，后续消息刷新/滚动不丢；鼠标点击命中用当帧图块矩形。布局为文本预留右侧箭头位置，避免压字。
- **双轨后台**：新增 `screen_act_background`（`start / list / result / cancel`）。`start` 用 `sessionController.create({cwd: owner cwd})` 建一个普通 DSH 会话，把任务作为 `queue` prompt 发过去后立刻返回；owner 会话继续正常聊天，不阻塞。后台会话出现在主窗口侧栏；`list` 看状态，`result` 用 backgroundId/sessionId 取回最后一段 assistant 正文，`cancel` 取消。已实测：创建后台会话、模型只回复「后台通道就绪。」、`list` 显示 done、`result` 取回正文。
- **对话抽屉**：单击圆团（不拖动）展开/收起贴在一侧的深色小窗；也可以 `screen_hud({action:'drawer', text:'open'|'close'|'toggle'})`。窗内显示当前 owner 会话最近 30 条内容块：你的话、助手正文、工具行（「工具 · 名字 描述」）。支持滚轮/上下按钮翻看、`停` 按钮、点底部输入区打开原来的输入条。160–220ms 从圆团侧面滑入；空会话、无会话也能打开。标题跟随「接入的会话」，不会串台；跟随 DSH 深色主题配色。
- **截图里看不到自己**：主 overlay、看屏光、输入条加了 `SetWindowDisplayAffinity(WDA_EXCLUDEFROMCAPTURE)`。`screen_look` / CUA 截图/录屏不再把圆团、气泡、抽屉、琥珀看屏光当成屏幕内容；用户肉眼和 UIA 不受影响。实测抓屏 OCR 从 89 行变成 66 行、「收起」等抽屉文字消失。
- **语音输入（Ctrl+Alt+V）**：按下开始录 16 kHz 单声道 PCM16 WAV，按音量 VAD 判断一句说完（约 0.9 秒静音自动停）；没有检测到人声时不调用识别器。录音走一行 `lib/voice.mjs` + `VoiceCapture.cs`（winmm + SoundPlayer，csc 按需编译），识别走 DSH 官方 `speechToText`（默认已就绪的 DeepSeek ASR，也可本地 SenseVoice），识别文字以 `sessionController.prompt({mode:'queue'})` 发到 owner 会话——和打字同一条路。`screen_act_voice` 工具可 `listen` / `listen-test` / `status` / `stop`。
- **语音朗读**：语音发起的这一轮在 `turn/end` 时，把最后一段 assistant 正文交给 DSH 官方 `textToSpeech`，播放的是临时 WAV，可被 `screen_act_voice stop` 立即停掉。打字发起的轮不自动读。`Config.voiceEnabled`、`voiceAutoSpeak` 可在「设置 → 默认形象 → 语音」开关。**默认不常驻占麦。**
- **免手唤醒（默认关，`voiceWake`）**：开启后在本机用 VAD 循环听；只有 `speech=1` 的句子才交给 DSH 语音输入（优先本地 SenseVoice（zh）；未就绪才用 DeepSeek ASR）检查关键词。默认关键词「小助手」→ 唤醒短语「你好小助手」；执行中听到「小助手」会 cancel 当前轮、等它停下再听新任务；「退下吧」会 stop。**防自听（第一版）**：TTS 播放和录音时停止监听、让出麦克风，不做完整 AEC，所以播报期间不能直接靠喊话打断（用 Ctrl+Alt+V / Ctrl+Alt+X）。默认关闭，开启会持续使用麦克风。
- **设置页**新增「语音」卡片（语音输入、自动朗读、免手唤醒、关键词）和快捷键提示；并修正语音服务自检：现在显示各识别/朗读 provider 的 phase 与下载百分比。为了语音能工作，当前 profile 启用了 DSH 官方 `voice-input-bundle` 和 `read-aloud-bundle`，并已下载准备本地 SenseVoice（约 239 MB）。`screen_act_check` 的语音项变为 ✅。**免手唤醒的关键词触发在本机用 TTS 播报回环未稳定命中（识别成别的句子），需要真麦再验；逻辑和 VAD→转写链路已跑通。**

## 0.21.0

- **接入会话（唯一 owner）**：圆团、气泡、输入条、热键和自动状态只跟随一个「接入的会话」。不再用会被任意会话覆盖的 `overlaySessionId`。留空时由第一次调用 `screen_look` / `screen_hud` 的会话自动接入，并把 id 写进 `Config.ownerSessionId`（有 configEditor 时持久化）；设置页多了「接入的会话」下拉，可以更换或解除。
- **阻止串台**：非 owner 调用 `screen_hud` 会被拒绝并说明当前接入的是谁、去哪里换；`screen_look` 仍是无状态本地 OCR，任何会话都能用、不会抢 owner（返回里会提示当前不是接入会话）。输入条/停 只发给 owner。owner 会话从会话列表消失时，15 秒内自动解除并提示。
- **环境自检**：新增 `screen_act_check` 工具、`设置 → 默认形象 → 环境自检` 按钮和 `/screen-act/selfcheck` 路由。检查平台、DSH 版本、Host 接口、接入会话、overlay、RapidOCR 自检图、当前 agent 的 `cua_run_code` 工具范围、以及当前模型的 `inputModalities` 是否含 image。模型没声明图片输入时提示“本地 OCR 仍可用、原生看图/自动补看不可用”，并给出处理方向，不自动改用户配置。
- `/screen-act/sessions` 路由给设置页提供可见会话（带标题/运行中），只允许同源请求。
- 自检在本机实际发现：当前模型 `zz2/deepseek-v4.1-flash-1214` 只声明 `text`（没声明 image）——说明这项检查确实能拦住会让用户困惑的环境问题。

## 0.20.3

- **看屏光再加厚一点点**：按反馈在 0.20.2 基础上再放大 10% 衰减尺度（`CORE_SIGMA` 1.38→1.52、`HALO_LEN` 4.32→4.75、覆盖 14→16px）。峰值亮度、颜色、流光速度和 140/240ms 淡入淡出不变。

## 0.20.2

- **看屏光加厚 20%**：按反馈把亮芯/柔光的衰减尺度都乘以 1.2（`CORE_SIGMA` 1.15→1.38、`HALO_LEN` 3.6→4.32、`GLOW_DEPTH` 12→14 覆盖范围），峰值亮度、颜色、2.2 秒一圈的流光速度都不变。仍在「细而不挡内容」的范围里。

## 0.20.1

- **看屏光重做（真·平滑流光）**：0.20.0 在颜色键主 overlay 上用 Bayer 抖动画的 30px 像素边被反馈「像圆团像素风、太厚、没动态」。改为独立的 per-pixel alpha 分层窗：32bpp 预乘 DIB + `UpdateLayeredWindow` 提交，真正平滑半透明。视觉改为细琥珀金芯线（约 1–2px 亮芯、12px 内快速衰减）、两道相隔半圈的光带沿屏幕四边绕行（2.2 秒一圈、带尾迹）、140ms 淡入 / 240ms 淡出。不再抖动、不再占 30px。
- 之前先用 GDI+ `Graphics.GetHdc()` 提交过一版分层位图：API 返回成功但屏幕上看不到，所以验证时看到的是测试手段 Win+PrintScreen 的白闪（那下不是光效）。改走 DIB 后，GDI 截图已实测能抓到暖色边光；同一轮里多次抓帧亮度位置在移动。调试用日志已移除。
- 主圆团仍是原颜色键 overlay；看屏光是独立窗口，点击穿透、不抢焦点，并跟随主窗口的 700ms 置顶重举。

## 0.20.0

- **看屏光**：`screen_look` 执行本地识屏时，屏幕四周亮起琥珀橙色的内发光（30px、Bayer 抖动渐隐 + 2px 外缘线；颜色键窗口不支持半透明，沿用绿晕的抖动做法）。结束时立刻熄灭；15 秒 TTL 兜底，插件异常退出也不会一直亮。不调用额外进程，不改官方 CUA 的钴蓝窗口框。
- **圆团置顶重举**：主 overlay 窗口虽然 TopMost，但腾讯会议等同样在 topmost 层的窗口后来获得前台时仍会盖住它。现在每 700ms 用 `SetWindowPos(HWND_TOPMOST, SWP_NOACTIVATE)` 把自己重新举到 topmost 层最上面；不抢焦点，也不激活圆团。
- 修复说明：已查证官方钴蓝边框来自 `@deepseek-ai/dsh-cua-animations` 的 `cua/operation-submit → settle`（CUA 读取/操作选定窗口后亮约 60 秒，轮次结束提前清）；普通 `read_image` 和 screen-act 的 `screen_look` 本来都不会点亮它。本版只给 screen-act 的 OCR 加了不同颜色的看屏光。

## 0.19.3

- **修猫爪提示残留**：`screen_hud hint/point` 的猫爪、涟漪和小字过去只有 `clear`/`stop` 才会消失，不清理就一直留在目标位置。现在三者共用 1.5 秒寿命，到点自动收起（仍可随时 `clear`）。`screen_hud` 的工具说明同步写明。

## 0.19.2

- **光标分工写进插件**：新增 `screen_hud({action:'hint', x, y, label})` —— 猫爪提示（只演示/指路，**不点击**）；`point` 保留为兼容别名。
- `screen_hud` 的说明写清：真正要点击完成时不要用猫爪，直接用 `cua_run_code` 的 `window.click` 等原生电脑操控，DSH 会自动显示蓝色窗口边框 + 虚拟指针（自动电脑操作动画）；同一个点击不要两个光标一起用。
- 「默认形象」设置页底部加一行提示：提示用猫爪（`screen_hud hint`）· 真正点击用 DSH 原生电脑操控的蓝色指针（自动显示）。

## 0.19.1

- **把「默认形象」挪到设置主界面**：改为注册 DSH 原生的 `settings.section` slot（id `screen-act-default-look`，label `默认形象`），设置侧栏里就能直接点进去。移除了 v0.19.0 放在「插件 → 识屏+自动化操作」详情页里的 `plugins.bundle.config` 入口，设置项不重复出现。配置读写仍走原生 `configForms`。

## 0.19.0

- **DSH 原生的「默认形象」设置页**：用 `dsh.client` + `client.js`，通过 `configForms.get('screen-act')` 和 `configForms.whileServed` / `plugins.bundle.config`（key = `@local/screen-act`）把卡片放进插件详情页；不是自建网页。参考了 `bowenliang123/dsh-context` 的原生设置页实现。
- Host 新增 `Config`（`@deepseek-ai/schemastery`，全 volatile）并成为 DSH 的 plugin Config：`autoStart`、`showCompanion`、`autoStatus`、`glow`、`reduceMotion`、`fontSize`、`resetPositionToken`。默认值完全等于 v0.18.3。
- 设置保存走 DSH 的 Config 表单（`configForms` 的 scope.set）→ 写入 profile patch；不用自建 settings.json。
- **随 DSH 启动**：默认开。插件 apply 时自动启动 overlay；`settings/document-updated` 让设置改动即时下发 `CONFIG` 到 overlay；`autoStatus` 关掉后不再发自动忙碌状态。
- **默认形象页**收拢所有圆团相关项：形象模型（「添加模型…」测试占位入口）、随 DSH 启动、显示圆团、自动状态跟随、绿晕（关/淡/明显）、减少动效、字号（标准/大）、重置位置；底部提示固定热键。
- **添加模型**：按要求只加浅的测试入口（按钮展开占位说明，不真的选模型/换圆团）。
- overlay 新增 `CONFIG` / `RESET_POSITION` 指令；支持 show / glow / reduceMotion / fontScale；减少动效会关掉入场缩放、回弹、悬停放大、转圈与浮动。
- 字体依赖 `@deepseek-ai/schemastery@3.19.0`；`client.js` 纳入 exports/files。

## 0.18.3

- 绿晕内圈（光圈与圆团之间）补一层半透明淡绿：4×4 Bayer 抖动、约 12% 像素着绿；外侧 46→53px 仍是 32%→0。圆团→淡绿底→光晕→透明的连续感。

## 0.18.2

- 圆团绿晕改成 **4×4 Bayer 有序抖动**：半径 46→53px，最高约 32% 像素着亮绿（55,186,112），用透明底色模拟最多约 32% 的「透明度」，远看像薄薄一层光。去掉会显粗的实色同心描边。

## 0.18.1

- 圆团绿晕收小：半径 56→48px、16 层，只留贴边一圈淡绿（不再是一大团）。
- 输入条去掉旧的 `Enter 发送 · Esc 关闭` 文案，换成可点击的 **发送**（蓝）/ **关闭**（灰蓝）两个 chip；沿用气泡 chip 的悬停动效（放大、上浮、颜色加深）。点发送=提交，点关闭=关闭；指针变小手；Enter/Esc 仍然生效。

## 0.18.0

- 字体换成 **MiSans Medium**（小米 MiSans，免费使用可嵌入）替换霞鹜文楷；更接近手机系统 UI：无衬线、中等厚度、清晰不尖锐。许可原文 `assets/fonts/LICENSE-MiSans.pdf`。
- 气泡玻璃感：浅色纵向渐变 + 顶部白色高光 + 冷灰边；气泡外围用两圈低对比实色外描边模拟淡淡白晕（颜色键窗不能半透明）。
- 圆团周围加淡绿光晕（12 层同心实色椭圆，深色主题下 64→48px）。
- 气泡里的 chip（说句话 / 停）悬停动效：整体放大 1.055 倍、上浮 1px、文字再放大、底色/边框/字色加深。
- 输入条也换成同套字体 + 渐变玻璃底 + 高光边。

## 0.17.0

- 去掉「双击圆团回右下角」（误触风险）；仍可拖动并记住位置。
- 修输入条关不掉：InputBar `KeyPreview=true` + 窗体级 KeyDown（Esc/Enter 在任何焦点下都生效）；失焦 `OnDeactivate` 自动收起并清空，结束和 DSH 输入框抢焦点的问题；Esc 关闭才把焦点还给之前窗口。
- 输入条改为贴圆团上方（没空间翻下方）并跟随拖动；打开时暂时隐藏其他气泡，不叠在一起。
- 字体换 **霞鹜文楷 Lite Medium**（LXGW WenKai Lite，OFL 1.1，lxgw/LxgwWenKai-Lite）替换寒蝉全圆体；许可文件随之更新。
- 悬停圆团时微放大 1.03（平滑），和气泡入场一起出现。

## 0.16.0

- **一只气泡**：圆团上方那只气泡统一吃掉 状态 / hover / say / toast；同一时刻只显示一只。删掉左侧双按钮条和屏幕右下角深色状态胶囊。悬停 180ms 才出。
- 气泡内嵌小 chip：空闲 hover → `说句话 ›`（整只气泡可点，打开输入条）；忙碌 → `停`（点击 = Ctrl+Alt+X 同一条全停）；点击「停」以外的气泡正文仍可打开输入条。
- 圆团所有气泡字体统一为 ChillRoundF；状态图标用着色后的深色 Phosphor；输入条 hint 也换同一字体。
- **圆团可拖动**：按住拖（5px 阈值）/ 60ms 临界阻尼弹簧跟随 / 松手收敛 + 1.03 落定回弹 / clamp 工作区 / 位置记忆 / 双击回右下角。
- 鼠标在圆团/气泡上时临时关闭 WS_EX_TRANSPARENT，让那一小块可点可拖；移开后恢复点击穿透。
- 入场动画：160ms，scale 0.92→1（origin 在尾巴尖）+ 滑 6px ease-out；状态/ toast 同套。

## 0.15.0

- **状态自动跟随**：`screen_hud start` 后每 600ms 读 `sessionController.state`（0 token）；running 自动显示「正在处理… · 队列 N 条」，空闲自动隐去；手动 `screen_hud status` 优先 30 秒。
- **全停**：新增全局热键 **Ctrl+Alt+X** → `sessionController.cancel` → 再按 `state.queue` 逐条 `updateQueue` remove（DSH 的 cancel 本身不丢 pending inbox，所以两步才叫全停）。toast「已停止 · 清掉 N 条排队」，圆团惊讶脸说「好，停下来了。」。
- **悬停圆团出现动作条**：左侧小按钮「说句话」（打开输入条）和（忙碌时）「停」；单独的小窗体、只有自己那块可点，其余仍点击穿透。鼠标移开收起。
- overlay 新增协议：`BUSY <1|0>|<queue>`；overlay 回传 `STOP`。

## 0.14.0

- 新增操作中的沟通入口：overlay 里注册全局热键 **Ctrl+Alt+Space**，在鼠标旁弹出一行输入条（浅色圆角、ChillRoundF 字体），Enter 发送、Esc 关闭。
- 发送走 DSH 的 `sessionController.prompt`（当前会话，`mode: 'steer'`，30 秒内超过 2 条自动降级为 `queue`）；消息会出现在会话历史里。
- 发送后 overlay 底部显示回执气泡（已发送 / 已排队 / 发送失败原因）；关闭输入条时把焦点还给原窗口。
- overlay 通过 stdout 回传 `SUBMIT <base64>`；`screen_hud start` 会带上事件回调。

## 0.13.1

- 同步肉垫旁的提示气泡样式：改用与圆团气泡同一套浅色圆角（14px）、描边、`ChillRoundF` 字体，并加指向肉垫的小尖角；之前它还是旧的深色微软雅黑小条，和圆团气泡不搭。

## 0.13.0

- 气泡文字换成 **寒蝉全圆体 ChillRoundF**（SIL OFL 1.1，Warren2060/ChillRound）：更圆润、有手写温度，适合圆团；状态条仍用微软雅黑。
- 气泡表情换成 **Microsoft Fluent Emoji 3D**（MIT）6 个：happy / think / shy / idea / wave / cheer（更有光泽、更精致的 3D 小表情）。
- 许可与署名更新在 `lib/overlay/LICENSE-assets.txt` 与 `assets/fonts/LICENSE-ChillRound-OFL.txt`。

## 0.12.0

- OCR 结果新增 `reliability`（`ok` / `code` / `reasons` / `autoFallback` / `stats`）：读空、全被过滤、置信度偏低、疑似乱码会自动判为不可靠；`query` 没命中只算 `query-miss`，不自动回退。
- OCR 不可靠时自动回退到 **DSH 原生识图**：`screen_look` 的返回里附上原始截图的图像块（`engine: 'rapid+native-vision'`，`nativeVision.used: true`），模型直接看图补结果；当前路由不收图 / 存图失败时会如实写明原因。
- 结果 header 加引擎名：`RapidOCR · …`。
- 介绍文档「OCR 读不出东西时怎么办」保留原有内容，新增「再加一层：DSH 原生识图（备用）」。

## 0.11.1

- 光标换成 **完整的肉垫爪印**（Phosphor Icons `paw-print-fill`，MIT；粉色肉垫 + 深色描边，48px）。上一版 auki 的「猫爪 paw」像一个被挖空成箭头的半只爪，已弃用并从 assets 里删掉。

## 0.11.0

- 圆团伙伴：右下角常驻一只 `blobmates`（MIT）圆团，6 种表情（neutral / happy / thinking / joyful / surprised / grateful）；真鼠标凑近会冒气泡。
- `screen_hud` 新增 `say`（说话 + 换表情 + Twemoji 表情）、`mood`、`hide` / `show`。
- `status` 支持 `icon`：spin（会转）/ ok / warn / chat / hand（Phosphor Icons，MIT）。
- 光标换成 `auki-zy/dsh-cursor-theme` 的猫爪 paw（MIT），48px 预渲染。
- 素材与许可：`lib/overlay/assets/`、`LICENSE-assets.txt`、`assets/licenses/`。

## 0.10.1

- 光标改用 Phosphor Icons「cursor-fill」（MIT）的素材，白色化 + 二值化 alpha，彻底消除透明键方案的紫色毛边。
- 光标尺寸 46px（适中），补了腮红小点与深色描边，往 Q 版靠。
- 新增**悬停对话气泡**：真鼠标停在虚拟光标附近（44px 内）会冒出圆角气泡，轮换「我在呢～ / 要我做点什么吗？ / 有事就叫我」；执行任务时显示当前状态。
- 修掉两个自绘坑：`FillPolygon` 不会自动平移坐标；半透明像素在透明键下会混成紫边。
## 0.10.0

- 新增 `screen_hud` 工具：屏幕上的操作可视化（透明叠加层，点击穿透、不抢焦点）。
  - `start` 启动常驻进程（首次按源码 hash 用 csc 编译，约 110ms；之后复用）
  - `point` 光标滑行到目标点 + 落点涟漪 + 一行小字（如「点：保存」）
  - `status` 右下角状态胶囊（如「正在操作 Edge · 第 2/4 步」，自动避开任务栏）
  - `clear` / `stop`
- 坐标：接受屏幕物理像素；也支持 `shot + shotX/shotY + window`，由 UIA 窗口矩形换算。
## 0.9.0

- 差分增加**变化判定**：`none` / `minor` / `partial` / `scene-cut`，按像素变化比例、12 个小格的变化分布、颜色分布差异三个信号综合判断。
- 判为 `scene-cut`（整屏换场景）时跳过逐行文字对比，直接返回新画面全文并说明原因——这才是「换了一整屏」时该有的行为。
- 头部信息里加上变化百分比与判定，例如「变化 19%（scene-cut）」。

## 0.8.0

- 新增 `elements` 控件模式：走 Windows UI Automation 枚举窗口里的可交互控件（按钮/输入框/标签页/勾选框…），返回**名字 + 矩形**，坐标已换算到截图像素空间。图标按钮（关闭、刷新、侧栏）OCR 读不到，但 UIA 有名字。
- 实测：DSH 窗口 112 个控件、UIA 249ms、0 token；可配 `targets` 只回关心的名字。
- 局限：全自绘界面（游戏、DirectUI、未开无障碍的 Electron）UIA 可能为空，退回 OCR / `crop`。

## 0.7.0

- 新增 `grid` 取景网格：把截图切成编号格子（A1、B2…）画在图上，模型看图选格子，再用 `crop` 放大那一块——绕开「不知道图标在哪」的问题，不依赖任何自动检测猜测。

## 0.6.0

- 新增 `crop` 看图模式：把截图的一块切成 PNG（可放大）并返回路径，用来「定睛看」图标、海报、图表这类 OCR 读不出的内容——比把整屏交给模型省得多。
- `region` 识别支持 `zoom`：放大后识别，坐标自动换算回原截图空间。
- 已知：放大只能救「源截图里本来就有细节」的小字；截图本身分辨率就低时（窗口很小抓的），放大救不回来，要重新截图。

## 0.5.0

- OCR 提速：ONNX Runtime 线程数默认 `min(8, CPU 核数)`（实测比默认快 35%；线程过多反而更慢）。可用 `SCREEN_ACT_OCR_THREADS` 覆盖。
- 7 个固定样本的整屏识别耗时降到 1.2–2.9s，命中率不变。

## 0.4.0

- 新增操作后确认：`expect` / `expectGone`。逐条返回 ✔/✘ 与「出现了 / 已消失 / 还在」；画面逐像素未变时直接用上次结果判断（约 30ms，不跑 OCR）。

## 0.3.0

- 新增 `targets` 定位模式：只回目标坐标，不输出整屏文字（实测省 85–88% 上下文）；未命中时给出最接近的候选。
- 新增 `marks` 标注模式（Set-of-Mark）：把候选文字框编号画到截图上，模型只需选择编号，不必估算像素。

## 0.2.0

- 收敛为纯本地识别：移除远端 OCR 兜底与 `engine` 参数，`screen_look` 只跑本地 RapidOCR（0 token）。

## 0.1.0

- 首个版本：CUA 窗口截图 → 本地 RapidOCR → 每行文字与中心点像素坐标。
- 支持 `query` 过滤、`region` 局部识别、同图内存缓存。
- 支持 `key` 差分：画面逐像素相同即一句话；有变化时做文本级差分，只返回新增 / 改动 / 消失的行。

## 更正与补充（T02 真值 / e2e A/B）
- removed 差异根因经真值核对：off 全屏在换图后漏检应保留的小字 `C+`/`G`，on 增量保留正确 → 不是增量残留。
- 端到端 A/B（n=20/组×3）：read on/off 7799/8004 p50、two-step 10587/12923，均成功 20/20；locate on 0/20（坐标 198,1465 vs 195,1466，精确判据不过，偏差约3.16px）；screen_look 累计耗时 on 明显更低（4741 vs 5572 等）。不能宣称整任务稳定提速 20–30%。
- 首次大弹窗 fixture（area .05）实测回退 full，记录改名为 e2e-delta-ab-dialogfallback-*，不作为 A/B。

## locate 真值重评 + T01-A 收尾
- 像素真值：BENCH-DIALOG 42 bbox (45,1453)-(351,1477)，中心 (198,1465)。
- 原 e2e-delta-ab-1.jsonl 的 locate 0/20 保留并标 verifier_invalid；rescored 副本：on 20/20 误差 0px，off 20/20 误差 3.16px，两者都在目标 bbox 内 → 原判是 verifier 过严；真实点击结果 N/A（静态截图）。
- T01-A 完成；T01-B 仍留 background/stop/takeover/voice 未完成。代表性 tree 采样 n=1：two-step 1400MB vs root 357MB；file-write 344 vs 348MB；tree 开关单次耗时对比噪声大无结论（DSH_E2E_NO_TREE=1 可关）。历史 200 条 tree 字段仍 null。
- 文档口径：locate 重评只代表 1 张静态图（增量与真值中心一致、全屏差 3.16px、都在 bbox 内），不构成“增量普遍更准”；几何命中≠真实点击成功；root-only 数据不可横向比较（two-step 357MB vs 1400MB）。

## 稳定性与诊断 P0 进展（2026-12-18）
- 修复 takeover-trace 写完一条后不释放 active 的 bug（否则同进程后续 latch 永远不写 trace）。
- pre-execute 超时 latch、stopFromOverlay 现在也写 trace；screen_act_check 增加 T03 状态（activeTurn/latched/cuaExecInFlight/最近 REAL_INPUT/latch/traces）。自检通过。
- 稳定性/诊断：新增 t03-orphan-abort 诊断 + tests/test_takeover_trace.mjs（3 条）；npm test 37/37。
- 新增 tests/test_stability_diag.mjs：stop-overlay 写 trace + 解锁验证；npm test 39/39。
- 稳定性诊断：新增 pre-execute-deny / orphan-abort 假 ctx 测试、测试用 overlay 会话钩子；test_stability_diag 现 4 条，npm test 40/40。
- T03 动作类型：click 3 / type 3（一次 309ms 逻辑异常）/ scroll 7 / thinking idle-latch 1；注入负对照 0 新增；恢复队列假 ctx 3 轮通过；npm test 41/41。
- 稳定性 P1 进展：watchdog kill/restart 实测通过（pid 14848→27356，4s）；error-classify + tests 42/42；exportDiagnostics preview + 脱敏 + t03；traceId；heartbeat。
- S7 1h soak：691 条；WS p50 2459/p95 2754/max 3092MB；handles 3703→3702；8进程恒定。
- T05 可信完成回执初版：scheduleBackgroundReceipt(owner idle 后只发一次；receipt id/status/summary/verified=false；不 sc.prompt；result 带 receipt)；tests/test_background_completion 2 条，npm test 44/44。
- T05 真实 20 次 receipt：20/20 done、重复0、idleToReceiptMs p50 1ms/p95 5ms（max 6）；全部 verified=false。bg-21 取消测试进行中。
- T05 收尾：bg-21 取消→已停止回执；recordBackgroundEvidence 接口 + verified 字段/已验证文本；tests/test_background_completion 3 条，npm test 45/45。
- 审美 P0：B1 agent-stream 旁路兜底；B2 jumpBottom 纯图标 28px+padding 34；B3 光效颜色名写实+警示红保留；B11 权限同步 2s 节流；B12 permission focus 仅 focus-visible 出框。client 重建，tests fail 0。
- 审美 P1 部分：六主色（+旧配色迁移）与 <details> 收纳（B8/B9 未含自选色；B6/B4 未做）。
- 审美 P1：B6 等待光效初版 WAITING 紫色（LookGlowForm/Overlay/host gates→LOOK WAITING 300000）。
- B9：companionCustomColor + custom hex 传 overlay（C# 染色支持）；六主色一行 + Q 版调色板自绘 SVG 入口 + 大预览 HSL filter。

- B5 看屏光：LookGlowForm 按状态呼吸（ocr/native 慢 5.5s，hint 快 2.1s，waiting 1.5s 双峰心跳），颜色过渡 240ms 时间常数，reduceMotion 冻结相位/星尘/淡入淡出与呼吸。overlay-a50a94cf5513.exe。

- B6 状态光效改窗框式：LookGlowForm.RenderGlow 不再是宽 96px 的厚边光/流动彗头/星尘，改为贴屏幕内缘的 1–3px 细实芯线 + 很窄柔晕（圆角16），按场景保留绿/黄/紫/红分色；B5 呼吸与 240ms 过渡保留。overlay-eaf2ad3ddae9.exe。

- B10 朝向倾斜：悬停按光标左右 ±3°、拖动按 dragVelX ±6°，companionTilt 平滑（dt*12）并用 Graphics 绕圆心旋转绘制；不改 compCx/Cy 与命中区，quiet/临时安静/reduceMotion 禁 tilt。overlay-9009f2044680.exe。

- v2 情绪切换眨眼过场：mood 变化时 blinkBridgeAt 启动，复用 blink1/2/3/blinkclosed（约 300ms），标准档且非 quiet/临时安静/reduceMotion 才启用；不改气泡/光效/单击/长按；overlay-ccf82f7829cf.exe。

### 0.63.0 收尾小修：悬浮窗按钮 tooltip

- 排队置顶/删除、等待发送、回到底部（以及同类的附件/路径/会话长标题）从原生 title 改为 data-tip + 面板内自定义 tooltip；底部自动上翻、长文本可换行；所有 title 移除。drawer HTML 的 CSS/JS 资源版本升 0.63.0 防缓存。
- 右上关闭的 data-tip/aria-label 由「收起抽屉」改「收起悬浮窗」，main aria-label 改「悬浮会话窗」。
- 验证：drawer-acceptance p4Detail pass（两 tip 都完全在 420x620 panel 内，title=null）；真实 overlay UIA 按钮名=收起悬浮窗；npm test54/54、check65/0、verify:local OK。未commit/push/npm。


### 0.63.0 P5 状态光效：预览同步 + 光泽升级 + 双光内外圈

- 设置预览统一称「状态光效预览」，反馈选项 aria-label 改「状态光效与气泡反馈方式」；预览 ring/blur/opacity 档位对齐实机。真实设置页操作：厚度 ultra96→细24 成功并截图变薄；关状态光效 → lookGlow:false 复选框未勾、预览边框消失、screen_hud glow 被拒；之后恢复 lookGlow:true/ultra/slow/soft。
- LookGlowForm.RenderGlow 重写：1–4px 亮芯 + 对角渐变 + 四点 sheen + 三段指数 bloom 覆盖所选厚度 + 流动高光 + 1.3s 两侧中点展开；保留四色主题/速度/强度/reduceMotion。
- Host 监听 cua/operation-submit（60s 窗口）+ cuaExecInFlight>0 → LOOKDUAL；Overlay `SetCuaCoexistence` 将状态光效内缩 14–28px 成内圈，外沿留给原生钻蓝外圈。实拍 p5-glow-frames/frame-012（贴边外圈）与 p5-dual-frames/frame-040（内缩内圈，顶部亮带 y≈22–36）。无 glow 异常日志。
- 新增 tests/test_glow_dual.mjs 2 条（DUAL 开关/ turn end/ lookGlow=false 不发 glow）；npm test 56/56、check66/0、verify:local OK。构建 client.js 273795 chars；新 overlay exe overlay-11db30ac7e4f.exe。未commit/push/npm。

### 0.63.0 P6 设置开关原生化与文案打磨

- `.sa-check` 全部重做为 DSH 主题滑动开关：42×24，未选 bg-layer-2 + label-secondary 圆点；选中 color-mix(brand-primary 26%, bg-layer-2) 轨道 + brand-primary 圆点 + 55% 边框；focus-visible/disabled/hover 保留。13 个 CheckBox 都走同一 `.sa-check`。
- “界面与显示”长描述压成简单短句（悬浮会话框显示名/自动状态跟随/反馈组合/状态光效/全屏让路/置顶重举/抢输入保护/托盘），真实设置页布局正常。托盘状态通知默认由 true 改 false（schema、readUiConfig、client DEFAULTS、UI checked），当前用户原值 false。
- 实机：13 个 CheckBox 都有 Toggle 模式；真实 Toggle 抽查 autoStatus true→false→true、trayStatus false→true→false、fullscreenYield 默认true→false→true、reduceMotion false→true→false（cordis.patch.yml 读回）。勿扰可能吞系统弹窗，未以“看到气泡”为通过条件，未改系统通知设置。
- 文案：locale zh/en、package description、README 首段改简单专业的新定位（不再“细窗框”）；DETAIL 更新旧光效/旧气泡材质/旧 v1-v2 互动/只读授权/默认全开说法；README.dev 同步。历史 CHANGELOG 保持不改。
- 术语统一：所有用户可见“薄荷青”改“薄荷绿”；圆团 mint 配色名与描述、樱花状态光效提示色（值也统一到 52,211,153/#34D399）、settings gpal 两处、index glowNames 同步。历史 CHANGELOG 原样保留。
- 测试：test_config_schema 新增 trayStatus 默认 false、无旧文案、滑块 CSS 断言；npm test 57/57、check66/0、verify:local OK。client 274593 chars；overlay-b50167a08fea.exe。未 commit/push/npm。

### 0.63.0 P7 状态光效官方级复刻（MIT port，未同步预览）

- 参考本机 @deepseek-ai/dsh-cua-animations@0.3.0-rc.4 的 MIT BorderColor.h/Border.hlsl，LookGlowForm 新增 RenderGlowOfficial 精确移植 shadow/glow/light/progress/arrival/metrics/pixel；旧近似保留为 legacy 不调用。base/mid/accent 从当前状态色派生，保留四主题与厚度/速度/强度/双光内缩；不加钴蓝改色。
- 性能：纯CPU官方公式单线程3295ms/帧→Parallel.For 125–255ms/入场帧；seconds≥2定格缓存（key=尺寸/厚度/颜色/双环/强度/mode）命中后16–18ms/帧；调试计时/nz已删除。
- 实拍 p7-glow-frames3/frame-015 薄荷绿（37,114,87）；主题色全换新且不重复：sakura 晚霞橙/湖光青/月光白；ocean 海盐蓝/琥珀棕/银雾灰（修掉双蓝）；aurora 星云紫/柠檬黄/晴空蓝；警示红通用。实测 sakura/ocean/aurora OCR 色及 aurora native/hint 色正确，配置恢复 classic/ultra/slow/soft。
- 本轮未同步设置预览。npm test57/57, check66/0, verify:local OK。未commit/push/npm。

### 0.63.0 P8 官方光效性能修复（鼠标卡顿）

- P7官方移植入场每帧Parallel全屏(125–255ms/帧×2.9s)会占满多核，导致鼠标卡；官方GPU shader无此开销。P8改为官方定格帧一次缓存+入场用官方border_progress的32档淡入；缓存key+透明度未变提前return；颜色snap避免缓存连续失效；Parallel限min(8,逻辑核/2)。P8c CPU峰2.86 CPU秒/0.5s（P8b3.94），稳态0.125 vs idle0.074；实拍top20均59.0、薄荷绿(37,114,87)。仍有首帧一次性算帧尖峰。预览未同步。npm test57/57 check66/0 verify OK。

### 0.63.0 P9 悬浮窗白线、队列折叠与审核卡关闭

- 根因：仅 #transcript 自定义滚动条，gate-card/q-queue-text overflow auto 走 WebView 默认浅色滚动条，偶发白竖线。改 #panel * 全主题 thin 滚动条；light/dark 均用 --line/--muted/transparent。
- 队列顶部新增 收起/展开（queueCollapsed）；收起仅保留标题条，队列清空重置；原有置顶/删除不变。
- question/approval/authNotice 顶部新增 × 本地关闭（dismiss id/key），不提交/不取消/不拒绝；同请求刷新保持隐藏，请求消失或换新自动清。原有取消/拒绝/允许按钮语义不变。drawer.html v bump0.63.0-p9。
- fixture 420宽验证：panel scroll=client418, queueCard382=382；折叠rows0；三卡 hidden；light/dark截图无白线。新增 tests/test_drawer_ui.mjs，npm test60/60 check67/0 verify OK。预览未同步，未commit/push/npm。

### 0.63.0 P10 设置页预览同步 P8 最终光效

- 删旧 CSS .sa-glowframe::before/::after + sa-glow-cycle 旋转流光；新增 client.src/35-glow-preview.js Canvas 以官方 BorderColor 静态公式同源渲染（saGBorderPixel 等），官方 MIT 注释。
- GlowPreviewCanvas 挂到 settings；四主题色轮播每4.5s，每色用官方 GProgress 做透明度入场（按 lapMs/4500 调速度约1.9/1.3/0.9s）；厚度 th/slim..ultra、强度 gain .72/1/1.25；reduceMotion 首色静态；lookGlow=false 不挂载。
- 速度 UI 文案更正为“亮起时展开的快慢”，选项慢/舒缓/轻快约1.9/1.3/0.9s；显示实时变化。
- 实机：新 canvas 出现，4.7s色变采样粉→绿；UI 超厚→细24预览变薄，经典→樱花橙调；设置写入 sakura/slim/calm/bright后已恢复 classic/ultra/slow/soft。npm test61/61 check67/0 verify OK。未commit/push/npm。

### 0.63.0 P9b 白线真因修正（DRAWERBG）

- P9 的滚动条诊断是次级问题：去掉 scrollbar-width/color 后箭头消失，但白线仍在。真因是 DrawChatDrawer 的命中底颜色看 C# drawerBgTheme；重载后 overlay 默认light，而 host 只在 lastDrawerBgSent 不同才发 DRAWERBG → 不发送，深色WebView盖住后仅边缘露1px白底。
- 修复：index.js 每次 pushDrawerState 都发 DRAWERBG；C# DRAWERBG 用 UI 线程切 DefaultBackgroundColor 并在 init/Nav 按当前 theme 设。实拍 x2287 白线(255)→(23,24,28)，亮竖run564→14；临时WebView探针/日志已移除；保留主题 ::-webkit 滚动条（撤销display:none覆盖），query0.63.0-p9e。61/61 check67/0 verify OK。未commit/push/npm。

### 0.63.0 P11 收尾验收（部分）

- 新增 P9b DRAWERBG 无条件和 DefaultBackgroundColor 同步静态测试，以及 RenderGlowOfficial coexist inset/cache key static guard；npm test63/63 verify OK。
- 待补：p9e 终态白线抓屏（用户Edge遮挡）与官方版双光内圈实拍（cua_run_code 最近296ms有输入被T03正确拦下，别重试）。无功能性改动。

### 0.63.0 P11 收尾验收完成

- p9e 终态 drawer 白线复核通过：drawer 真实可见（bbox 1868,56–2284,672），x2287=(48,50,58) 为 panel border，x2288=DSH bg (21,21,23)，无白线。图 p11-r3-drawer.png。
- 官方 RenderGlowOfficial DUAL 内圈实拍补齐：screen_hud glow → cua_run_code 内 seed 1.8s 后截屏（cuaExecInFlight true），1707×1067，顶部 y0–27 背景 (27,27,28)、y28 起海盐蓝亮芯 (38,64,142)，top20=27.3 vs 普通58.2。p11-dual-inflight.png。
- 63/63、check67/0、verify OK；测试后恢复 lookGlow:false / ocean。未commit/push/npm。

### 0.63.0 后本地打磨 P13（未发布）

- 状态光效首亮预热：LookGlowForm.PrewarmIfIdle→500ms Timer→DoPrewarm 用 vis=0 调 RenderGlowOfficial 同 key 定格帧缓存；Overlay CONFIG 后 cfgLookGlow 调用。首亮 CPU 尖峰 2.859→0.266 CPU秒/0.5s（两次采样），视觉正常（ocean soft top20 50.9）。
- 设置 Canvas 预览性能：saGBuildGlowFrame 加 maxDepth=56*th+2 跳过深内部像素（实测最大非零深度≈48×th，alpha 不变）；880×5000 四色 3389→599ms，800×1200 959→247ms，420×800 972→400ms，非零像素数不变。
- tests 65/65、check67/0、verify OK；未提交/未push/未npm；配置恢复 lookGlow:false ocean。

### 0.63.0 后本地打磨 P14（未发布）

- 恢复 v1（初代圆团/星宝/云朵）拖动：删掉 OnOverlayMouseMove 的 !IsV2Companion early-return，所有形象共用 ≥5px 拖动阈值→松手 glide/save；v1 单击仍开合，v2 悬停/倾斜/长按专属不变。文档 DETAIL/README.dev 同步。实测 blob 拖动 2366.01→2216.25 并保存，拖后不误开抽屉；单击可开；拖回后写回原位并重载。tests 66/66 verify OK，未提交/未push/未npm。
