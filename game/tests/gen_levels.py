#!/usr/bin/env python3
"""SH-07 46 关参数化量产生成器（可复现、可重跑）。

由 7 个章节的难度参数 + 5 种参数化布局模板生成 46 关，写入 docs/01-levels-46.json。
仅标准库；固定种子 -> 确定性输出。生成后用 tests/level_selfcheck_46.py 独立校验。

物理口径：SH-02 终值（vx=240, g=1500, v0=600），坐标仍为 960×540 的 X-Y 平面，
3D 渲染层只补 Z 视觉深度，不改玩家 28×34、不改物理。
"""
import json
import math
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "01-levels-46.json"

SEED = 20261218
VX, G, V0 = 240.0, 1500.0, 600.0
MAX_GAP, MAX_RISE = 144, 90
CANVAS_W, CANVAS_H = 960, 540
PLAYER_W, PLAYER_H = 28, 34
PICKUP_R = 16
SPIKE_W, SPIKE_H = 40, 20
SAFE_SIDE = 40          # 尖刺两侧安全落脚区下限（SH-07 硬约束）
ENVELOPE = 0.75         # SH-02 §3.3 安全间隙 = 0.75*R(dy)
GAP_MARGIN = 3          # 生成时额外留的余量（超出安全包络的数值余量）
MIN_GAP = 24            # 保证是"一次跳跃"而非连成一片

FLOATING_H, GROUND_H = 40, 80

# ---- 章节表：7 章，7/7/7/7/6/6/6 = 46 关 ----
CHAPTERS = [
    dict(id=1, name="初跃之章", tag="初跃", count=7, theme="基础跳跃与星星收集",
         new_mechanic="更长的间隙与轻台阶、间隙上方弧线星",
         practice="宽起步平台 + 40px 小间隙，无尖刺无移动台",
         test="逐步放大间隙与台阶，加入间隙上方奖励星",
         n=5, rise=0, movex=0, movey=0, gap=40, spike_max=0, movers=0,
         templates=("linear", "ascend", "wave")),
    dict(id=2, name="针尖之章", tag="针尖", count=7, theme="尖刺危险与精准落点",
         new_mechanic="尖刺、短跳（松开减跳高）、尖刺正上方悬空星",
         practice="单枚尖刺放在宽平台中央，前后大安全区、无间隙压力",
         test="尖刺贴近落脚区，需在左右安全区精准落地并短跳越过",
         n=5, rise=20, movex=0, movey=0, gap=42, spike_max=3, movers=0,
         templates=("linear", "wave", "terrace")),
    dict(id=3, name="摆渡之章", tag="摆渡", count=7, theme="水平移动平台与相位预判",
         new_mechanic="水平漂移浮岛、等相位 vs 预判提前起跳",
         practice="1 个慢速小振幅移动台(moveX≤20)，最坏间隙小且邻近平台宽，本关无尖刺",
         test="增加移动台数量与振幅，需在移动落脚点上二次起跳",
         n=5, rise=20, movex=20, movey=0, gap=42, spike_max=2, movers=2,
         templates=("wave", "ascend", "linear")),
    dict(id=4, name="升降之章", tag="升降", count=7, theme="垂直升降平台与二段节奏",
         new_mechanic="moveY 升降台、升降+横移复合、随高度变化的起跳窗口",
         practice="1 个小振幅升降台(moveY≤10)，平顶邻近平台、本关无尖刺",
         test="升降与横移叠加，按最坏位移极值核算间隙与高差",
         n=6, rise=20, movex=20, movey=10, gap=38, spike_max=2, movers=2,
         templates=("terrace", "stair", "wave")),
    dict(id=5, name="织星之章", tag="织星", count=6, theme="机制组合与中途缓冲",
         new_mechanic="尖刺 + 移动台组合、无刺缓冲浮岛、窄落脚点",
         practice="中段设无尖刺静态缓冲浮岛，先单独复习组合中的新元素",
         test="组合加压但每关保留一处可停留的安全节点，防难度陡增",
         n=6, rise=25, movex=25, movey=10, gap=38, spike_max=3, movers=2,
         templates=("stair", "terrace", "wave")),
    dict(id=6, name="连锁之章", tag="连锁", count=6, theme="高密度连续跳与节奏链",
         new_mechanic="7 段窄岛链、连续起跳、多刺组与移动台相位连锁",
         practice="首关降低振幅与刺数，用宽平台复习连续跳节奏",
         test="窄岛链 + 星线引导 + 相位连锁，仍逐对满足 0.75R 包络",
         n=7, rise=25, movex=25, movey=15, gap=32, spike_max=3, movers=3,
         templates=("wave", "stair", "ascend")),
    dict(id=7, name="终章", tag="终章", count=6, theme="全机制综合与收束",
         new_mechanic="不引入新机制；尖刺/水平/升降移动台/星线/缓冲段综合调用",
         practice="首关以熟悉机制热身，宽起步平台与中段缓冲浮岛",
         test="长决策链与全收集风险权衡，末关收束到宽终点平台",
         n=6, rise=30, movex=30, movey=20, gap=36, spike_max=3, movers=3,
         templates=("stair", "ascend", "terrace", "wave")),
]

