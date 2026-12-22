
    // 语音组件状态行文案（纯函数，设置页与 tests/test_voice_status_text.mjs 共用）
    // 顺序很关键：下载中优先于已安装（否则重新下载时看不到进度）；已安装时也要露上次失败。
    function voiceKwsStatusText(vk, error) {
      const pct = vk && typeof vk.percent === 'number' && vk.percent >= 0 ? ' ' + vk.percent + '%' : ''
      if (error) return '语音组件状态读取失败：' + error
      if (!vk) return '语音组件状态读取中…'
      if (vk.downloading) return '语音组件：正在下载…' + pct
      if (vk.installed) return '语音组件：已安装' + (vk.version ? '（v' + vk.version + '）' : '') + (vk.bundled ? ' · 内置' : ' · ' + vk.dir) + (vk.lastError ? ' · 上次下载失败：' + vk.lastError : '')
      if (vk.lastError) return '语音组件：未安装 · 上次失败：' + vk.lastError
      return '语音组件：未找到（组件随安装包附带，请重新安装或更新 screen-act）'
    }
