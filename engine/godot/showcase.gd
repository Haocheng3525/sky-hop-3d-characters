extends Node3D
## CharacterShowcase — 四角色切换 + Idle/Jump 状态机 (Godot 4.8)
## 叠加 Web 版暮紫星空 + 彩色体积云 + 斜向流星背景。
## 可用键盘 1-4 切换、空格跳跃、A/D 左右移动；也可脚本调用 select_character/jump/move。

const CHAR_PATHS := [
	"res://characters/minion.glb",
	"res://characters/bean.glb",
	"res://characters/runner.glb",
	"res://characters/monster.glb",
]
const CHAR_NAMES := ["minion", "bean", "runner", "monster"]

const CLOUD_PATHS := [
	"res://background/Cloud_1.glb",
	"res://background/Cloud_2.glb",
	"res://background/Cloud_3.glb",
]
const CLOUD_TINTS := [
	Color(0xffb27a), Color(0xff96c8), Color(0xb494ff),
	Color(0x7fdcff), Color(0xffd280), Color(0x8ce8d0),
]
const CLOUD_COUNT := 10

var selected_index: int = 0
var current_instance: Node3D = null
var current_anim: AnimationPlayer = null
var on_ground: bool = true
var run_time: float = 0.0
var move_dir: float = 0.0
var jump_velocity: float = 0.0
var switch_count: int = 0
var jump_count: int = 0

# Background state
var clouds_root: Node3D = null
var stars_root: Node2D = null
var meteors_root: Node2D = null
var clouds: Array[Node3D] = []
var cloud_base: Array[Dictionary] = []
var meteors: Array[Node2D] = []
var background_time: float = 0.0
var _background_ready: bool = false

func _ready() -> void:
	_setup_background()
	select_character(0)

func _setup_background() -> void:
	if _background_ready:
		return
	_background_ready = true
	clouds_root = get_node_or_null("Clouds") as Node3D
	stars_root = get_node_or_null("SkyBackdrop/Starfield") as Node2D
	meteors_root = get_node_or_null("SkyBackdrop/Meteors") as Node2D
	var packed_clouds: Array[PackedScene] = []
	for p in CLOUD_PATHS:
		packed_clouds.append(load(p) as PackedScene)
	clouds.clear()
	cloud_base.clear()
	for i in range(CLOUD_COUNT):
		var packed: PackedScene = packed_clouds[i % 3]
		if packed == null:
			push_error("Failed to load cloud " + CLOUD_PATHS[i % 3])
			continue
		var inst: Node3D = packed.instantiate() as Node3D
		if inst == null:
			continue
		inst.name = "Cloud_%d" % i
		var span := 20.0
		var bx := -10.0 + fposmod(float(i) * 3.37 + 1.2, span)
		var by := 1.25 + float((i * 71) % 230) / 230.0 * 2.6 + sin(i * 1.7) * 0.15
		var bz := -9.0 + float(i % 3) * 1.4
		var scl := 0.90 + float(i % 3) * 0.20 + float(i % 2) * 0.10
		inst.position = Vector3(bx, by, bz)
		inst.scale = Vector3(scl, scl, scl)
		_tint_cloud(inst, CLOUD_TINTS[i % CLOUD_TINTS.size()])
		if clouds_root != null:
			clouds_root.add_child(inst)
		clouds.append(inst)
		cloud_base.append({
			"x": bx, "y": by, "z": bz,
			"phase": float(i) * 0.73,
			"drift": 0.28 + float(i % 3) * 0.12,
			"bob": 0.18 + float(i % 2) * 0.08,
		})
	meteors.clear()
	if meteors_root != null:
		for i in range(meteors_root.get_child_count()):
			var m := meteors_root.get_child(i) as Node2D
			if m != null and m.has_method("configure"):
				m.configure(i)
				meteors.append(m)

func _tint_cloud(inst: Node3D, tint: Color) -> void:
	var stack: Array[Node] = [inst]
	while not stack.is_empty():
		var n: Node = stack.pop_back()
		for c in n.get_children():
			stack.append(c)
		if n is MeshInstance3D:
			var mi := n as MeshInstance3D
			mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			var base_mat: Material = mi.material_override
			if base_mat == null and mi.mesh != null:
				base_mat = mi.mesh.surface_get_material(0)
			if base_mat is StandardMaterial3D:
				var m := (base_mat as StandardMaterial3D).duplicate() as StandardMaterial3D
				var bc := m.albedo_color
				m.albedo_color = Color(bc.r * tint.r, bc.g * tint.g, bc.b * tint.b, bc.a)
				m.emission_enabled = true
				m.emission = Color(tint.r, tint.g, tint.b, 1.0)
				m.emission_energy_multiplier = 0.28
				mi.material_override = m

