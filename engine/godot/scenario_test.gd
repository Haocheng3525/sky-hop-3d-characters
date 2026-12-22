extends SceneTree

func _initialize() -> void:
	var packed: PackedScene = load("res://showcase.tscn") as PackedScene
	if packed == null:
		print("SCENE LOAD FAILED")
		quit(1)
		return
	var sc: Node = packed.instantiate()
	get_root().add_child(sc)
	var results := []
	# 依次切换四个角色
	for i in range(4):
		sc.select_character(i)
		sc.step(0.016)
		var st: Dictionary = sc.get_status()
		results.append({"action": "select", "expect": i, "status": st})
	# 跳跃 -> 腾空 -> 落地
	sc.trigger_jump()
	sc.step(0.1)
	var air: Dictionary = sc.get_status()
	results.append({"action": "jump", "status": air})
	for _i in range(60):
		sc.step(0.016)
	var land: Dictionary = sc.get_status()
	results.append({"action": "land", "status": land})
	# 移动
	sc.set_move(1.0)
	sc.step(0.2)
	sc.set_move(0.0)
	results.append({"action": "move", "status": sc.get_status()})
	# 断言
	var ok := true
	for r in results:
		var st1: Dictionary = r["status"]
		if not bool(st1.get("instance_ok", false)):
			ok = false
	if bool(air.get("on_ground", true)):
		ok = false
	if not bool(land.get("on_ground", false)):
		ok = false
	if int(land.get("jump_count", 0)) < 1:
		ok = false
	for r in results:
		var s2: Dictionary = r["status"]
		if s2.get("animation", "") == "":
			ok = false
	var out := {"ok": ok, "results": results}
	var f := FileAccess.open("res://scenario_report.json", FileAccess.WRITE)
	f.store_string(JSON.stringify(out, "  "))
	f.close()
	print("SCENARIO_PASS=", ok)
	quit(0 if ok else 1)
