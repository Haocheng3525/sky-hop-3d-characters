extends Node2D
## Procedural twinkling star points drawn over the dusk gradient.
## Deterministic seed; `step(delta)` allows headless scenario tests to advance time.

const STAR_COUNT := 200
var _stars: Array[Dictionary] = []
var _t: float = 0.0

func _ready() -> void:
	_build_stars()
	queue_redraw()

func _build_stars() -> void:
	_stars.clear()
	var vp := Vector2.ZERO
	if is_inside_tree():
		vp = get_viewport_rect().size
	if vp.x < 10.0 or vp.y < 10.0:
		vp = Vector2(1280.0, 720.0)
	var rng := RandomNumberGenerator.new()
	rng.seed = 20261222
	for _i in range(STAR_COUNT):
		var h := rng.randf()
		_stars.append({
			"pos": Vector2(rng.randf() * vp.x, rng.randf() * vp.y * 0.90),
			"r": 0.7 + rng.randf() * 1.3,
			"h": h,
			"speed": 1.2 + h * 1.8,
			"phase": h * 62.8,
		})

func _process(delta: float) -> void:
	step(delta)

func step(delta: float) -> void:
	_t += delta
	queue_redraw()

func get_star_count() -> int:
	if _stars.is_empty():
		_build_stars()
	return _stars.size()

func _draw() -> void:
	if _stars.is_empty():
		_build_stars()
	var base := Color(0.86, 0.90, 1.0)
	var glow := Color(0.725, 0.651, 0.910)
	for s in _stars:
		var h := float(s["h"])
		var breath := 0.55 + 0.45 * sin(_t * float(s["speed"]) + float(s["phase"]))
		var col := base.lerp(glow, h)
		col.a = clampf(breath * (0.45 + 0.55 * h), 0.05, 1.0)
		draw_circle(s["pos"], float(s["r"]), col)
