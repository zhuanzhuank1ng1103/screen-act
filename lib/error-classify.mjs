/**
 * S5：把错误分到用户能理解的 4 类 + 1 未知，并给下一步提示。
 * 只做分类，不改任何行为；noteError 会带上 category / hint。
 */
export function classifyError(input) {
  const raw = input instanceof Error ? input.message : (input && input.message) || input
  const s = String(raw || '')
  if (/(permission|access denied|EACCES|EPERM|unauthenticated|unauthorized|未授权|没有权限|权限不足|被拒绝|not allowed)/i.test(s)) {
    return { kind: 'permission', hint: '去设置/授权卡里给权限，或换用可见窗口后重试。' }
  }
  if (/(not found|no such file|ENOENT|找不到|未找到|没有找到|不存在|unknown app|cannot find)/i.test(s)) {
    return { kind: 'not_found', hint: '确认窗口/文件/目标还在，刷新后再试。' }
  }
  if (/(OCR|UIA|识别|empty|空结果|readImage|screenshot|截图|data read|读取失败|cannot read)/i.test(s)) {
    return { kind: 'read_failed', hint: '读屏失败：可让用户截图重试，或改用 OCR/原生视觉的另一条路。' }
  }
  if (/(timeout|timed out|ETIMEDOUT|超时|refused|busy|aborted|取消|cancel)/i.test(s)) {
    return { kind: 'timeout_or_system', hint: '系统拒绝或超时：检查是否正在被占用/已停止，再重试。' }
  }
  return { kind: 'unknown', hint: '未分类：保留原始信息，查看 trace / 诊断包。' }
}
