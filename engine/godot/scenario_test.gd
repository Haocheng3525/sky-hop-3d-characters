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

	# 背景对象断言：云 >= 10、流星 >= 3、星空存在；推进时间验证动画
	var bg0: Dictionary = sc.get_background_status()
	sc.step_background(0.5)
	var bg1: Dictionary = sc.get_background_status()
	results.append({"action": "background", "status": bg0, "after_step": bg1})

	# 角色断言
	var ok := true
	for r in results:
		if not r.has("status"):
			continue
		var st1: Dictionary = r["status"]
		if not st1.has("instance_ok"):
			continue
		if not bool(st1.get("instance_ok", false)):
			ok = false
	if bool(air.get("on_ground", true)):
		ok = false
	if not bool(land.get("on_ground", false)):
		ok = false
	if int(land.get("jump_count", 0)) < 1:
		ok = false
	for r in results:
		if not r.has("status"):
			continue
		var s2: Dictionary = r["status"]
		if s2.has("animation") and s2.get("animation", "") == "":
			ok = false
	# 背景断言
	if int(bg0.get("cloud_count", 0)) < 10:
		ok = false
	if int(bg0.get("meteor_count", 0)) < 3:
		ok = false
	if not bool(bg0.get("starfield_present", false)):
		ok = false
	if not bool(bg0.get("clouds_root_present", false)):
		ok = false
	if str(bg0.get("first_cloud", "")) == str(bg1.get("first_cloud", "")):
		ok = false
	if float(bg1.get("background_time", 0.0)) <= float(bg0.get("background_time", 0.0)):
		ok = false
	var out := {"ok": ok, "results": results}
	var f := FileAccess.open("res://scenario_report.json", FileAccess.WRITE)
	f.store_string(JSON.stringify(out, "  "))
	f.close()
	print("SCENARIO_PASS=", ok)
	print("BACKGROUND=", JSON.stringify(bg0), " -> ", JSON.stringify(bg1))
	quit(0 if ok else 1)
