import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const root = new URL('../', import.meta.url)
const read = (p) => readFileSync(new URL(p, root), 'utf8')
const cs = read('lib/overlay/Overlay.cs').replace(/\r\n/g, '\n')

test('overlay performance: one timer clock; idle watchdog skips full renders and wakes on deadlines', () => {
  assert.ok(cs.includes('const int RENDER_FRAME_MS = 16;'))
  assert.ok(cs.includes('const int RENDER_AMBIENT_MS = 33;'))
  assert.ok(cs.includes('const int RENDER_IDLE_WATCH_MS = 200;'))
  assert.ok(cs.includes('renderTimer.Tick += (s, e) => OnFrameTick();'))
  assert.ok(cs.includes('UpdateRenderRate(now);'), 'every rendered frame must recalculate its next delay')

  const a = cs.indexOf('void OnFrameTick()')
  const b = cs.indexOf('void RenderFrame()', a)
  assert.ok(a > 0 && b > a)
  const tick = cs.slice(a, b)
  assert.ok(tick.includes('if (idleWatchMode)'))
  assert.ok(tick.includes('MaybeUpdateOcclusionGuard();'))
  assert.ok(tick.includes('ReportInputIdle();'))
  assert.ok(tick.includes('if (now < idleWakeAt) return;'), 'the idle watchdog tick must not repaint every 200ms')
})

test('overlay performance: direct manipulation has a gesture lock and stays 60fps through inertia/reaction', () => {
  const a = cs.indexOf('int DesiredFrameInterval(DateTime now)')
  const b = cs.indexOf('void NoteIdleWake(', a)
  assert.ok(a > 0 && b > a)
  const pick = cs.slice(a, b)
  for (const needle of [
    'if (gestureActive || dragging || settling || pressedOnCompanion) return RENDER_FRAME_MS;',
    'if (glideVelX != 0f || glideVelY != 0f) return RENDER_FRAME_MS;',
    'if (ReactionActive(now)) return RENDER_FRAME_MS;',
    'if (drawerAnim != (drawerOpen ? 1f : 0f)) return RENDER_FRAME_MS;',
    'if (lastBubbleKey.Length > 0 && (now - bubbleStart).TotalMilliseconds < 170) return RENDER_FRAME_MS;',
  ]) assert.ok(pick.includes(needle), needle)
  assert.ok(pick.includes('if (lastBubbleKey == "busy" && !cfgReduceMotion) return RENDER_AMBIENT_MS;'))
  assert.ok(pick.includes('if (mood == "happy" || mood == "grateful") return RENDER_AMBIENT_MS;'))
  assert.ok(pick.includes('return 0;'), 'idle hands control to the watchdog instead of painting every tick')
  assert.ok(pick.includes('bool calmSetting = cfgReduceMotion || cfgMoodRichness == "quiet";'))
  assert.ok(pick.includes('if (!calmSetting && companionVisible) return RENDER_FRAME_MS;'),
    'standard mode must keep the gentle idle float at 60fps; quiet is opt-in')
  assert.ok(cs.includes('gestureActive = true;'), 'mouse down on the companion starts the gesture lock')
  assert.ok(cs.includes('if (gestureActive && !pressedOnCompanion && !dragging && !settling\n            && Math.Abs(glideVelX) + Math.Abs(glideVelY) <= 0.001f && !ReactionActive(now))\n            gestureActive = false;'))
})

test('overlay performance: input events only wake the timer and never queue an extra RenderFrame', () => {
  assert.ok(cs.includes('RequestFrameForPointer(info.pt.X, info.pt.Y, wParam.ToInt32());'))
  assert.equal(cs.includes('RequestFastFrame'), false, 'old unconditional wake helper must stay removed')
  const a = cs.indexOf('void RequestFrame()')
  const b = cs.indexOf('void RequestFrameForPointer(', a)
  assert.ok(a > 0 && b > a)
  const wake = cs.slice(a, b)
  assert.equal(wake.includes('BeginInvoke'), false, 'wakeups must not queue RenderFrame on top of the timer')
  assert.equal(wake.includes('RenderFrame()'), false)
  assert.ok(wake.includes('renderTimer.Interval = RENDER_FRAME_MS;'))
  assert.ok(wake.includes('if (!idleWatchMode && renderTimer.Interval <= RENDER_FRAME_MS) return;'))
  assert.ok(wake.includes('idleWatchMode = false;'))

  const c = cs.indexOf('void RequestFrameForPointer(int x, int y, int msg)')
  const d = cs.indexOf('void ReportInputIdle()', c)
  const pick = cs.slice(c, d)
  assert.ok(pick.includes('float r = 72f * Math.Max(1.2f, cfgCompanionScale);'))
  assert.ok(pick.includes('if (bubbleRect.Width > 0 && bubbleRect.Contains(x, y)) { RequestFrame(); return; }'))
  assert.ok(pick.includes('if (drawerOpen && drawerRect.Width > 0 && drawerRect.Contains(x, y)) { RequestFrame(); return; }'))
})

test('overlay performance: V2+ uses V1-style pure vertical float; no breathing scale resampling', () => {
  assert.ok(cs.includes('float bob = calmSetting ? 0f : (float)Math.Sin(now.Ticks / 10000000.0 * 2 * Math.PI / 3.0) * 2.0f * bobLevel;'))
  assert.equal(cs.includes('motionSeconds'), false)
  assert.equal(cs.includes('float breath'), false)
  assert.equal(cs.includes('hoverScale * breath'), false)
  assert.ok(cs.includes('float totalScale = dropScale * hoverScale * moodAnim;'))
  assert.ok(cs.includes('DateTime NextIdleWake(DateTime now)'))
  assert.ok(cs.includes('NoteIdleWake(ref wake, nextBlinkAt, now);'))
  assert.ok(cs.includes('if (idleEligibleNow && nextIdleAt != DateTime.MinValue) NoteIdleWake(ref wake, nextIdleAt, now);'))
})

test('overlay performance: companion bitmaps are loaded per active family instead of all shapes at startup', () => {
  assert.equal(cs.includes('foreach (var sf in Directory.GetFiles(assetsDir, "companion-*-*.png")) LoadCompanionShape(sf);'), false)
  assert.ok(cs.includes('static string loadedCompanionFamily = "";'))
  assert.ok(cs.includes('static void EnsureCompanionFamily(string shapeKey)'))
  assert.ok(cs.includes('EnsureCompanionFamily(shapeKey);'))
  assert.ok(cs.includes('foreach (var sf in Directory.GetFiles(assetsDir, "companion-" + shapeKey + "-*.png")) LoadCompanionShape(sf);'))
  assert.ok(cs.includes('static void DisposeCompanionDerivedCaches()'))
  assert.ok(cs.includes('else if (k == "glow") { if ((v == "off" || v == "soft" || v == "strong") && cfgGlow != v) { cfgGlow = v; DisposeCompanionDerivedCaches(); } }'))
})
