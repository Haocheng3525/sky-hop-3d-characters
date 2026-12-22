extends Node3D
## CharacterShowcase — 四角色切换 + Idle/Jump 状态机 (Godot 4.8)
## 可用键盘 1-4 切换、空格跳跃、A/D 左右移动；也可脚本调用 select_character/jump/move。

const CHAR_PATHS := [
	"res://characters/minion.glb",
	"res://characters/bean.glb",
	"res://characters/runner.glb",
	"res://characters/monster.glb",
]
const CHAR_NAMES := ["minion", "bean", "runner", "monster"]

var selected_index: int = 0
var current_instance: Node3D = null
var current_anim: AnimationPlayer = null
var on_ground: bool = true
var run_time: float = 0.0
var move_dir: float = 0.0
var jump_velocity: float = 0.0
var switch_count: int = 0
var jump_count: int = 0

func _ready() -> void:
	select_character(0)

func select_character(idx: int) -> void:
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
