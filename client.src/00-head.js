window.__ModuleLoader__.load({
  id: '@local/screen-act',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const PACKAGE = '@local/screen-act'
    const NS = 'screen-act'
    const SCREEN_ACT_VERSION = '__SCREEN_ACT_VERSION__'

    const DEFAULTS = {
      autoStart: true,
      showCompanion: true,
      showInCapture: false,
      drawerTheme: 'auto',
      hotkeysEnabled: true,
      hotkeyInput: 'Ctrl+Alt+Space',
      hotkeyVoice: 'Ctrl+Alt+V',
      hotkeyStop: 'Ctrl+Alt+S',
      autoStatus: true,
      yieldWaitMs: 5000,
      trayStatus: false,
      glow: 'soft',
      companionColor: 'original',
      companionShape: 'doll_red',
      companionScale: 1.2,
      reduceMotion: false,
      moodRichness: 'standard',
      fontSize: 'standard',
      resetPositionToken: '',
      ownerSessionId: '',
      voiceEnabled: true,
      voiceAutoSpeak: true,
      voiceEndSilenceMs: 1500,
      voiceContinuous: false,
      voiceMode: 'button',
      voiceWake: false,
      voiceInterruptKeyword: '小伙伴',
      voiceWakeSensitivity: 'high',
          bubbleMaterial: 'cloud',
      bubbleOpacity: 100,
      lookGlowTheme: 'classic',
      lookGlowWidth: 'thick',
      lookGlowSpeed: 'calm',
      lookGlowStrength: 'standard',
      feedbackDensity: 'normal',
    }

    const COMPANION_PALETTES = [
      {"id":"original","name":"初代色","desc":"每个形象保留自己的初代色：v1 是初代绿，v2 起是奶白。","body":"#2fa35a","glow":"#37ba70","v2":"#FFF9EF"},
      {"id":"lavender","name":"雾紫","desc":"软乎乎的雾紫色，安静一点。","body":"#7968dc","glow":"#a590ff","v2":"#DED6FF"},
      {"id":"sakura","name":"樱花粉","desc":"像刚开的樱花，软软的一点粉。","body":"#F39CBA","glow":"#FFB4CA","v2":"#FFD8E3"},
      {"id":"cloud","name":"云朵白","desc":"干净的暖奶白，像刚晒过太阳的云。","body":"#FFF9EF","glow":"#F0E2C4","v2":"#FFF9EF"},
      {"id":"mint","name":"薄荷绿","desc":"凉丝丝的薄荷绿，像夏天的风。","body":"#67CDB4","glow":"#8CE7CD","v2":"#CDEFE2"},
      {"id":"cocoa","name":"可可棕","desc":"暖暖的可可棕，像一杯热可可。","body":"#8C5E4A","glow":"#C89170","v2":"#E7D2C2"},
    ]
    const COMPANION_SHAPES = [
      { id: 'blob', name: '初代圆团', tag: '原版 · 小泪滴', desc: '小伙伴最开始的样子，带着一颗小泪滴。' },
      { id: 'star', name: '星宝', tag: '新伙伴 · 五角星', desc: '一颗软乎乎的小星星，圆滚滚的五个角。' },
      { id: 'cloud', name: '云朵', tag: '新伙伴 · 软云', desc: '轻飘飘的一小团云，软软地陪着你。' },
      { id: 'cat', name: '猫团', tag: '新伙伴 · 小猫', desc: '奶白软乎的猫团子，三角耳带粉内耳、亮晶晶的大眼、小胡须、小爪垫和卷卷尾。' },
      { id: 'ghost', name: '小幽灵', tag: '新伙伴 · 小幽灵', desc: '软绵绵飘在桌角的小幽灵，笑起来眼睛会弯。' },
      { id: 'pig', name: '猪团', tag: '新伙伴 · 天使猪', desc: '奶白软乎的小胖猪，粉粉的鼻头、小短手和浅蓝小翅膀。' },
      { id: 'sheep', name: '小羊团', tag: '新伙伴 · 奶油卷', desc: '头顶一卷奶油，两只小卷角；开心时奶油卷会 duang 一下。' },
      { id: 'hamster', name: '仓鼠团', tag: '新伙伴 · 鼓腮帮', desc: '腮帮子鼓鼓的小仓鼠，揣着手手，腮帮一鼓一鼓。' },
      { id: 'sloth', name: '小树懒', tag: '新伙伴 · 抱抱', desc: '慢慢的小树懒，喜欢抱着自己，眨眼睛也慢半拍。' },
      { id: 'doll_red', name: '垂耳兔', tag: '玩偶系列 · 红毛衣', desc: '三只戴着垂耳兔帽兜的小布偶，一只眼睛藏在刘海后面，抱着膝盖坐成一小团，安静地待在那里...' },
      { id: 'doll_gray', name: '垂耳兔', tag: '玩偶系列 · 灰黑毛衣', desc: '三只戴着垂耳兔帽兜的小布偶，一只眼睛藏在刘海后面，抱着膝盖坐成一小团，安静地待在那里...' },
      { id: 'doll_plum', name: '垂耳兔', tag: '玩偶系列 · 白毛衣', desc: '三只戴着垂耳兔帽兜的小布偶，一只眼睛藏在刘海后面，抱着膝盖坐成一小团，安静地待在那里...' },
    ]
