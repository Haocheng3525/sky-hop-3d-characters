#!/usr/bin/env python3
"""SH-15 核心层集成：替换 CONFIG/LEVELS，扩展 CORE 物理（怪兽 + 天降陷阱）。"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HTML = ROOT / "index.html"
V2 = ROOT / "docs" / "01-levels-46-v2.json"

html = HTML.read_text(encoding="utf-8")
data = json.loads(V2.read_text(encoding="utf-8"))
meta = data["meta"]
levels = data["levels"]
par = meta["parSeconds"]

def replace_once(text, old, new, label):
    assert text.count(old) == 1, f"{label}: anchor count = {text.count(old)}"
    return text.replace(old, new, 1)

# 1) CONFIG：加入 hazards 段 + 替换 levelParSeconds
old_scoring = re.search(r'  "scoring": \{.*?\n  \}\n\};', html, re.S)
assert old_scoring, "CONFIG scoring anchor not found"
cfg_new = (
    '  "scoring": {\n'
    '    "starPoints": 100,\n'
    '    "clearBase": 200,\n'
    '    "timeBonusPerSecond": 10,\n'
    '    "timeBonusCap": 600,\n'
    '    "stompPoints": 150,\n'
    '    "levelParSeconds": ' + json.dumps(par) + '\n'
    '  },\n'
    '  "hazards": ' + json.dumps(meta["contract"], ensure_ascii=False) + '\n'
    '};'
)
html = html[:old_scoring.start()] + cfg_new + html[old_scoring.end():]
print("[OK] CONFIG scoring + hazards 已替换")

# 2) LEVELS：整体替换（紧凑 JSON，单关单行，便于阅读与 diff）
start = html.index("const LEVELS = [")
end = html.index("\n];\nfunction clamp", start) + len("\n];")
lines = ["const LEVELS = ["]
for i, lv in enumerate(levels):
    comma = "," if i < len(levels) - 1 else ""
    lines.append("  " + json.dumps(lv, ensure_ascii=False, separators=(",", ":")) + comma)
lines.append("];")
html = html[:start] + "\n".join(lines) + html[end:]
print(f"[OK] LEVELS 已替换为 {len(levels)} 关 v2 数据")

# 3) CORE 辅助函数：追加怪兽/天降陷阱位置与命中盒计算（放在 getFinishTrigger 之后）
anchor_core = "function getFinishTrigger(exit) {\n  const J = CONFIG.judgment;\n  return { x: exit.x - J.finishTriggerWidth / 2, y: exit.y - J.finishTriggerHeight,\n           w: J.finishTriggerWidth, h: J.finishTriggerHeight };\n}\n"
assert html.count(anchor_core) == 1, "getFinishTrigger anchor not found"
hazard_helpers = r'''
// SH-15：怪兽与天降陷阱位置/阶段计算（纯函数，物理与渲染共用，保证判定与画面一致）
function computeMonsterRect(m, t) {
  if (m.kind === 'walker') {
    const span = Math.max(1, (m.maxX || 0) - (m.minX || 0));
    const u = ((t * (m.speed || 60)) / (2 * span) + (m.phase || 0) / (2 * Math.PI)) % 1;
    const tri = 1 - Math.abs(2 * u - 1);
    return { x: (m.minX || 0) + span * tri, y: m.y, w: m.w, h: m.h, kind: 'walker' };
  }
  // flyer：以中心为基准做正弦巡游，横向小幅摆动
  const cx = (m.minX + m.maxX) / 2;
  const sw = Math.min(60, (m.maxX - m.minX) / 2);
  const ph = 2 * Math.PI * (m.speed || 0.6) * t + (m.phase || 0);
  return { x: cx + sw * Math.sin(ph * 0.55) - m.w / 2,
           y: (m.baseY || m.y) + (m.amp || 0) * Math.sin(ph),
           w: m.w, h: m.h, kind: 'flyer' };
}
function insetRect(r, ins) {
  return { x: r.x + ins[0], y: r.y + ins[1],
           w: Math.max(1, r.w - ins[0] - ins[2]), h: Math.max(1, r.h - ins[1] - ins[3]) };
}
// 返回天降陷阱当前几何与阶段：idle / warn / drop / rest
function computeFallingRect(f, t) {
  const H = CONFIG.hazards.falling;
  const period = f.period || 3.0, warn = f.warn || 0.75;
  const startY = f.y + (H.startOffsetY || -260);
  const dropDur = Math.abs(f.y - startY) / (f.dropSpeed || 620);
  const local = ((t + (f.phase || 0)) % period + period) % period;
  if (local < warn) return { x: f.x, y: startY, w: f.w, h: f.h, kind: f.kind,
                             phase: 'warn', warnK: local / warn, active: false };
  if (local < warn + dropDur) {
    const k = (local - warn) / dropDur;
    return { x: f.x, y: startY + (f.y - startY) * k, w: f.w, h: f.h, kind: f.kind,
             phase: 'drop', warnK: 1, active: true };
  }
  if (local < warn + dropDur + (H.rest || 0.45)) {
    return { x: f.x, y: f.y, w: f.w, h: f.h, kind: f.kind,
             phase: 'rest', warnK: 1, active: true };
  }
  return { x: f.x, y: startY, w: f.w, h: f.h, kind: f.kind,
           phase: 'idle', warnK: 0, active: false };
}
'''
html = replace_once(html, anchor_core, anchor_core + hazard_helpers, "CORE hazard helpers")

# 4) createLevelState：加入 monsters 与 falling 运行时状态
old_state = "    airJumpsUsed: 0,\n    ridingIndex: -1, wasOnGround: false, landSquash: 0\n  };"
new_state = ("    airJumpsUsed: 0,\n    ridingIndex: -1, wasOnGround: false, landSquash: 0,\n"
             "    monsters: (level.monsters || []).map(() => ({ alive: true })),\n"
             "    falling: (level.falling || []).map(() => ({ hit: false })),\n"
             "    stompScore: 0\n  };")
html = replace_once(html, old_state, new_state, "createLevelState")

# 5) stepPhysics：ev 增加 stomped / diedBy；落地后加入怪兽与天降陷阱判定
old_ev = "  const ev = { jumped: false, doubleJumped: false, landed: false, cut: false, stars: [], died: null, cleared: false };"
new_ev = "  const ev = { jumped: false, doubleJumped: false, landed: false, cut: false, stomped: 0, stars: [], died: null, diedBy: null, cleared: false };"
html = replace_once(html, old_ev, new_ev, "stepPhysics ev")

old_spike_check = """  const playerRect = { x: pl.x, y: pl.y, w: pl.w, h: pl.h };
  for (const sp of state.level.spikes) {
    for (const tri of getSpikeTriangles(sp)) {
      if (rectOverlap(playerRect, getSpikeHitbox(tri))) { ev.died = 'spike'; state.result = 'failed'; break; }
    }
    if (state.result) break;
  }
  if (!state.result && pl.y > J.killY) { ev.died = 'fall'; state.result = 'failed'; }"""
new_spike_check = """  const playerRect = { x: pl.x, y: pl.y, w: pl.w, h: pl.h };
  for (const sp of state.level.spikes) {
    for (const tri of getSpikeTriangles(sp)) {
      if (rectOverlap(playerRect, getSpikeHitbox(tri))) { ev.died = 'spike'; ev.diedBy = 'spike'; state.result = 'failed'; break; }
    }
    if (state.result) break;
  }
  // SH-15：怪兽判定（walker 可踩头消灭弹起；碰撞即死）
  const HZ = CONFIG.hazards;
  if (!state.result && state.level.monsters && state.level.monsters.length) {
    for (let i = 0; i < state.level.monsters.length; i++) {
      const ms = state.monsters[i];
      if (!ms.alive) continue;
      const m = state.level.monsters[i];
      const r = computeMonsterRect(m, state.levelTime);
      const hb = insetRect(r, m.kind === 'walker' ? HZ.walker.hitboxInset : HZ.flyer.hitboxInset);
      if (!rectOverlap(playerRect, hb)) continue;
      // 踩头：玩家下落且上一帧脚底不高于怪顶 +10px
      if (m.kind === 'walker' && pl.vy > 0 && prevBottom <= r.y + 12) {
        ms.alive = false;
        pl.vy = HZ.walker.stompBounce;
        pl.onGround = false;
        state.coyoteTimer = 0;
        ev.stomped++;
        state.stompScore += HZ.walker.stompPoints;
        spawnParticles('star', r.x + r.w / 2, r.y);
        sfx(480, .12, 'triangle', .06);
      } else {
        ev.died = 'monster'; ev.diedBy = m.kind; state.result = 'failed'; break;
      }
    }
  }
  // SH-15：天降陷阱判定（仅 drop/rest 阶段有碰撞体，预警阶段安全）
  if (!state.result && state.level.falling && state.level.falling.length) {
    for (const f of state.level.falling) {
      const fr = computeFallingRect(f, state.levelTime);
      if (!fr.active) continue;
      if (rectOverlap(playerRect, insetRect(fr, HZ.falling.hitboxInset))) {
        ev.died = 'falling'; ev.diedBy = f.kind; state.result = 'failed'; break;
      }
    }
  }
  if (!state.result && pl.y > J.killY) { ev.died = 'fall'; ev.diedBy = 'fall'; state.result = 'failed'; }"""
html = replace_once(html, old_spike_check, new_spike_check, "stepPhysics hazards")

HTML.write_text(html, encoding="utf-8")
print(f"[OK] 核心层集成完成 -> {HTML} ({HTML.stat().st_size} bytes)")
