import importlib.util, sys, base64, json, os
spec = importlib.util.spec_from_file_location(
    "bmg", r"D:/1/WorkBuddy221/versions/5.13.2/resources/app.asar.unpacked/resources/plugins/workbuddy-builtin/skills/buddy-multimodal-generation/scripts/buddy-multimodal-generation.py")
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
img_path, token = sys.argv[1], sys.argv[2]
prompt = sys.argv[3] if len(sys.argv) > 3 else ""
img = base64.b64encode(open(img_path, "rb").read()).decode()
body = m._build_3d_body(prompt=prompt, model="3.1", image_base64=img, enable_pbr=True, face_count=300000)
cfg = m._PROVIDER_MAP["3d"]
resp = m._call_api(m._DEFAULT_ENDPOINT, cfg["provider"], cfg["service"], cfg["version"], cfg["submit_action"], body, token)
job = resp.get("JobId")
if not job:
    print(json.dumps(resp, ensure_ascii=False)); sys.exit(1)
print("[JOB]", job, file=sys.stderr)
res = m._poll_job(m._DEFAULT_ENDPOINT, cfg["provider"], cfg["service"], cfg["version"], cfg["query_action"], job, token, 5, 600)
print(json.dumps(m._format_output(res, job_id=job), ensure_ascii=False))
