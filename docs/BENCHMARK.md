# 引擎对比与评测方法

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

固定样本在 `bench/cases/`，样本清单与期望关键字在 `bench/cases.json`。

```bash
node bench/evaluate.mjs            # 7 个样本，量命中 / 行数 / 置信度 / 耗时 / token
node bench/evaluate-vision.mjs     # 视觉模型「逐行读所有文字」对比（需自备 API 凭证）
node bench/evaluate-grounding.mjs  # 视觉模型「给像素坐标」准确度（需自备 API 凭证）
```

`bench/results/` 下是历史输出（JSON）。

## 已知取舍

- 云端 OCR 的正确用法是**裁小区域**再调用（裁 420×700 约 2.9s / 592 token），而不是整屏送去。
- 缩整屏不省事：1280 宽仍要 13.5s / 2808 token，且开始出错。
- 因此本插件的定位是「每步都要跑的本地识屏层」，云端识别只在极少数读不清的场景才有意义。
