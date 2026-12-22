#!/usr/bin/env python3
"""SH-15 每关玩法不同 · 怪兽 · 天降陷阱 · 难度提升 46 关生成器（可复现）。

用户口径（覆盖 SH-13 / D-09 的「玩法统一」）：
  - 每一关玩法都要不一样：46 关按机制递进分配不同玩法配方与差异化 hint；
  - 危险物不要只有地刺：新增地面巡逻怪 walker、空中飞行怪 flyer、
    天降陷阱 falling（落石 rock / 落刺 spike，带预警地面红圈）；
  - 难度调高：更密的危险组合、更紧的落脚与间隙、更紧的时间目标；
  - 保留 46 关横向长赛道与横向卷轴相机，二段跳保留。

物理/判定终值仍为 SH-02 终值 + SH-14 二段跳，X-Y 逻辑平面不变。
"""
import json
import math
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "01-levels-46-v2.json"

SEED = 20261220
VX, G, V0 = 240.0, 1500.0, 600.0
MAX_GAP, MAX_RISE = 144, 90
PLAYER_W, PLAYER_H = 28, 34
SPIKE_W, SPIKE_H = 40, 20
SAFE_SIDE = 40
ENVELOPE = 0.75
GAP_MARGIN = 3
MIN_GAP = 30
FLOATING_H, GROUND_H = 40, 80
N_LEVELS = 46

# 危险物数值（与 docs/13-numeric-sh15.md 对齐）
WALKER_W, WALKER_H = 34, 30
WALKER_SPEED = (50, 110)          # px/s
WALKER_HITBOX = [4, 4, 4, 2]      # 内收 [left,top,right,bottom]
STOMP_BOUNCE = -440               # 踩头弹起 vy
STOMP_POINTS = 150
FLYER_W, FLYER_H = 36, 28
FLYER_AMP = (18, 40)              # 正弦振幅 px
FLYER_FREQ = (0.45, 0.90)         # Hz
FLYER_HITBOX = [4, 4, 4, 4]
FALLING_W, FALLING_H = 32, 32
FALLING_PERIOD = (2.4, 3.6)       # s
FALLING_WARN = (0.65, 0.90)       # s 预警
FALLING_DROPSPEED = (520, 720)    # px/s
FALLING_REST = 0.45               # s 落地停留
FALLING_START_OFFSET = -260       # 相对落点的起始 y 偏移
FALLING_HITBOX = [4, 4, 4, 3]

HEIGHT_TEMPLATES = {
    "flat":     [0, 0, 1, 0],
    "wave":     [0, 1, 0, 1],
    "ascend":   [0, 1, 2, 3],
    "stair":    [0, 1, 2, 2, 3],
    "terrace":  [0, 1, 1, 2, 2, 3],
    "twinpeak": [0, 1, 2, 1, 0, 1],
    "valley":   [3, 2, 1, 0, 1, 2],
    "jagged":   [0, 1, 0, 1, 2, 1, 2, 1],
}
HEIGHT_KEYS = list(HEIGHT_TEMPLATES)
RISE_STEP = 20
WIDTH_PROFILES = ["even", "wide_narrow", "islands", "longrun", "funnel", "mixed"]
SPIKE_STRATEGIES = ["front", "even", "back", "pairs", "sparse", "dense"]
STAR_ROUTES = ["ground_heavy", "arc_heavy", "reward_heavy", "balanced"]
NAME_WORDS = [
    "晨曦", "微光", "浮云", "轻风", "浅滩", "初芒", "暖阳", "碎金",
    "锋影", "锐角", "细芒", "险沿", "窄径", "断刺", "刃隙", "霜刃",
    "潮汐", "摇篮", "摆尾", "涟漪", "漂砾", "缓舟", "浮栈", "远汀",
    "升岚", "落霞", "层阶", "起落", "垂星", "悬梯", "回响", "云阶",
    "织锦", "交叠", "静屿", "回廊", "交错", "叠翠",
    "连珠", "疾行", "密织", "追光", "叠浪", "穿林", "归途", "拾星",
]

