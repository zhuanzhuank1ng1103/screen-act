// screen-act · 给模型看的主要工具说明（从 index.js 拆出）
// 2026-12-20 S2 精简版：原 2,481 字的说明 → ~500 字；详细参数看 parameters 里的描述。
export const TOOL_DESCRIPTION =
    '识屏（本地 RapidOCR，0 API token）：对一张 CUA 窗口截图做 OCR，返回每行文字及中心点截图像素坐标。' +
    '流程：先在 cua_run_code 里 const shot = await win.getScreenshot()；下一回合调用 screen_look({shot: shot.path, key: win.windowId})（不要在 cua_run_code 的代码里调它，ReferenceError）。拿到 (x,y) 后用官方 CUA 点击/输入，再用 expect/expectGone 确认。' +
    '常用参数：targets:[...] 只回目标坐标（同时给 window 会先试 UIA，控件名全命中就直接返回；否则 OCR）；query 只看匹配行；region:[x,y,w,h] 只识别一块；crop+zoom 放大局部；grid 取景编号；marks:true 给候选框编号；elements:true+window:"标题片段" 走 UIA 取有名字的控件与矩形（图标按钮用它）；full:true 强制整屏。' +
    '传 key（建议 win.windowId）与上次同 key 比：逐像素相同→一句话；小变化→只 OCR 变化区，报新增/改动/消失的行（增量）；大变化→自动整屏。' +
    '返回的 (x,y) 与这张截图同一像素空间；截图空白会自动 GDI 重截并标 gdiFallback。读屏幕文字优先用它，不要只 inspect 整屏图（更省 token、坐标准）。'
