window.__ModuleLoader__.load({
  id: '@local/screen-act',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const PACKAGE = '@local/screen-act'
    const NS = 'screen-act'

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
      glow: 'soft',
      companionColor: 'original',
      companionShape: 'blob',
      reduceMotion: false,
      fontSize: 'standard',
      resetPositionToken: '',
      ownerSessionId: '',
      voiceEnabled: false,
      voiceAutoSpeak: true,
      voiceMode: 'button',
      voiceWake: false,
      voiceInterruptKeyword: '小助手',
      pawStyle: 'sakura',
      bubbleMaterial: 'cloud',
      bubbleOpacity: 100,
      lookGlowTheme: 'classic',
      lookGlowWidth: 'thick',
      lookGlowSpeed: 'calm',
      lookGlowStrength: 'standard',
    }

    const COMPANION_PALETTES = [
      {"id":"original","name":"初代绿","desc":"最初的绿色，像刚冒出来的小芽。","body":"#2fa35a","glow":"#37ba70","v2":"#FFF9EF"},
      {"id":"ocean","name":"海盐蓝","desc":"像把海面染在它身上，清清爽爽的。","body":"#2d87db","glow":"#4da6ff","v2":"#CAE6FF"},
      {"id":"lavender","name":"雾紫","desc":"软乎乎的雾紫色，安静一点。","body":"#7968dc","glow":"#a590ff","v2":"#DED6FF"},
      {"id":"peach","name":"蜜桃","desc":"暖一点、甜一点的颜色。","body":"#e1806c","glow":"#ff9883","v2":"#FFD8CB"},
      {"id":"amber","name":"暖阳金","desc":"像一小块晒过太阳的金色。","body":"#d8a333","glow":"#f7c95e","v2":"#F7E4B3"},
      {"id":"sakura","name":"樱花粉","desc":"像刚开的樱花，软软的一点粉。","body":"#F39CBA","glow":"#FFB4CA","v2":"#FFD8E3"},
      {"id":"cloud","name":"云朵白","desc":"干净的暖奶白，像刚晒过太阳的云。","body":"#FFF9EF","glow":"#F0E2C4","v2":"#FFF9EF"},
      {"id":"mint","name":"薄荷青","desc":"凉丝丝的薄荷青，像夏天的风。","body":"#67CDB4","glow":"#8CE7CD","v2":"#CDEFE2"},
      {"id":"butter","name":"奶油黄","desc":"奶油黄，像刚烤好的小饼干。","body":"#F0CF7D","glow":"#FFE49A","v2":"#F9E9BE"},
      {"id":"cocoa","name":"可可棕","desc":"暖暖的可可棕，像一杯热可可。","body":"#8C5E4A","glow":"#C89170","v2":"#E7D2C2"},
    ]
    const COMPANION_SHAPES = [
      { id: 'blob', name: '初代圆团', tag: '原版 · 小泪滴', desc: '小助手最开始的样子，带着一颗小泪滴。' },
      { id: 'star', name: '星宝', tag: '新伙伴 · 五角星', desc: '一颗软乎乎的小星星，圆滚滚的五个角。' },
      { id: 'cloud', name: '云朵', tag: '新伙伴 · 软云', desc: '轻飘飘的一小团云，软软地陪着你。' },
      { id: 'cat', name: '猫团', tag: '新伙伴 · 小猫', desc: '奶白软乎的猫团子，小耳朵、额纹、大眼和小卷尾。' },
      { id: 'ghost', name: '小幽灵', tag: '新伙伴 · 小幽灵', desc: '软绵绵飘在桌角的小幽灵，笑起来眼睛会弯。' },
      { id: 'pig', name: '猪团', tag: '新伙伴 · 天使猪', desc: '奶白软乎的小胖猪，粉粉的鼻头、小短手和浅蓝小翅膀，还有几颗小星星。' },
    ]