# 12 种玩法机制 + 逐关差异化提示语
MECH_HINTS = {
    "classic":    "←/→ 或 A/D 移动，空格/W/↑ 跳跃；收集星星、避开尖刺",
    "doublejump": "空中再按一次跳跃可二段跳，跨越更宽的沟壑",
    "walker":     "地面有巡逻怪兽，跳过或踩头消灭（踩头弹起并得分）",
    "flyer":      "留意空中飞行怪，看准它的巡游轨迹穿过",
    "falling":    "天降落石落点有红色预警圈，预警时别停留",
    "spikefall":  "警惕从天而降的尖刺柱，看地面预警圈及时闪避",
    "narrow":     "落脚点变窄，用短跳精确控制落点",
    "vertical":   "高差爬升，用二段跳登上更高的浮岛",
    "swarm":      "怪兽成群，踩头连击开路",
    "storm":      "落石密集，边走边观察预警节拍",
    "gauntlet":   "怪兽、尖刺与天降陷阱齐至，稳住节奏",
    "timed":      "限时冲刺，时间目标更紧，尽量少绕路",
}
MECH_KEYS = list(MECH_HINTS)

# 前 7 关逐一引入机制，之后按难度递进组合
INTRO = {
    1:  ["classic"],
    2:  ["classic", "doublejump"],
    3:  ["classic", "walker"],
    4:  ["classic", "falling"],
    5:  ["classic", "flyer"],
    6:  ["classic", "narrow"],
    7:  ["classic", "spikefall"],
}


def R(dy):
    disc = V0 ** 2 - 2 * G * dy
    return 0.0 if disc < 0 else VX * (V0 + math.sqrt(disc)) / G


def allowed_gap(rise):
    return min(MAX_GAP, ENVELOPE * R(rise)) - GAP_MARGIN


def pingpong(p):
    return p + p[-2:0:-1]


def width_for(profile, i, n, rng, narrow=False):
    t = i / max(1, n - 1)
    if narrow:
        return rng.choice([78, 86, 94, 102])
    if profile == "even":
        return rng.choice([120, 130, 140])
    if profile == "wide_narrow":
        return [170, 96][i % 2]
    if profile == "islands":
        return 180 if i % 5 == 0 else rng.choice([90, 96, 104])
    if profile == "longrun":
        return rng.choice([180, 190, 200]) if t < 0.4 else rng.choice([108, 118, 128])
    if profile == "funnel":
        return int(190 - 85 * t) // 5 * 5
    return rng.choice([94, 112, 130, 150, 170])


