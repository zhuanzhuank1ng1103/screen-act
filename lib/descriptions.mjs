// screen-act · 给模型看的主要工具说明（从 index.js 拆出）
export const TOOL_DESCRIPTION =
    '【优先】要读屏幕文字、找按钮或确认结果时，先 screen_look（本地 OCR，0 token，带坐标）：先在 cua_run_code 里 const shot = await win.getScreenshot()，然后等它返回后（下一回合）直接调用 screen_look 工具：screen_look({ shot: shot.path, targets: [...] })。screen_look 不能在 cua_run_code 的代码沙箱里调用（ReferenceError），它是独立的工具调用；不要只 inspect 整屏图就动手。' +
    '识屏（本地 RapidOCR，0 API token）：对一张 CUA 窗口截图做 OCR，返回每行文字及其中心点的截图像素坐标。屏幕四周的看屏光由你的动作自动亮起（不用手动调）：调用 screen_look → 本地 OCR 光（默认薄荷绿）；用 read_image 或 inspect 看图 → 原生看图光（琥珀金）；screen_hud 的 hint / point → 提示模式光（紫罗兰）；用户抢鼠标/抢操作、插件让路 → 警示红（自动，不用你触发）。颜色随「看屏光配色」主题变，语义不变。官方 CUA 操作窗口的钴蓝窗框不归 screen-act。' +
  '建议流程：在 cua_run_code 里 const shot = await win.getScreenshot()；' +
  '能收图的模型（deepseek4.1-flash / 1017 / 1214）可以先 inspect(shot) 用原生视觉看懂整屏；' +
  '要精确点击某个文字时，再调用 screen_look({shot: shot.path, key: win.windowId}) 拿它的中心点 (x,y)，' +
  '然后 await win.click([x, y])（先核对文字再点）。返回的 (x,y) 与这张截图是同一像素空间。' +
  '传了 key（建议传 win.windowId）时与同 agent 同 key 的上一次 screen_look 比：' +
  '逐像素相同→一句话；有变化→整屏 OCR 后只返回新增(+)/改动(~)/消失(-)的文字行；变化太大或尺寸变了自动整屏重读。' +
  '窗口变化后旧截图的坐标会失效，所以每次操作后要重新 getScreenshot 再 screen_look。' +
  '可选：query 只返回含某段文字的行；region [x,y,w,h] 只识别一块；full:true 强制整屏重读；' +
  'query 没命中时会附上最接近的几行（文字、坐标、相似度）当候选，不用猜别的名字；' +
  'targets 定位模式——给一组要点的文字，只回它们的坐标（不吐整屏，省 token），没命中的会给出最接近的候选；' +
  'marks:true 标注模式——把候选文字框编号画在截图上并返回标注图路径，你 inspect 那张图后只要说「点 #7」，' +
  '不用自己估像素（比直接给坐标准，也比整屏文字省 token）；marks 可与 targets 同用，只标注目标。' +
  '操作后确认：expect:[…] 这些文字现在应该在屏上、expectGone:[…] 这些应该消失，' +
  '会逐条给 ✔/✘ 和「出现了/已消失/还在」，不用再人工比对整屏。' +
  '看图模式：crop:[x,y,w,h] 把那一块切成 PNG 返回路径（可配 zoom 放大 2–4 倍），' +
  '图标按钮、海报、图表这类 OCR 读不出的东西，就用它切出来再 inspect 看——比看整屏省得多。' +
  '小字/密排读不准时，用 region + zoom:2 放大重读。'
  + '取景网格：grid:true 把截图切成编号格子（A1..D3）画在图上，你 inspect 后说「把 B2 放大」，再用 crop 传 B2 的矩形即可。'
  + '控件模式：elements:true + window:"窗口标题的一部分" 走系统辅助功能（UIA）拿到「有名字的控件 + 矩形」，' +
  '图标按钮（关闭/刷新/侧栏）那些 OCR 读不到的，这里通常有名字和精确坐标；坐标已换算成这张截图的像素空间。' +
  'CUA 截图整张空白/透明时，会自动用本地 GDI 重截 window 指定的窗口（没给 window 就用前台窗）再 OCR，结果里会标 gdiFallback：坐标基于新的 GDI 图，若与 CUA 截图尺寸/位置不同，点之前先核对。' +
    ' 完成任务用 screen_look，不是只提示：当用户让你在电脑上做事（打开/关闭浏览器、点某个按钮、填表……），在 cua_run_code 里 await win.getScreenshot() → screen_look({shot, targets:[…]}) 拿坐标 → await win.click([x,y])（官方 CUA 真正点）→ 重新截图 + screen_look 的 expect/expectGone 确认结果，循环到完成。screen_hud 的 hint 只用于用户想看「指哪里」的演示，不要用 hint 代替点击。常见的搭配场景（screen-act 看屏定位 + 官方 CUA 真正操作）：① 网页/App 填表或登录：getScreenshot→screen_look targets 找输入框→win.click→win.typeText→expect 验证；② 跨应用搬内容：在一个窗口 screen_look 读字，到另一个窗口输入；③ 资源管理器找文件/重命名/删除（点前核对文字与 UIA 名称）；④ 装软件/改设置：勾协议、点下一步、确认走了哪一步；⑤ 处理弹窗报错：读弹窗文字→点确定→expectGone 确认消失；⑥ 任何多步流程：每步操作后 getScreenshot + screen_look({key:win.windowId}) 只报变化，确认再继续，失败重试。需要「指给用户看」时才用 screen_hud hint，不要拿 hint 代替真操作。'
