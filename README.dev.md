# screen-act · 开发者版（架构 / 原理 / 全部功能）

> 给朋友的一页安装 & 故障排查请看 [README.md](README.md)。这版写给想了解原理、全功能与边界的人。

# screen-act

**让 AI 在桌面上看得准、指得清、叫得应，还能真的动手。**

screen-act 是给 [DeepSeek Harness](https://github.com/deepseek-ai)（DSH）加的一层「桌面感官与小表情」。装上它，AI 不只会聊天：它能读你屏幕上的字、把要点的位置指给你看，还在屏幕角落用小圆团和表情陪着你。

**一句话**：替 AI 装上眼睛（看屏）、手势（猫爪提示）和一点表情（圆团）——但它不抢你的鼠标。**看屏、提示和沟通归 screen-act；真正的点击、打字仍由 DSH 官方的电脑操控（CUA）完成。**

**四块拼起来**：

| 角色 | 负责 |
|---|---|
| 你说的话 + 模型 | 决定做什么、下一步看哪里 |
| screen-act | 本地读屏、指路、把屏幕变成了什么告诉你 |
| 官方 CUA（`cua_run_code`） | 真正点击、输入、按键 |
| DSH | 会话、权限与你看到的排队 / 批准卡 |

想把事做完，通常是这样一圈 **看 → 想 → 做 → 再看**：截图 → `screen_look` 找文字/坐标 → 模型决定 → `win.click` / `win.typeText` → 再截图确认（`expect` / `expectGone`），直到完成。屏幕四周的光色会一路告诉你它在做什么（见「状态光效」）。

## 不用学就会用

装上以后，直接用大白话对 AI 说，例如：

- 「看看我屏幕上现在有哪些字，找到『保存』」
- 「『设置』按钮在哪里？指给我看」
- 「帮我读一下这个弹窗里写了什么」
- 「看看屏幕上有没有『登录失败』四个字」
- 「分析太久了，放到后台慢慢做吧」

AI 会自己选合适的工具做事，你不需要记任何命令。

**配合 DSH 官方 CUA（`cua_run_code`，默认自带）能真的动手**——screen-act 负责看、定位和确认（本地 OCR 的文字+坐标、UIA 控件、`targets` / `expect`），官方 CUA 负责 `win.click` / `win.typeText`。可以这样说：

- 「帮我打开计算器，算一下 123 × 456」
- 「在这个网页找到搜索框，输入『xxx』，点搜索，把第一条结果读给我」
- 「读一下这个弹窗，点确定，再确认它消失了」


## 30 秒上手

**需要**：Windows x64 · 已安装 DeepSeek Harness 桌面版（`engines.dsh: ^0.3.0-rc.2`）· .NET Framework 4.x（Win10/11 x64 自带）与 WebView2 Runtime（Win11 自带，部分 Win10 / 精简系统要补）——缺了自检会告诉你下载地址。

### 按包名安装（最快，推荐）

1. 打开 DSH → 左侧「插件」→「添加插件」→ 输入 **`dsh-screen-act`** → 确认安装、启用。
2. 新开一个会话，对 AI 说 **「一键部署 screen-act」**——它会调用 `screen_act_setup`：若还没有接入会话，就接入当前会话（已有接入会话时沿用原会话）；同时拉起圆团、**预下载并预热本地 OCR**（约 30 MB 模型在部署阶段下载、显示进度，失败会自动重试一次），并告诉你还缺什么。
   （设置 → 小伙伴设置 → 环境部署 卡片里还有 **「一键部署」** 和 **「重新检查」** 两个按钮。装好后第一次启用会自动跑一遍自检（每个版本一次），有要注意的项圆团状态条会提醒。以后日常排查说「检查一下 screen-act」→ `screen_act_check` 只读自检。）
3. 再试一句：**「看看屏幕上有什么，把『保存』指给我看」**。

> 部署阶段下载 OCR 模型时若网络不通会自动重试；也可以用环境变量 `RAPIDOCR_MODEL_DIR` 指向离线模型目录。

> 环境部署卡片底部有 **「导出诊断包」**：把版本、系统与显示器、依赖、overlay 状态、自检结果和日志打成 zip（**不含截图与 OCR 文字**），存到 `下载\screen-act-diagnostics`，把路径发给作者就能排障。

也可以命令行安装：`dsh plugin --profile desktop add dsh-screen-act`。安装走 npm registry（国内会走 npmmirror 镜像），比从 GitHub 拉快；以后有新版本，插件页里会出现 **Versions / Update available**，点一下就能更新。

### 从 GitHub 安装（改代码 / 离线时用）

1. 下载本仓库（`Code → Download ZIP` 解压，或 `git clone`）到某个目录，比如 `D:\screen-act`。
2. DSH → 左侧「插件」→「添加插件」→ 选择**这个目录**（里面有 `package.json` 的那一层）→ 确认安装、启用。
3. 之后同上：新会话对 AI 说「一键部署 screen-act」。

第一次安装要联网装一次依赖（`rapidocr-node` 等）；装好之后，看屏的文字识别都在本地跑，**不联网、0 API token**。

> 也可以让 AI 调 `plugin_manager({ action: 'install_bundle', target: '<这个目录的绝对路径>' })` 来安装。

## 让模型支持图片（可选）

本地 OCR 不依赖模型收图。若想让「原生看图」也能用（图表、图标、OCR 拿不准时补看）：

1. DSH → **设置 → 模型** → 展开正在用的模型
2. 在 **Input types** 里勾上 **Image**（Text 保留）→ **Apply**

- DeepSeek 路由存 `inputModalities`；pi-ai 路由存 `input: [text, image]`
- 也可以换一个声明支持图片输入的模型。改完说「检查一下 screen-act」，模型看图能力就会变 ✔

## 不只是「指给你看」：和官方电脑操控一起，把事做完

screen-act 不只是用来提示的。**它负责看，官方 CUA 负责做**——你说「打开浏览器，然后关掉它」，AI 会真的去点：

1. 在 `cua_run_code` 里 `const shot = await win.getScreenshot()` 拿当前截图
2. `screen_look({ shot: shot.path, targets: ['关闭'] })` 找到「关闭」按钮的中心坐标
3. `await win.click([x, y])` —— **真正点击的是官方 CUA**
4. 再截图并 `screen_look({ expectGone: ['…'] })` 确认结果，循环到做完

猫爪（`screen_hud` 的 `hint`）只是你想让它**演示「点哪里」**时才用的；要完成任务，就让 AI 直接看屏 → 操作 → 验证。你只要用自然语言提要求。

### 还能这样用：不只是「打开浏览器再关掉」

- **填表 / 登录**：`screen_look({ targets: ['邮箱', '密码', '登录'] })` 拿坐标 → `win.click` → `win.typeText` → `screen_look({ expect: ['欢迎'] })` 确认
- **跨应用搬内容**：在 A 窗口 `screen_look` 读出文字，切到 B 窗口用 `win.typeText` 写进去
- **找文件 / 重命名 / 删除**：资源管理器里用 `targets` 找到文件名 → 点击/右键 → 操作完 `expectGone` 确认
- **装软件 / 改设置**：勾选协议、点「下一步」、每一步截图确认走到哪
- **处理弹窗报错**：读弹窗文字 → 点「确定」→ `expectGone` 确认消失
- **任意多步流程**：每步操作后 `getScreenshot()` + `screen_look({ key: win.windowId })` 只返回变化的行，确认结果后再继续，失败重试

真正按鼠标、敲键盘的是**官方 CUA**（`cua_run_code` 里的 `win.click` / `win.typeText` / `win.pressKey`，以及 UIA 控件树）；screen-act 负责「看准 + 核对」；猫爪 `hint` 只在你想看它**演示「点哪」**时才用。

### 省 token 在哪

- **本地 OCR，0 API token**：RapidOCR 在这台电脑上把截图变成「文字 + 中心坐标」，不上传截图、不花模型 token，模型只收到它要的那几行
- **只返回需要的**：`query` 只匹配相关行、`targets` 只回目标坐标（带没中的候选）、`region`/`crop` 只看一小块、`elements` 走系统 UIA 不 OCR
- **差分只报变化**：传 `key` 后，同一窗口再次看屏只返回新增 `+` / 改动 `~` / 消失 `−` 的行，不重复整屏文字；没变化一句话带过
- **省下来的钱花在刀刃上**：图表、图标、拿不准的 UI 再用原生看图（`read_image` / `inspect`）补看；能用文字定位就不截图给模型
- 实测整屏 OCR 约 2.6–3.2 秒、0 token；请模型看图读屏一次要几千 token
- 代价：OCR 读不出的图形界面仍要补原生看图（花 token）；整屏 OCR 一次 2–3 秒——适合愿意拿时间换 token 的桌面任务

## 亮点与创意

### 🌈 状态光效：用颜色告诉你「AI 此刻在怎么看」

看屏时，屏幕内缘会亮起一圈状态光效——利落的渐变亮芯、多层柔光和四处柔亮高光，颜色不是装饰，而是状态：

| 光色 | 意思 |
|---|---|
| **本地 OCR**（经典主题里是薄荷绿） | 正在用本地文字识别读屏，0 token |
| **原生看图**（经典里是樱花粉） | 正在让模型直接看图 |
| **提示模式**（经典里是紫罗兰） | 猫爪正在指路 |
| **接管警示**（经典里是警示红） | 你刚动了鼠标/键盘，自动化先让路（可能取消本轮并等你发新消息） |
| 钴蓝窗框（不属于状态光效） | 官方 CUA 正在操作某个窗口 |

**状态光效会自动亮，不用手动开**：调 `screen_look` → 本地 OCR 光；`read_image` / `inspect` 看图 → 原生看图光；`screen_hud` 的 `hint` / `point` → 提示模式光；你抢鼠标/抢操作、插件让路 → 接管警示红（自动）。想在演示里手动点亮，可用 `screen_hud` 的 `glow`。

它还有些小心思：

- **官方公式移植**：用 MIT 的 BorderColor 公式画出渐变亮芯、多层柔光与四处柔亮高光；亮起用官方 border_progress 曲线淡入，之后保持定格
- 四场景、四套配色（经典 / 樱花 / 海雾 / 极光），**每套主题四色**——经典是薄荷绿 / 樱花粉 / 紫罗兰 / 警示红；樱花是晚霞橙 / 湖光青 / 月光白 / 警示红；海雾是海盐蓝 / 琥珀棕 / 银雾灰 / 警示红；极光是星云紫 / 柠檬黄 / 晴空蓝 / 警示红
- **厚度、速度、强度可调**：细 / 中 / 厚 / 超厚、慢 / 舒缓 / 轻快、柔和 / 标准 / 明亮；速度控制亮起展开（约 1.9 / 1.3 / 0.9 秒），设置页预览同源；关掉「状态光效」后设置面板的边框光也一起关闭
- **双光同现**：DSH 原生 CUA 的钴蓝窗框亮着时，状态光效内缩为内圈，外沿留给钴蓝外圈，不重叠
- 官方版在平行线程里算一次定格帧并缓存；颜色切换是直接的；安静模式下不播入场淡入；双光同现时自动内缩为内圈


### 🐾 猫爪提示：它只指路，不替你点

当你让 AI 指出某个按钮时，一枚猫爪会滑到那个位置、落下一圈涟漪、冒出一句「点：保存」，同时屏幕四周亮起一圈**提示模式边光**。**它只提示，不会点击。**

- 猫爪默认是粉粉的**樱花肉垫**；提示样式只保留这一款樱花猫爪
- 默认 1.5 秒后自动退场；演示时可以 `holdMs` 延长到最多 60 秒
- **你点完目标（或目标窗口被关掉 / 切走）它立刻消失**，不赖在屏幕上


### 🐰 圆团一家：来了许多小伙伴，六套主打色 + 自选色

屏幕角落有个小伙伴，表情就是 AI 的状态：待机、开心、思考、惊讶。新下载默认就是玩偶系列的垂耳兔（红毛衣，120%）。来了许多小伙伴可以选：

- **初代圆团**（最初的小水滴）、**星宝**、**云朵**
- **猫团**（小耳朵、小卷尾）、**小幽灵**（会歪着飘）、**猪团**（粉鼻头、三层浅蓝小翅膀）
- **小羊团**（奶油卷 + 小卷角）、**仓鼠团**（腮帮一鼓一鼓）、**小树懒**（抱抱 + 慢眨眼）
- **垂耳兔**（V4 · 玩偶系列）：三只戴垂耳兔帽兜的小布偶——红毛衣 / 灰黑毛衣 / 白毛衣

**六套主打色 + 自选色**：初代色、雾紫、樱花粉、云朵白、薄荷绿、可可棕，还可以用调色板挑自选色。较早几代每一套都能同时换本体颜色和光晕；V4 玩偶系列三只垂耳兔保留原画配色、本体不调色，同一位置换成「光效颜色 · 主打色」光效板，六套主打色只改身后的光晕。还有「安静一点」减少多余动效。所有形象都可以拖动记住位置、松手有短暂惯性（设置里可一键复位）；**v2 起** 悬停 → 摸摸头、长按左键 1 秒 → 长按特动（V2：猫团卷尾伸懒腰 / 小幽灵风里轻飘 / 猪团扑扇小翅膀；V3：奶油卷转 / 腮帮鼓放气 / 大抱抱；V4：三只垂耳兔的慢招牌）；奶白系的小伙伴还有待机眨眼、表情微动和情绪符号，猪团每 8 秒扇一次三层浅蓝小翅膀；V2 和 V3 待机时每 8–14 秒偶尔来一次各自的待机招牌（V2：卷尾轻摆 / 风里轻荡 / 小翅膀轻扇；V3：duang 奶油卷 / 鼓一鼓腮帮 / 抱抱慢眨眼）；V4 三只垂耳兔也有自己的 8 表情 + 5 眨眼 + 6 张待机 / 6 张长按关键帧 + 左右拖动帧，共用一套水彩小符号。拖起来还会按方向滞后、像被拎起来一样拉伸摇晃、松手回弹。**v1（初代圆团、星宝、云朵）** 保留原来的行为。V3 换色只换奶白本体，奶油黄、焦糖线、卷角这些特色点缀不跟色。小伙伴大小范围 120%–240%（新下载默认 120%）。V2/V3/V4 收到普通新消息先出 2 秒好奇符号，再切 thinking 并整段常驻；同轮后续消息不重复好奇，致谢/夸夸消息不闪好奇、正常完成后用 grateful 收尾。


### 💬 悬浮会话框：把对话停在桌边

**排队消息也看得见、管得了**：后面有消息在排队时，悬浮会话框底部会出现「消息排队中」卡片，列出每条排队内容。你可以点 **置顶** 让它立刻插进当前处理（steer），或点 **删除** 丢掉它。**CUA 执行操作时悬浮会话框会自动收起让路**（免得挡住光标/目标），结束后自己回来。

点一下圆团（或 `Ctrl+Alt+Space`），桌边滑出悬浮会话框：能看最近的对话、Markdown、表格、代码块和公式，也能直接回消息、回答问题卡，图片、附件、工具卡都在里面。

### ✋ 懂分寸：该让路就让路

- **全屏让路**：看电影、开会、玩游戏时，圆团 / 猫爪 / 状态光效 / 悬浮会话框自动退场，退出全屏后回来
- **你优先**：只在 cua 真正发送系统鼠标/键盘输入时保护 —— `cua/operation-submit` 的 `useSystemInput:true` / typeText·paste·scroll 与 `cua/operation-prepare` 的 input 武装匹配后，这时你动键鼠才 `abort` 当次 `cua_run_code` 的 `exec.signal`（AbortError），不 cancel 整轮、不锁整轮；只读屏/查树/后台窗口输入不受影响。输入等待交给 DSH CUA 自带 inputGap（useSystemInput 前等 500ms 键鼠、最多 1s，超时 USER_ACTIVE）；不再在每次 cua_run_code 前做全量 600ms 静默门。**等审批 / 授权 / 提问期间、刚答完 1.5 秒内的鼠标点选不算接管**。只有显式全停（Ctrl+Alt+S / 停止按钮）仍 cancel + stop 锁到新用户消息。`takeoverGuard:false` 关闭这层接管检测（全停锁仍在）。
- **置顶 + 托盘**：被窗口盖住会重新站到最上；托盘状态通知默认关闭，打开后圆团被挡住时才在托盘报状态（是否显示系统通知还取决于 Windows 勿扰等设置）
- **全局热键**：`Ctrl+Alt+Space` 输入条、`Ctrl+Alt+S` 全停、`Ctrl+Alt+V` 语音输入
- **语音默认关闭**：要用语音请到 设置 → 小伙伴设置 → 语音 里打开；不开就完全不会占麦
- 长任务可以放到后台独立会话：`screen_act_background`（start 可选 `verifyPath` / `verifyContains`：完成后插件读文件独立检查，回执 `verifiedBy:file-check`）

### 🔔 授权不悄悄：只看悬浮会话框也知道要批准

当官方 CUA 需要你授权（允许它访问某个应用，或允许它直接用系统键盘鼠标）时，DSH 的授权卡会照常弹出；**同时圆团会冒一句气泡「需要授权：…」**。如果你正开着悬浮会话框，悬浮会话框底部还会出现一条 **「需要你的授权 / 等待确认」** 提示条，写明是哪个应用、点 DSH 授权卡上的「允许」或「拒绝」即可——处理完或取消，这条提示会自动消失，不会替你回答、也不会把授权卡吞掉。

### ⚙️ 把桌边的小东西调成你喜欢的样子

`设置 → 小伙伴设置 → 个性外观`：猫爪提示样式、气泡材质与透明度、状态光效配色与光效，全是**实时预览、选中即生效**。 小伙伴还有「表情丰富度：标准 / 安静」：标准保留眨眼、猪团翅膀和心情微动；安静只换表情，不主动动。气泡材质有奶白软气泡（默认）、DSH 原生深色 / 浅色鲸尾，以及樱花、米纸、薄荷三款同形无尾漂浮气泡。


## 适合什么，不适合什么

**合适**：桌面软件里要来回确认的多步任务——填表、跨应用抄内容、找文件、装软件、处理弹窗、把屏幕变化一步步核对清楚。界面上的字越多、步骤越确定，本地 OCR 越划算。

**不太合适**：游戏、视频里靠画面和位置的快速操作；整屏都是图标或手写体、本地 OCR 读不出的界面（可改走原生看图，但一次要几千 token）；需要毫秒级连点的自动化。

也说点实在的：
- 整屏 OCR 一次约 2–3 秒（小区域 / `targets` 更快），不是秒开；点完最好再确认一下屏幕
- 依赖 Windows x64 与 DSH 桌面版；靠屏幕上的文字，字太小、被遮挡、DRM 黑屏都可能读不到
- OCR 省的是 token，但「该点哪里」仍要靠模型判断——它不会替你思考，只是把画面喂得更省

> 语音（实验）首次开启时会下载约 21.6MB 的语音组件到 `%LOCALAPPDATA%\screen-act\voice-kws`（可用 `SCREEN_ACT_VOICE_KWS_DIR` 指向离线目录，或用 `SCREEN_ACT_VOICE_KWS_URL` 指向镜像；下载后校验字节数 22,680,321 与 SHA-256，失败重试一次）；npm 包里不再带 45MB 的语音唤醒栈。

## 给喜欢动手的人

DSH 里可以用这些工具：

| 工具 | 做什么 |
|---|---|
| `screen_look` | 本地 OCR 读屏：一行行文字 + 中心坐标；可只查目标、画标注框、看变化、断言结果 |
| `screen_hud` | 猫爪提示 / 屏幕边光 / 状态条 / 圆团说话 / 打开悬浮会话框 |
| `screen_act_setup` | 一键部署：接入会话 + 启动圆团 + 预热 OCR + 自检 |
| `screen_act_check` | 环境自检：OCR、CUA、覆盖层、语音、看图能力 |
| `screen_act_background` | 把长任务放到独立会话跑 |
| `screen_act_voice` | 语音输入与朗读（可选） |

```js
// 找目标文字
const shot = await win.getScreenshot()
screen_look({ shot: shot.path, targets: ['保存', '取消'] })

// 指给用户看（不点击）
screen_hud({ action: 'hint', x: 640, y: 360, label: '点：保存' })
```

坐标换算用系统接口：`DwmGetWindowAttribute(DWMWA_EXTENDED_FRAME_BOUNDS)` 取真实可见边框，`GetDpiForWindow` 取窗口所在显示器的 DPI，再按截图尺寸换算。本机 150% 缩放实测通过；其它缩放、混合 DPI 与多显示器仍未全面验收（见 [docs/COMPAT.md](docs/COMPAT.md)）。

`screen_look` 的参数按需用：`targets` 只查目标、`marks: true` 给候选画框编号、`expect` / `expectGone` 验证操作结果、`key` 只报屏幕变化、`elements: true, window` 用系统 UIA 找没文字的图标控件、`crop` / `grid` 看局部。

回归：`npm test`（当前 78 条：坐标换算、OCR 快照与增量、client 构建一致、HELLO 协议、Config schema、voice 清单/状态、诊断 zip、T01 统计与 trace 解析、T03 v3 接管/全停 接线、后台回执 file-check 等）。

评测：本地 OCR 微基准与 DSH 会话日志的逐 turn 轨迹解析在 `bench/e2e/`（`npm run bench:micro`、`npm run bench:report -- <jsonl|zstd>`）；口径、已有基线与未完成项见 [bench/e2e/README.md](bench/e2e/README.md) 和 [docs/BENCHMARK.md](docs/BENCHMARK.md)。

圆团 overlay 若意外退出会自动按 1s → 5s → 30s 退避重启（最多 3 次，成功后重放配色/状态光效状态，位置自动恢复）；3 次仍失败会停手并在自检里给出原因。启动用 `HELLO` 行协议版本握手，防止旧进程收不到新指令。

## 开发与发布

- 测试：`npm test`（当前 45 条）；语法：`node scripts/check-syntax.mjs`；CI 在 `.github/workflows/test.yml`。
- **发版一致性闸门**：`npm run verify:local` 把 `npm pack` 生成的 tarball 与本机插件逐文件比对（默认 `../../plugins/screen-act`；可设 `SCREEN_ACT_LOCAL_DIR`）。`prepublishOnly` 已串上 build → test → verify；本地改了但没 bump/没同步、或包内容与本地不同，会直接拦下。发布后再从 registry 取回 tarball 用 `--tarball <path> --require-local` 复核。详见 CONTRIBUTING「发布前检查」。
- **字体**：`lib/overlay/assets/fonts/MiSans-Medium.ttf` 已子集化为 GB2312 + ASCII/Latin-1 + 常用标点（1.60MB，原 7.51MB）。重生成：`python scripts/subset-font.py`（需要 `pip install fonttools`；自动取 GB2312 全量 7.9k 字码）。GDI+ 不认 woff2，别转 woff2。
- **语音组件**：源码在顶层 `voice-kws/`（不进 npm files），资产发布在独立的 **voice-kws-v1** Release（prerelease，仅资产）。`index.js` 的 `VOICE_KWS_ASSET` 记录 version / bytes / sha256 / URL；版本变化时同步改 `voice-kws/voice-kws.json` → 重新压 zip → 更新常量。`SCREEN_ACT_VOICE_KWS_URL` 可覆盖下载地址，`SCREEN_ACT_VOICE_KWS_DIR` 可离线指定目录。
- **发布包**：`files` 现在只带 3 个脚本（build-client / check-syntax / warm-ocr）；其它 build-* 素材脚本依赖 sharp，只留仓库。`scripts/subset-font.py` 也不进包。
- **节奏**：1–2 周一版，小修先累积；一次性的小修不要立刻发；每次发版按 CONTRIBUTING 的发布前检查走。**发过的版本号不再承载本地新改动**——要么 bump 下一版，要么别把本地改动当已发布版；并在真机用干净目录验证一次语音下载。

## 它是怎么做到的（技术一览）

- **看屏**：本地 RapidOCR（PP-OCRv6 det/rec small，ONNX CPU）。坐标与截图同空间，可以直接拿去点。一次实测：1624×1042 的截图，首次 3.24 秒、热态 2.65 秒，**0 token**。
- **不确定时会补看**：OCR 读空或置信度低 → 自动把原截图交给模型的原生视觉；CUA 截图空白 → 本地 GDI 重截；`targets` 没命中 → 给出相近候选（文字 + 坐标 + 置信度）。
- **界面**：透明的 C# / WinForms 覆盖层（逐像素 alpha、点击穿透、不抢焦点）；状态光效逐帧绘制；设置页是 DSH 的插件页面。
- **边界**：screen-act 不直接发点击 / 键盘；真正的电脑操作由官方的 `cua_run_code` 完成。看屏、提示、沟通是 screen-act 的活。

更多细节见 [完整产品说明](docs/DETAIL.md)、[引擎对比与测试方法](docs/BENCHMARK.md)、[版本变更](docs/CHANGELOG.md)。

## 隐私与边界

- 本地 OCR 不联网、**0 API token**；截图、点击与输入由官方 CUA 负责
- 开可选语音时，音频才会交给已配置的语音服务
- 圆团、悬浮会话框、猫爪与状态光效默认对截图 / 录屏隐藏（设置里的 `showInCapture` 可打开）
- 读不准的文字不硬猜：会告诉你结果不可靠，或换一种方式补看

## 许可

- 本项目代码以 **MIT** 许可发布，见 [LICENSE](LICENSE)。
- 第三方素材（字体、图标、参考）的许可见 [lib/overlay/LICENSE-assets.txt](lib/overlay/LICENSE-assets.txt)、[voice-kws/NOTICE.md](voice-kws/NOTICE.md) 与 `lib/overlay/assets/licenses/`。
- 语音关键词模型与运行库遵循 `voice-kws/LICENSE` 随附的许可原文。

---

`screen-act` · built for DeepSeek Harness

## 当前界面截图

- ![状态光效](docs/media/lookglow.png)
- ![提示样式](docs/media/hint-styles.png)
- ![猪团](docs/media/pig.png)
- ![设置面板的状态光效预览](docs/media/glowframe.png)