# 每章关名后半段（46 个互不重复）
NAME_WORDS = [
    ["晨曦", "微光", "浮云", "轻风", "浅滩", "初芒", "暖阳"],
    ["锋影", "锐角", "细芒", "险沿", "窄径", "断刺", "刃隙"],
    ["潮汐", "摇篮", "摆尾", "涟漪", "漂砾", "缓舟", "浮栈"],
    ["升岚", "落霞", "层阶", "起落", "垂星", "悬梯", "回响"],
    ["织锦", "交叠", "缓冲", "静屿", "回廊", "交错"],
    ["连珠", "疾行", "密织", "追光", "叠浪", "穿林"],
    ["归途", "星海", "长夜", "破晓", "终跃", "拾星"],
]

# 5 种参数化布局模板：相邻 pattern 差 ≤1，配合 rise_step ≤30 保证联合包络
PATTERNS = {
    "linear":  [0, 0, 0, 0, 0, 0, 0],
    "ascend":  [0, 1, 2, 2, 3, 2, 1],
    "wave":    [0, 1, 0, 1, 0, 1, 0],
    "stair":   [0, 1, 2, 1, 2, 1, 0],
    "terrace": [0, 1, 1, 2, 2, 1, 0],
}

BASE_WIDTHS = {
    5: [190, 130, 130, 120, 140],
    6: [180, 115, 110, 100, 100, 130],
    7: [170, 95, 95, 90, 90, 90, 120],
}

HINTS = {
    1: "←/→ 或 A/D 移动，空格/W/↑ 跳跃；观察间隙，收集星星抵达红旗",
    2: "尖刺碰不得；看准安全区落脚，轻点跳跃键可跳得更低更精准",
    3: "浮岛会左右漂移；等它靠近再起跳更稳，也可预判提前起跳抢时间",
    4: "浮岛会升降；等它抬到合适高度再跳，起跳速度不受平台带动",
    5: "尖刺与漂移岛同场；中途安全浮岛可以停下来观察相位",
    6: "窄岛一链接一链，保持跳跃节奏；星线会提示落点方向",
    7: "全部机制综合上场；稳妥推进或冲刺全收集，末段有宽平台收束",
}


def R(dy):
    """SH-02 §3.3：目标高 dy 时下降段水平可达距离 R(dy)=vx*t_desc。"""
    disc = V0 ** 2 - 2 * G * dy
    if disc < 0:
        return 0.0
    return VX * (V0 + math.sqrt(disc)) / G


def allowed_gap(worst_rise):
    return min(MAX_GAP, ENVELOPE * R(worst_rise))