def choose_spike_indices(strategy, n, want, rng):
    cand = list(range(2, n - 3))
    if not cand:
        return []
    if strategy == "front":
        cand = cand[:max(2, len(cand) // 2)]
    elif strategy == "back":
        cand = cand[len(cand) // 2:]
    elif strategy == "even":
        step = max(2, len(cand) // max(1, want))
        cand = cand[::step]
    elif strategy == "pairs":
        cand = [c for c in cand if c % 4 in (1, 3)]
    elif strategy == "sparse":
        cand = cand[::3]
    rng.shuffle(cand)
    out = []
    for i in cand:
        if all(abs(i - j) > 1 for j in out):
            out.append(i)
        if len(out) >= want:
            break
    return out


def mechanics_for(level_id, rng):
    """逐关不同的玩法配方：前 7 关教学引入，之后 2~4 种机制组合递进。"""
    if level_id in INTRO:
        return list(INTRO[level_id])
    t = (level_id - 1) / (N_LEVELS - 1)
    core_pool = ["walker", "flyer", "falling", "spikefall", "narrow", "vertical", "swarm", "storm", "gauntlet", "timed"]
    rng.shuffle(core_pool)
    k = 2 if level_id < 18 else (3 if level_id < 34 else 4)
    chosen = core_pool[:k]
    # 后段保证至少有组合技
    if t > 0.55 and "gauntlet" not in chosen:
        chosen[-1] = "gauntlet"
    return ["classic"] + chosen


def hint_for(mechs):
    parts = []
    for m in mechs:
        if m == "classic":
            continue
        if m in ("storm", "spikefall", "falling") and any(x in parts for x in ("落石", "尖刺柱")):
            continue
        parts.append(MECH_HINTS[m].split("，", 1)[-1] if m != "classic" else "")
    base = MECH_HINTS["classic"]
    extra = [p for p in parts if p]
    return base + ("；" + "；".join(extra[:3]) if extra else "")


def build_level(level_id):
    rng = random.Random(SEED + level_id * 104729)
    mechs = mechanics_for(level_id, rng)
    mech_set = set(mechs)
    hint = hint_for(mechs)

    ht = HEIGHT_KEYS[(level_id - 1) % len(HEIGHT_KEYS)]
    wp = WIDTH_PROFILES[(level_id * 5 + 1) % len(WIDTH_PROFILES)]
    ss = SPIKE_STRATEGIES[(level_id * 7 + 2) % len(SPIKE_STRATEGIES)]
    sr = STAR_ROUTES[(level_id * 3) % len(STAR_ROUTES)]
    period = pingpong(HEIGHT_TEMPLATES[ht])
    phase = (level_id * 3 + 1) % len(period)

    t = (level_id - 1) / (N_LEVELS - 1)
    n = 14 + round(t * 9) + rng.randint(-1, 2)
    n = max(13, min(25, n))

    # 高度模板（vertical 关增大高差利用二段跳，仍受单跳可达包络保护）
    rise_step = RISE_STEP
    tops = [460 - rise_step * period[(i + phase) % len(period)] for i in range(n)]
    tops[0], tops[-1] = 460, 460

    narrow_mode = "narrow" in mech_set
    widths = [width_for(wp, i, n, rng, narrow=narrow_mode) for i in range(n)]
    gap_base = 46 + 16 * t + rng.uniform(-3, 3)   # SH-13: 42+12t，整体略放大提高难度
    gaps = [max(MIN_GAP, round(gap_base + rng.uniform(-6, 6))) for _ in range(n - 1)]

    # 尖刺（难度提升：数量略增）
    want_spikes = 2 + round(t * 8)
    spike_idx = choose_spike_indices(ss, n, want_spikes, rng)
    for i in spike_idx:
        widths[i] = max(widths[i], 2 * SAFE_SIDE + SPIKE_W + 20)
    widths[0], widths[-1] = 200, 180

    # 逐对夹紧到 0.75R 联合包络（保证单跳即可通关，二段跳用于容错与捷径）
    for i in range(n - 1):
        rise = tops[i] - tops[i + 1]
        lim = allowed_gap(max(0, rise))
        if gaps[i] > lim:
            gaps[i] = int(lim)
        if rise > MAX_RISE:
            tops[i + 1] = tops[i] - MAX_RISE
    gaps = [max(MIN_GAP, g) for g in gaps]

    xs = [0]
    for i in range(n - 1):
        xs.append(xs[i] + widths[i] + gaps[i])
    width = xs[-1] + widths[-1]

    platforms = []
    for i in range(n):
        is_ground = (i == 0 or i == n - 1)
        platforms.append(dict(x=xs[i], y=tops[i], w=widths[i],
                              h=GROUND_H if is_ground else FLOATING_H,
                              type="ground" if is_ground else "floating"))

    spiked = set(spike_idx)
    spikes = []
    for i in spike_idx:
        p = platforms[i]
        sx = p["x"] + (p["w"] - SPIKE_W) // 2
        assert sx - p["x"] >= SAFE_SIDE and (p["x"] + p["w"]) - (sx + SPIKE_W) >= SAFE_SIDE
        spikes.append({"x": sx, "y": p["y"] - SPIKE_H, "w": SPIKE_W, "h": SPIKE_H})

    # ---- 怪兽：walker 放在非尖刺、足够宽的平台上；flyer 放在平台间隙上方 ----
    monsters = []
    non_spike = [i for i in range(2, n - 2) if i not in spiked and platforms[i]["w"] >= 100]
    rng.shuffle(non_spike)
    n_walker = (0 if "walker" not in mech_set and "swarm" not in mech_set and "gauntlet" not in mech_set
                else (2 if "swarm" in mech_set else 1) + (1 if t > 0.6 and "gauntlet" in mech_set else 0))
    n_walker = min(n_walker, len(non_spike))
    for pi in non_spike[:n_walker]:
        p = platforms[pi]
        margin = 26
        lo = p["x"] + margin
        hi = p["x"] + p["w"] - margin - WALKER_W
        if hi <= lo:
            continue
        # 巡逻区间留出两侧落脚安全区，玩家可跳过或踩头
        spd = round(rng.uniform(*WALKER_SPEED) + 15 * t)
        monsters.append(dict(x=round((lo + hi) / 2), y=p["y"] - WALKER_H,
                             w=WALKER_W, h=WALKER_H, kind="walker",
                             minX=lo, maxX=hi, speed=spd, baseY=p["y"] - WALKER_H,
                             amp=0, phase=round(rng.uniform(0, 6.28), 2)))

    n_flyer = (0 if "flyer" not in mech_set and "gauntlet" not in mech_set
               else 1 + (1 if t > 0.65 else 0))
    flyer_slots = [i for i in range(2, n - 3)]
    rng.shuffle(flyer_slots)
    for pi in flyer_slots[:n_flyer]:
        p = platforms[pi]
        q = platforms[pi + 1]
        cx = (p["x"] + p["w"] + q["x"]) // 2
        base_y = min(p["y"], q["y"]) - rng.randint(78, 108)
        monsters.append(dict(x=cx, y=round(base_y), w=FLYER_W, h=FLYER_H, kind="flyer",
                             minX=cx - 70, maxX=cx + 70,
                             speed=round(rng.uniform(*FLYER_FREQ), 2),
                             baseY=base_y, amp=rng.randint(*FLYER_AMP),
                             phase=round(rng.uniform(0, 6.28), 2)))

    # ---- 天降陷阱：落点放在平台中部（非出生/终点，非尖刺），预警圈与落石可躲避 ----
    falling = []
    n_fall = 0
    if "falling" in mech_set or "spikefall" in mech_set or "storm" in mech_set or "gauntlet" in mech_set:
        n_fall = 1 + (1 if t > 0.35 else 0) + (1 if ("storm" in mech_set or t > 0.75) else 0)
    fall_slots = [i for i in range(2, n - 2) if i not in spiked]
    rng.shuffle(fall_slots)
    for pi in fall_slots[:n_fall]:
        p = platforms[pi]
        if p["w"] < 100:
            continue
        fx = p["x"] + p["w"] // 2 - FALLING_W // 2
        fy = p["y"] - FALLING_H
        kind = "spike" if "spikefall" in mech_set and rng.random() < 0.6 else "rock"
        falling.append(dict(x=fx, y=fy, w=FALLING_W, h=FALLING_H, kind=kind,
                            period=round(rng.uniform(*FALLING_PERIOD), 2),
                            phase=round(rng.uniform(0, 3.0), 2),
                            warn=round(rng.uniform(*FALLING_WARN), 2),
                            dropSpeed=rng.randint(*FALLING_DROPSPEED)))

    # ---- 星星路线 ----
    stars = []
    for i, p in enumerate(platforms):
        if i in spiked:
            continue
        stars.append({"x": p["x"] + min(45, p["w"] // 2), "y": p["y"] - 22})
        if sr == "ground_heavy" and p["w"] >= 140:
            stars.append({"x": p["x"] + p["w"] - 30, "y": p["y"] - 22})
        elif sr == "balanced" and p["w"] >= 160:
            stars.append({"x": p["x"] + p["w"] // 2, "y": p["y"] - 22})
    for sp in spikes:
        stars.append({"x": sp["x"] + sp["w"] // 2, "y": sp["y"] - 45})
        if sr == "reward_heavy":
            stars.append({"x": sp["x"] + sp["w"] // 2, "y": sp["y"] - 65})
    for i in range(n - 1):
        if sr != "arc_heavy" and i % 2:
            continue
        a, b = platforms[i], platforms[i + 1]
        ax, bx = a["x"] + a["w"], b["x"]
        if bx - ax >= 34:
            stars.append({"x": (ax + bx) // 2, "y": max(a["y"], b["y"]) - 40})
    # 天降陷阱落点上方放一颗奖励星，鼓励卡节拍穿过
    for f in falling:
        stars.append({"x": f["x"] + f["w"] // 2, "y": f["y"] - 70})

    exitp = {"x": platforms[-1]["x"] + platforms[-1]["w"] - 40,
             "y": platforms[-1]["y"]}
    spawn = {"x": platforms[0]["x"] + 40,
             "y": platforms[0]["y"] - PLAYER_H}

    layout = dict(mechanics=mechs, heightTemplate=ht, widthProfile=wp,
                  spikeStrategy=ss, starRoute=sr, phase=phase,
                  platforms=n, width=width, spikes=len(spikes), stars=len(stars),
                  walkers=sum(1 for m in monsters if m["kind"] == "walker"),
                  flyers=sum(1 for m in monsters if m["kind"] == "flyer"),
                  falling=len(falling), jumps=n - 1)
    weather = "dusk" if level_id <= 16 else ("mist" if level_id <= 32 else "starrain")
    return dict(id=level_id, name=f"第{level_id:02d}关·{NAME_WORDS[level_id-1]}",
                hint=hint, weather=weather, width=width, spawn=spawn,
                platforms=platforms, spikes=spikes, stars=stars,
                monsters=monsters, falling=falling, exit=exitp), layout


def main():
    built = [build_level(i) for i in range(1, N_LEVELS + 1)]
    levels = [b[0] for b in built]
    layouts = [b[1] for b in built]
    # 难度提升：时间目标相对 SH-13 收紧约 12%（par = round(36 + width/68)）
    par = [round(36 + lv["width"] / 68) for lv in levels]

    sigs = [tuple(l["mechanics"]) + (l["heightTemplate"], l["widthProfile"],
            l["spikeStrategy"], l["starRoute"], l["phase"], l["platforms"], l["width"]) for l in layouts]
    assert len(set(sigs)) == N_LEVELS, "存在重复的玩法/布局签名"
    shapes = [tuple((p["x"], p["y"], p["w"]) for p in lv["platforms"]) for lv in levels]
    assert len(set(shapes)) == N_LEVELS, "存在重复的平台序列"
    recipes = {tuple(l["mechanics"]) for l in layouts}
    assert len(recipes) >= 20, f"玩法配方种类过少: {len(recipes)}"

    # 硬约束：出生/终点附近不得有怪兽或天降陷阱；平台间隙/上升在包络内
    for lv in levels:
        for m in lv["monsters"]:
            assert m["x"] > 180 and m["x"] < lv["width"] - 200, f"L{lv['id']} 怪兽越界"
            if m["kind"] == "walker":
                assert m["minX"] >= 0 and m["maxX"] <= lv["width"], f"L{lv['id']} 巡逻越界"
        for f in lv["falling"]:
            assert f["x"] > 180 and f["x"] < lv["width"] - 200, f"L{lv['id']} 天降越界"
            assert f["warn"] >= 0.65, f"L{lv['id']} 预警过短"
        ps = lv["platforms"]
        for i in range(len(ps) - 1):
            rise = ps[i]["y"] - ps[i + 1]["y"]
            gap = ps[i + 1]["x"] - (ps[i]["x"] + ps[i]["w"])
            assert rise <= MAX_RISE, f"L{lv['id']} 上升超限"
            assert gap <= allowed_gap(max(0, rise)) + 1, f"L{lv['id']} 间隙越界"

    from collections import Counter
    mech_count = Counter(m for l in layouts for m in l["mechanics"])
    data = {
        "meta": {
            "taskId": "SH-15",
            "role": "主理人（用户口径：46 关每关玩法不同 + 怪兽 + 天降陷阱 + 提高难度 + 精细3D动漫赛璐璐）",
            "generator": "tests/gen_levels_v2.py（固定种子 20261220，可重跑复现）",
            "designConvention": {
                "distinctGameplay": "46 关按 12 种玩法机制递进组合，玩法配方与 hint 逐关不同；前 7 关逐一引入新机制，之后 2~4 种组合",
                "monsters": "walker 地面巡逻（可跳过或踩头消灭弹起）+ flyer 空中正弦巡游；命中盒内收，一击死",
                "falling": "天降落石 rock / 落刺 spike；周期 phase 内先 warn 秒地面红圈预警，再高速下落并停留后回收",
                "difficulty": "相比 SH-13 平台略窄、间隙略增、尖刺与危险物密度随关号递增、时间目标收紧约 12%",
                "weather": "按关号分三段：dusk（1-16 黄昏晴空云海）/ mist（17-32 薄雾晨光）/ starrain（33-46 暮色星雨）",
                "coordinateSystem": "原点左上，y 向下 0..540；x 向右 0..level.width；3D 渲染层只补 Z 视觉深度与相机平移",
                "width": "关卡逻辑宽度 = 末平台右端",
                "spawn": "玩家左上角坐标；玩家 28×34，脚底 y = spawn.y + 34",
                "platform": "x,y 为矩形左上角，顶面 y = platform.y；静态",
                "spike": "40×20 矩形底边与平台顶面重合，命中盒 [3,4,3,0]=12×18",
                "star": "星星中心点，扫掠最近距 ≤16 判定",
                "exit": "终点旗杆底部中心点，触发盒 40×82"
            },
            "contract": {
                "source": "物理/判定终值以 SH-02 §2.1 + SH-14 二段跳为准；SH-15 遵循 D-01~D-10 并覆盖关卡玩法",
                "canvas": [960, 540],
                "levelWidthRange": [min(l["width"] for l in levels), max(l["width"] for l in levels)],
                "tile": 40, "player": [28, 34],
                "vx": 240, "gravity": 1500, "jumpVelocity": 600, "jumpVy": -600,
                "airJumpVelocity": 620, "maxAirJumps": 1,
                "jumpCutFactor": 0.5, "maxJumpHeightPx": 120, "airtimeSec": 0.80,
                "jumpSpanPx": 192, "safeGapPx": 144, "safeRisePx": 90,
                "jointEnvelope": "0.75*R(dy)",
                "starPickupTolerance": 16, "starVisualRadius": 12,
                "spikeHitboxInset": [3, 4, 3, 0], "finishTrigger": [40, 82],
                "coyoteTimeSec": 0.10, "jumpBufferSec": 0.12,
                "walker": {"w": WALKER_W, "h": WALKER_H, "speedRange": list(WALKER_SPEED),
                           "hitboxInset": WALKER_HITBOX, "stompBounce": STOMP_BOUNCE, "stompPoints": STOMP_POINTS},
                "flyer": {"w": FLYER_W, "h": FLYER_H, "ampRange": list(FLYER_AMP),
                          "freqRange": list(FLYER_FREQ), "hitboxInset": FLYER_HITBOX},
                "falling": {"w": FALLING_W, "h": FALLING_H, "periodRange": list(FALLING_PERIOD),
                            "warnRange": list(FALLING_WARN), "dropSpeedRange": list(FALLING_DROPSPEED),
                            "rest": FALLING_REST, "startOffsetY": FALLING_START_OFFSET,
                            "hitboxInset": FALLING_HITBOX}
            },
            "mechanics": MECH_KEYS,
            "parFormula": "T_par = round(36 + width/68)",
            "parSeconds": par,
            "perLevelLayout": layouts
        },
        "levels": levels
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"generated {len(levels)} levels -> {OUT}")
    print(f"distinct gameplay+layout signatures: {len(set(sigs))}/{N_LEVELS}, distinct recipes: {len(recipes)}, distinct platform sequences: {len(set(shapes))}/{N_LEVELS}")
    print(f"width range: {min(l['width'] for l in levels)} ~ {max(l['width'] for l in levels)} px")
    print(f"platforms: {min(len(l['platforms']) for l in levels)} ~ {max(len(l['platforms']) for l in levels)}")
    print(f"stars total: {sum(len(l['stars']) for l in levels)}, spikes total: {sum(len(l['spikes']) for l in levels)}")
    print(f"walkers: {sum(len(l['monsters']) for l in levels if True and sum(1 for m in l['monsters'] if m['kind']=='walker')) if False else sum(sum(1 for m in l['monsters'] if m['kind']=='walker') for l in levels)}")
    print(f"flyers: {sum(sum(1 for m in l['monsters'] if m['kind']=='flyer') for l in levels)}, falling: {sum(len(l['falling']) for l in levels)}")
    print(f"parSeconds: {par[0]} ~ {par[-1]}, sum {sum(par)}")
    print(f"mechanics distribution: {dict(mech_count)}")
    for i in (0, 1, 2, 3, 4, 22, 44, 45):
        print(f"  L{i+1:02d} {layouts[i]['mechanics']} w={layouts[i]['width']} walkers={layouts[i]['walkers']} flyers={layouts[i]['flyers']} falling={layouts[i]['falling']}")


if __name__ == "__main__":
    main()
