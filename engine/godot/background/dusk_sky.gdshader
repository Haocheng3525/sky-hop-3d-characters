shader_type canvas_item;
render_mode unshaded;

// Dusk-purple 5-stop gradient + soft moon glow, ported from sky-hop-3d/index.html
// PAL.sky = ['#0B1026','#1A1F4A','#2E2660','#4A3372','#62457F'], glow '#B9A6E8'
void fragment() {
	float y = UV.y; // Godot CanvasItem UV: (0,0) top-left -> (1,1) bottom-right
	vec3 c0 = vec3(0.0431, 0.0627, 0.1490);
	vec3 c1 = vec3(0.1020, 0.1216, 0.2902);
	vec3 c2 = vec3(0.1804, 0.1490, 0.3765);
	vec3 c3 = vec3(0.2902, 0.2000, 0.4471);
	vec3 c4 = vec3(0.3843, 0.2706, 0.4980);
	vec3 col = mix(c0, c1, smoothstep(0.0, 0.30, y));
	col = mix(col, c2, smoothstep(0.24, 0.56, y));
	col = mix(col, c3, smoothstep(0.50, 0.78, y));
	col = mix(col, c4, smoothstep(0.74, 1.0, y));
	// Soft moon halo in the upper right
	vec2 md = UV - vec2(0.78, 0.24);
	md.x *= 1.5;
	vec3 glow = vec3(0.725, 0.651, 0.910);
	col += glow * (exp(-dot(md, md) * 5.0) * 0.09 + exp(-dot(md, md) * 32.0) * 0.14);
	COLOR = vec4(col, 1.0);
}