def star_count(level_id):
    return 5 + min(3, (level_id - 1) // 12)


def chapter_of(level_id):
    acc = 0
    for ch in CHAPTERS:
        if level_id <= acc + ch["count"]:
            return ch, level_id - acc, acc
        acc += ch["count"]
    raise ValueError(level_id)


def build_level(level_id):
    ch, k, acc = chapter_of(level_id)
    practice = (k == 1)
    rng = random.Random(SEED + level_id * 7919)

    # 1) 布局规模与模板
    n = ch["n"]
    if k % 3 == 0:
        n = min(7, n + 1)
    template = ch["templates"][(k - 1) % len(ch["templates"])]
    pattern = PATTERNS[template]
    widths = list(BASE_WIDTHS[n])

    rise_step = ch["rise"] - (10 if practice else 0)
    rise_step = max(0, rise_step)
    tops = [max(360, min(470, 460 - rise_step * pattern[i])) for i in range(n)]
    # 首末平台为地面，顶面回到 460（契约建议 420..480）
    tops[0], tops[-1] = 460, 460

    # 2) 移动平台分配（中间平台，尽量不相邻）
    mvX = [0] * n
    mvY = [0] * n
    speed = [0.0] * n
    # 章节 movers=0 时（第1/2章）绝不产生移动平台，保证「一关一机制」
    n_movers = min(ch["movers"], 1) if practice else min(ch["movers"], max(0, n - 2))
    mid = list(range(1, n - 1))
    rng.shuffle(mid)
    chosen = []
    for i in mid:
        if all(abs(i - j) > 1 for j in chosen):
            chosen.append(i)
        if len(chosen) >= n_movers:
            break
    for i in chosen:
        amp_x = ch["movex"] // 2 if practice else ch["movex"]
        amp_y = ch["movey"] // 2 if practice else ch["movey"]
        # 振幅基准为 0 时不加抖动，避免生成 moveX=1 / moveY=2 之类的伪移动平台；
        # 抖动只向下不向上，保证 moveX/moveY 不超过 SH-09 §2.4 章节振幅上限（≤30 / ≤20）
        mvX[i] = min(amp_x, max(0, amp_x + rng.randint(-3, 0))) if amp_x > 0 else 0
        mvY[i] = min(amp_y, max(0, amp_y + rng.randint(-2, 0))) if amp_y > 0 else 0
        if mvX[i] or mvY[i]:
            # speed 上限 1.2Hz：周期 P≥0.833s≈滞空 0.8s，保证每周期 ≥3 个 250ms 反应窗口（SH-09 §2.4）
            speed[i] = round(min(1.2, 0.8 + 0.08 * (ch["id"] - 1) + rng.uniform(0, 0.15)), 2)

    # 3) 尖刺承载平台（需宽 ≥ 2*SAFE_SIDE + SPIKE_W = 120，取 130 留余量）
    # 第 2 章是「尖刺」引入章，其无风险练习关必须真的练一次刺：
    # 单枚刺放在宽平台中央、前后大安全区、间隙收窄，其他章练习关不放假危险物。
    spike_max = (1 if ch["id"] == 2 else 0) if practice else ch["spike_max"]
    spike_indices = []
    if spike_max:
        cand = [i for i in range(1, n - 1) if mvY[i] == 0]  # 刺不放在升降台上
        rng.shuffle(cand)
        spike_indices = cand[:min(spike_max, len(cand))]
        for i in spike_indices:
            widths[i] = max(widths[i], 130)
    # 终点平台须 ≥100 且静态
    widths[-1] = max(widths[-1], 130)
    mvX[-1] = mvY[-1] = 0
    speed[-1] = 0.0
    mvX[0] = mvY[0] = 0
    speed[0] = 0.0

    # 4) 基础间隙（按章节难度，practice 收窄）
    gap = ch["gap"] + rng.randint(-6, 6) - (12 if practice else 0)
    gap = max(MIN_GAP, gap)
    gaps = [gap + rng.randint(-4, 4) for _ in range(n - 1)]
    gaps = [max(MIN_GAP, g) for g in gaps]

    # 5) 逐对夹紧到 0.75R 联合包络（移动平台按最坏位移极值）
    for i in range(n - 1):
        for _ in range(200):
            wrise = (tops[i] + mvY[i]) - (tops[i + 1] - mvY[i + 1])
            wgap = gaps[i] + mvX[i] + mvX[i + 1]
            limit = allowed_gap(wrise) - GAP_MARGIN
            if wrise <= MAX_RISE and wgap <= limit and wgap <= MAX_GAP:
                break
            if wrise > MAX_RISE:
                if mvY[i + 1] > 0:
                    mvY[i + 1] = max(0, mvY[i + 1] - 5)
                elif mvY[i] > 0:
                    mvY[i] = max(0, mvY[i] - 5)
                else:
                    tops[i + 1] = min(470, tops[i + 1] + 10)
            else:
                if gaps[i] > MIN_GAP:
                    gaps[i] = max(MIN_GAP, gaps[i] - 4)
                elif mvX[i + 1] > 0:
                    mvX[i + 1] = max(0, mvX[i + 1] - 5)
                elif mvX[i] > 0:
                    mvX[i] = max(0, mvX[i] - 5)
                else:
                    tops[i + 1] = min(470, tops[i + 1] + 10)
        else:
            raise RuntimeError(f"L{level_id} 包络夹紧未收敛")

    # 6) 总宽拟合到 960（只缩小间隙/中间平台，不放大；不会破坏包络）
    # 尖刺承载平台保留 130px 下限，避免拟合过程把两侧安全区削到 <40
    min_w = [130 if i in spike_indices else 90 for i in range(n)]
    min_w[0], min_w[-1] = widths[0], widths[-1]
    # 若宽度预算容不下这么多的尖刺承载平台，按确定性顺序逐步撤掉尖刺平台
    while sum(min_w) + (n - 1) * MIN_GAP > CANVAS_W:
        if not spike_indices:
            raise RuntimeError(f"L{level_id} 即使无尖刺平台仍超宽")
        drop = spike_indices.pop()
        widths[drop] = BASE_WIDTHS[n][drop]
        min_w[drop] = 90
    for _ in range(400):
        total = sum(widths) + sum(gaps)
        if total <= CANVAS_W:
            break
        excess = total - CANVAS_W
        for i in range(n - 1):
            if excess <= 0:
                break
            cut = min(4, max(0, gaps[i] - MIN_GAP))
            gaps[i] -= cut
            excess -= cut
        if excess > 0:  # 间隙已到底，微缩中间平台
            for i in range(1, n - 1):
                if excess <= 0:
                    break
                cut = min(5, max(0, widths[i] - min_w[i]))
                widths[i] -= cut
                excess -= cut
    else:
        raise RuntimeError(f"L{level_id} 总宽无法拟合")

    # 7) 落 x 坐标
    xs = [0]
    for i in range(n - 1):
        xs.append(xs[i] + widths[i] + gaps[i])
    if xs[-1] + widths[-1] > CANVAS_W:
        raise RuntimeError(f"L{level_id} 右端越界")

    platforms = []
    for i in range(n):
        is_ground = (i == 0 or i == n - 1)
        p = dict(x=xs[i], y=tops[i], w=widths[i],
                 h=GROUND_H if is_ground else FLOATING_H,
                 type="ground" if is_ground else ("moving" if (mvX[i] or mvY[i]) else "floating"))
        if p["type"] == "moving":
            p["moveX"] = mvX[i]
            p["moveY"] = mvY[i]
            p["speed"] = speed[i]
        platforms.append(p)

    # 8) 尖刺：居中放在承载平台上，两侧安全区 ≥40
    spikes = []
    for i in spike_indices:
        p = platforms[i]
        sx = p["x"] + (p["w"] - SPIKE_W) // 2
        left, right = sx - p["x"], (p["x"] + p["w"]) - (sx + SPIKE_W)
        if left >= SAFE_SIDE and right >= SAFE_SIDE:
            spikes.append({"x": sx, "y": p["y"] - SPIKE_H, "w": SPIKE_W, "h": SPIKE_H})

    # 9) 星星：walk-over(顶-22) / 刺上方悬空(顶-65) / 间隙弧线星
    stars = []
    spiked = {i for i in spike_indices}
    # (a) 无刺平台各放 1 颗 walk-over
    for i in range(n):
        if i in spiked:
            continue
        p = platforms[i]
        stars.append({"x": p["x"] + min(45, p["w"] // 2), "y": p["y"] - 22})
    # (b) 刺上方悬空星（可选奖励）
    for sp in spikes:
        stars.append({"x": sp["x"] + sp["w"] // 2, "y": sp["y"] - 45})
    # (c) 间隙上方弧线星
    for i in range(n - 1):
        a, b = platforms[i], platforms[i + 1]
        ax = a["x"] + a["w"] + mvX[i]
        bx = b["x"] - mvX[i + 1]
        if bx - ax >= 40:
            stars.append({"x": (ax + bx) // 2,
                          "y": max(a["y"], b["y"]) - 40})
    # (d) 补足到目标星数（在宽平台上再放 walk-over，避开尖刺）
    want = star_count(level_id)
    for i in range(n):
        if len(stars) >= want:
            break
        if i in spiked:
            continue
        p = platforms[i]
        stars.append({"x": p["x"] + p["w"] - 30, "y": p["y"] - 22})
    stars = stars[:want]
    if len(stars) < want:
        raise RuntimeError(f"L{level_id} 星数不足")

    # 10) 终点与出生点
    last = platforms[-1]
    exitp = {"x": last["x"] + last["w"] - 40, "y": last["y"]}
    spawn = {"x": platforms[0]["x"] + 40, "y": platforms[0]["y"] - PLAYER_H}

    name = f"{ch['tag']}·{NAME_WORDS[ch['id'] - 1][k - 1]}"
    hint = HINTS[ch["id"]] + ("（本关为新机制无风险练习）" if practice and ch["id"] != 1 else "")
    return dict(id=level_id, name=name, hint=hint, spawn=spawn,
                platforms=platforms, spikes=spikes, stars=stars, exit=exitp)


def main():
    levels = [build_level(i) for i in range(1, 47)]
    data = {
        "meta": {
            "taskId": "SH-07",
            "role": "关卡设计师",
            "generator": "tests/gen_levels.py（固定种子 20261218，可重跑复现）",
            "designConvention": {
                "coordinateSystem": "原点左上，x 向右 0..960，y 向下 0..540；3D 渲染层只补 Z 视觉深度，不改 X-Y 平面与物理",
                "spawn": "玩家左上角坐标；玩家 28×34，脚底 y = spawn.y + 34",
                "platform": "x,y 为矩形左上角，顶面 y = platform.y；moving 以 base 为中心按正弦波 ±moveX/±moveY·sin(2π·speed·t) 往复，t 为本关累计游玩秒、重开重置；站立时叠加平台每步位移防滑落，起跳瞬间玩家水平速度只取输入 ±240 px/s、不继承平台横向速度（SH-02 §5.1）",
                "spike": "40×20 矩形，底边 spike.y+spike.h 与平台顶面重合；实现时按 2 枚并排三角尖刺渲染，命中盒逐枚内收 [3,4,3,0]",
                "star": "星星中心点；圆-AABB 判定 starPickupTolerance=16、视觉半径 12；开发按 D-04 采用扫掠判定",
                "exit": "终点旗杆底部中心点；触发盒杆底锚点 40×82",
                "platformHeight": "floating/moving h=40（草皮16+泥体24），ground h=80；均 ≥16px 防隧穿"
            },
            "contract": {
                "source": "物理/判定终值以 sky-hop/docs/02-numeric-framework.md (SH-02) 为准；SH-07 遵循 D-01~D-07",
                "canvas": [960, 540], "tile": 40, "player": [28, 34],
                "vx": 240, "gravity": 1500, "jumpVelocity": 600, "jumpVy": -600,
                "jumpCutFactor": 0.5, "maxJumpHeightPx": 120, "airtimeSec": 0.80,
                "jumpSpanPx": 192, "safeGapPx": 144, "safeRisePx": 90,
                "jointEnvelope": "0.75*R(dy)，R(dy)=vx*(v0+sqrt(v0^2-2*g*dy))/g；dy=0/40/60/80/90 -> 144/131/123/114/108",
                "starPickupTolerance": 16, "starVisualRadius": 12,
                "spikeHitboxInset": [3, 4, 3, 0], "finishTrigger": [40, 82],
                "coyoteTimeSec": 0.10, "jumpBufferSec": 0.12
            },
            "chapters": [
                {"id": c["id"], "name": c["name"], "levels": c["count"],
                 "theme": c["theme"], "newMechanic": c["new_mechanic"],
                 "practice": c["practice"], "test": c["test"]}
                for c in CHAPTERS
            ],
            "templates": sorted(PATTERNS.keys()),
            "levelIntents": [{"id": lv["id"], "name": lv["name"],
                              "chapter": chapter_of(lv["id"])[0]["id"],
                              "practice": chapter_of(lv["id"])[1] == 1}
                             for lv in levels]
        },
        "levels": levels
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"generated {len(levels)} levels -> {OUT}")
    print(f"stars total: {sum(len(l['stars']) for l in levels)}")
    print(f"chapters: {[(c['id'], c['count']) for c in CHAPTERS]}")


if __name__ == "__main__":
    main()