func _process(delta: float) -> void:
	step_background(delta)

func step_background(delta: float) -> void:
	background_time += delta
	for i in range(clouds.size()):
		var c: Node3D = clouds[i]
		var b: Dictionary = cloud_base[i]
		var phase := float(b["phase"])
		var bx := float(b["x"]) + sin(background_time * 0.18 + phase) * float(b["drift"])
		var by := float(b["y"]) + sin(background_time * 0.60 + float(i)) * float(b["bob"])
		c.position = Vector3(bx, by, float(b["z"]))
	for m in meteors:
		m.step(delta)
	if stars_root != null and stars_root.has_method("step"):
		stars_root.step(delta)

func get_background_status() -> Dictionary:
	var star_count := 0
	if stars_root != null and stars_root.has_method("get_star_count"):
		star_count = int(stars_root.call("get_star_count"))
	var active_meteors := 0
	for m in meteors:
		if m.has_method("get_fade") and float(m.call("get_fade")) > 0.001:
			active_meteors += 1
	var first_cloud := "none"
	if not clouds.is_empty():
		first_cloud = "x=%.3f,y=%.3f" % [clouds[0].position.x, clouds[0].position.y]
	return {
		"cloud_count": clouds.size(),
		"meteor_count": meteors.size(),
		"active_meteors": active_meteors,
		"starfield_present": stars_root != null and star_count > 0,
		"star_count": star_count,
		"clouds_root_present": clouds_root != null,
		"background_time": snappedf(background_time, 0.001),
		"first_cloud": first_cloud,
	}

func select_character(idx: int) -> void:
	_setup_background()
	if idx < 0 or idx >= CHAR_PATHS.size():
		return
	if current_instance != null:
		current_instance.queue_free()
		current_instance = null
	var packed: PackedScene = load(CHAR_PATHS[idx]) as PackedScene
	if packed == null:
		push_error("Failed to load " + CHAR_PATHS[idx])
		return
	var inst: Node = packed.instantiate()
	add_child(inst)
	current_instance = inst as Node3D
	current_anim = _find_anim(inst)
	selected_index = idx
	switch_count += 1
	on_ground = true
	jump_velocity = 0.0
	if current_anim != null:
		current_anim.play("Idle")
	# 统一朝向：正面 +Z
	current_instance.rotation.y = 0.0

func trigger_jump() -> void:
	if not on_ground:
		return
	on_ground = false
	jump_velocity = 3.2
	jump_count += 1
	if current_anim != null:
		current_anim.play("Jump")

func set_move(dir: float) -> void:
	move_dir = clampf(dir, -1.0, 1.0)

func step(delta: float) -> void:
	## 供验证脚本手动推进；正常运行由 _physics_process 调用
	run_time += delta
	if current_instance == null:
		return
	if move_dir != 0.0:
		current_instance.position.x += move_dir * 2.0 * delta
		current_instance.rotation.y = (PI if move_dir < 0.0 else 0.0)
	if not on_ground:
		current_instance.position.y += jump_velocity * delta
		jump_velocity -= 9.8 * delta
		if current_instance.position.y <= 0.0:
			current_instance.position.y = 0.0
			on_ground = true
			if current_anim != null:
				current_anim.play("Idle")
	if current_anim != null and current_anim.is_playing():
		current_anim.seek(current_anim.current_animation_position + delta, true)

func _physics_process(delta: float) -> void:
	if Input.is_key_pressed(KEY_1): select_character(0)
	if Input.is_key_pressed(KEY_2): select_character(1)
	if Input.is_key_pressed(KEY_3): select_character(2)
	if Input.is_key_pressed(KEY_4): select_character(3)
	if Input.is_key_pressed(KEY_SPACE) and on_ground: trigger_jump()
	var dir := 0.0
	if Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT): dir -= 1.0
	if Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT): dir += 1.0
	set_move(dir)
	step(delta)

func get_status() -> Dictionary:
	var anim_name := ""
	if current_anim != null:
		anim_name = current_anim.current_animation
	return {
		"selected": CHAR_NAMES[selected_index],
		"selected_index": selected_index,
		"instance_ok": current_instance != null,
		"animation": anim_name,
		"on_ground": on_ground,
		"switch_count": switch_count,
		"jump_count": jump_count,
		"position_y": snappedf(current_instance.position.y, 0.001) if current_instance != null else -1.0,
	}

func _find_anim(n: Node) -> AnimationPlayer:
	if n is AnimationPlayer:
		return n as AnimationPlayer
	for c in n.get_children():
		var r := _find_anim(c)
		if r != null:
			return r
	return null
