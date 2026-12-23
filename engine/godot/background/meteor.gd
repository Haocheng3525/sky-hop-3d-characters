extends Node2D
## One shooting-star streak moving diagonally down-right with a fading trail.
## Port of the 5-meteor loop in sky-hop-3d/index.html FS_SKY (mdir = (0.78, -0.62) in GL UV).

@export var index: int = 0
var _viewport: Vector2 = Vector2(1280.0, 720.0)
var _dir: Vector2 = Vector2(0.78, 0.62).normalized()
var _period: float = 1.75
var _phase: float = 0.0
var _start: Vector2 = Vector2.ZERO
var _bright: float = 0.6
var _col: Color = Color(0.94, 0.91, 1.0)
var _t: float = 0.0
var _progress: float = 0.0
var _active: bool = false

func _ready() -> void:
	configure(index)

func configure(i: int) -> void:
	index = i
	var vp := Vector2.ZERO
	if is_inside_tree():
		vp = get_viewport_rect().size
	_viewport = vp if vp.x > 10.0 and vp.y > 10.0 else Vector2(1280.0, 720.0)
	var fi := float(i)
	_period = 1.75 + fi * 0.20
	_phase = fi * 0.37 / _period + fi * 0.20
	_start = Vector2(0.10 + fi * 0.185, 0.06 + 0.05 * absf(sin(fi * 1.9)) + (0.08 if fi >= 2.0 else 0.0)) * _viewport
	_bright = 0.28 + 0.56 * (0.5 + 0.5 * sin((fi + 1.0) * 127.1 + 7.3 * 311.7))
	_col = Color(0.92, 0.90, 1.0).lerp(Color(1.0, 0.84, 0.80), 0.5 + 0.5 * sin((fi + 3.0) * 127.1 + 2.1 * 311.7))
	evaluate(0.0)

func _process(delta: float) -> void:
	step(delta)

func step(delta: float) -> void:
	_t += delta
	evaluate(_t)

func evaluate(t: float) -> void:
	var cyc := fposmod(t / _period + _phase, 1.0)
	var p := cyc / 0.82
	_active = p < 1.0
	_progress = clampf(p, 0.0, 1.0)
	position = _start + _dir * (minf(p, 1.0) * 0.34) * _viewport.x
	queue_redraw()

func get_fade() -> float:
	if not _active:
		return 0.0
	var fade_in := smoothstep(0.0, 0.10, _progress)
	var fade_out := 1.0 - smoothstep(0.74, 1.0, _progress)
	return fade_in * fade_out * _bright

func get_progress() -> float:
	return _progress

func _draw() -> void:
	var fade := get_fade()
	if fade <= 0.001:
		return
	var trail_len := 44.0 + float(index) * 4.0
	var pts := PackedVector2Array()
	var cols := PackedColorArray()
	var steps := 8
	for k in range(steps):
		var f := float(k) / float(steps - 1)
		pts.append(-_dir * (trail_len * f))
		var a := fade * (1.0 - f) * (1.0 - f) * 0.80
		cols.append(Color(_col.r, _col.g, _col.b, a))
	draw_polyline_colors(pts, cols, 2.4, true)
	draw_circle(Vector2.ZERO, 2.5, Color(_col.r, _col.g, _col.b, fade))
	draw_circle(Vector2.ZERO, 6.5, Color(_col.r, _col.g, _col.b, fade * 0.22))
