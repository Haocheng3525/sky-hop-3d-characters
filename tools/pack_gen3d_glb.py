#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Normalize an image-to-3D GLB (Hunyuan) into the sky-hop character spec:
   - bake node transform, Y-up, faces +Z, exact height 1.000, feet y=0, x/z centered
   - single scene/node/mesh/primitive, POSITION/NORMAL/TEXCOORD_0, uint32 indices
   - textures downscaled (baseColor JPEG, normal PNG, ORM JPEG) to keep the file mobile-friendly
Usage: python pack_gen3d_glb.py IN.glb OUT.glb [--tex 1024] [--q 90]
"""
import io, json, os, struct, sys, math
from PIL import Image

def read_glb(path):
    b = open(path, 'rb').read()
    assert b[:4] == b'glTF', 'not a glb'
    jlen = struct.unpack_from('<I', b, 12)[0]
    j = json.loads(b[20:20 + jlen].decode('utf-8'))
    off = 20 + jlen
    blen = struct.unpack_from('<I', b, off)[0]
    bin_data = b[off + 8: off + 8 + blen]
    return j, bin_data

def node_matrix(n):
    if 'matrix' in n:
        m = n['matrix']  # column-major
        return [[m[0], m[4], m[8], m[12]], [m[1], m[5], m[9], m[13]], [m[2], m[6], m[10], m[14]], [0, 0, 0, 1]]
    t = n.get('translation', [0, 0, 0]); r = n.get('rotation', [0, 0, 0, 1]); s = n.get('scale', [1, 1, 1])
    x, y, z, w = r
    R = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
         [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
         [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]
    M = [[R[i][j] * s[j] for j in range(3)] + [t[i]] for i in range(3)] + [[0, 0, 0, 1]]
    return M

def mulvec(M, x, y, z):
    return (M[0][0] * x + M[0][1] * y + M[0][2] * z + M[0][3],
            M[1][0] * x + M[1][1] * y + M[1][2] * z + M[1][3],
            M[2][0] * x + M[2][1] * y + M[2][2] * z + M[2][3])

def mulnorm(M, x, y, z):
    nx = M[0][0] * x + M[0][1] * y + M[0][2] * z
    ny = M[1][0] * x + M[1][1] * y + M[1][2] * z
    nz = M[2][0] * x + M[2][1] * y + M[2][2] * z
    l = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
    return nx / l, ny / l, nz / l

COMP = {5120: ('b', 1), 5121: ('B', 1), 5122: ('h', 2), 5123: ('H', 2), 5125: ('I', 4), 5126: ('f', 4)}
NCOMP = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}

def read_accessor(j, buf, idx):
    a = j['accessors'][idx]; bv = j['bufferViews'][a['bufferView']]
    fmt, sz = COMP[a['componentType']]; nc = NCOMP[a['type']]
    stride = bv.get('byteStride') or sz * nc
    base = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    out = []
    for i in range(a['count']):
        vals = struct.unpack_from('<' + fmt * nc, buf, base + i * stride)
        out.append(vals[0] if nc == 1 else vals)
    return out

def main():
    src, dst = sys.argv[1], sys.argv[2]
    tex_max, q = 1024, 90
    for i, a in enumerate(sys.argv):
        if a == '--tex': tex_max = int(sys.argv[i + 1])
        if a == '--q': q = int(sys.argv[i + 1])
    j, buf = read_glb(src)
    prim = j['meshes'][0]['primitives'][0]
    pos = read_accessor(j, buf, prim['attributes']['POSITION'])
    nor = read_accessor(j, buf, prim['attributes']['NORMAL'])
    uv = read_accessor(j, buf, prim['attributes']['TEXCOORD_0'])
    idx = read_accessor(j, buf, prim['indices'])
    M = node_matrix(j['nodes'][0])
    P = [list(mulvec(M, *p)) for p in pos]
    Nn = [list(mulnorm(M, *p)) for p in nor]
    minx = min(p[0] for p in P); maxx = max(p[0] for p in P)
    miny = min(p[1] for p in P); maxy = max(p[1] for p in P)
    minz = min(p[2] for p in P); maxz = max(p[2] for p in P)
    sc = 1.0 / (maxy - miny)
    cx = (minx + maxx) * 0.5; cz = (minz + maxz) * 0.5
    for p in P:
        p[0] = (p[0] - cx) * sc; p[1] = (p[1] - miny) * sc; p[2] = (p[2] - cz) * sc
    # texture: decode & downscale
    def img_bytes(bv_idx, name, mode):
        bv = j['bufferViews'][bv_idx]; raw = buf[bv.get('byteOffset', 0): bv.get('byteOffset', 0) + bv['byteLength']]
        im = Image.open(io.BytesIO(raw))
        if im.mode not in ('RGB', 'RGBA'): im = im.convert('RGB')
        if mode == 'RGBA': im = im.convert('RGBA')
        else:
            if im.mode == 'RGBA':
                bg = Image.new('RGB', im.size, (255, 255, 255)); bg.paste(im, mask=im.split()[3]); im = bg
            else: im = im.convert('RGB')
        if max(im.size) > tex_max: im.thumbnail((tex_max, tex_max), Image.LANCZOS)
        out = io.BytesIO()
        if mode == 'RGBA': im.save(out, 'PNG', optimize=True)
        else: im.save(out, 'JPEG', quality=q, optimize=True)
        return out.getvalue()

    # material texture slots from source material
    mat_src = j['materials'][prim['material']] if 'material' in prim else {}
    def tex_img_idx(tinfo):
        t = j['textures'][tinfo['index']]
        return t['source'], t.get('texCoord', 0), tinfo.get('scale', 1)
    pbr = mat_src.get('pbrMetallicRoughness', {})
    bc = tex_img_idx(pbr['baseColorTexture']) if 'baseColorTexture' in pbr else None
    mr = tex_img_idx(pbr['metallicRoughnessTexture']) if 'metallicRoughnessTexture' in pbr else None
    nm = tex_img_idx(mat_src['normalTexture']) if 'normalTexture' in mat_src else None
    images_out = []; img_map = {}
    def add_img(info, mode):
        if not info: return None
        ii = info[0]
        if ii in img_map: return img_map[ii]
        data = img_bytes(j['bufferViews'][j['images'][ii]['bufferView']][ 'bufferView'] if False else j['images'][ii]['bufferView'], 'img', mode)
        img_map[ii] = len(images_out); images_out.append((data, mode))
        return img_map[ii]
    bc_i = add_img(bc, 'RGBA' if j['images'][bc[0]].get('mimeType') == 'image/png' else 'RGB') if bc else None
    # baseColor: keep JPEG RGB (character has no alpha) for size
    if bc is not None:
        # re-encode base color as JPEG
        bv = j['bufferViews'][j['images'][bc[0]]['bufferView']]; raw = buf[bv.get('byteOffset', 0): bv.get('byteOffset', 0) + bv['byteLength']]
        im = Image.open(io.BytesIO(raw)).convert('RGB')
        if max(im.size) > tex_max: im.thumbnail((tex_max, tex_max), Image.LANCZOS)
        o = io.BytesIO(); im.save(o, 'JPEG', quality=q, optimize=True)
        images_out[bc_i] = (o.getvalue(), 'jpg')
    nm_i = add_img(nm, 'PNG') if nm else None
    mr_i = add_img(mr, 'JPEG') if mr else None

    # build binary
    chunks = []
    def pad4(b):
        while len(b) % 4: b += b'\x00'
        return b
    bviews = []; binparts = []; cur = 0
    def add_bv(b, target=None):
        nonlocal cur
        bviews.append({'buffer': 0, 'byteOffset': cur, 'byteLength': len(b), **({'target': target} if target else {})})
        binparts.append(pad4(b)); cur += len(pad4(b))
    # positions / normals / uvs / indices
    p_bytes = b''.join(struct.pack('<3f', *p) for p in P); add_bv(p_bytes, 34962)
    n_bytes = b''.join(struct.pack('<3f', *p) for p in Nn); add_bv(n_bytes, 34962)
    u_bytes = b''.join(struct.pack('<2f', *p) for p in uv); add_bv(u_bytes, 34962)
    i_bytes = b''.join(struct.pack('<I', i) for i in idx); add_bv(i_bytes, 34963)
    img_bv = []
    for data, kind in images_out:
        bviews.append({'buffer': 0, 'byteOffset': cur, 'byteLength': len(data)})
        binparts.append(pad4(data)); cur += len(pad4(data)); img_bv.append(len(bviews) - 1)

    out = {
        'asset': {'version': '2.0', 'generator': 'sky-hop pack_gen3d_glb'},
        'scene': 0, 'scenes': [{'nodes': [0]}],
        'nodes': [{'mesh': 0, 'name': 'CharRoot'}],
        'meshes': [{'name': 'CharMesh', 'primitives': [{'attributes': {'POSITION': 0, 'NORMAL': 1, 'TEXCOORD_0': 2}, 'indices': 3, 'material': 0}]}],
        'materials': [{
            'name': 'CharMat', 'doubleSided': False,
            'pbrMetallicRoughness': {
                **({'baseColorTexture': {'index': 0}} if bc is not None else {}),
                **({'metallicRoughnessTexture': {'index': 1}} if mr is not None else {}),
                'metallicFactor': 1.0, 'roughnessFactor': 1.0,
            },
            **({'normalTexture': {'index': 2}} if nm is not None else {}),
        }],
        'textures': [{'sampler': 0, 'source': i} for i in range(len(images_out))],
        'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}],
        'images': [{'bufferView': img_bv[i], 'mimeType': 'image/jpeg' if images_out[i][1] == 'jpg' else 'image/png'} for i in range(len(images_out))],
        'accessors': [
            {'bufferView': 0, 'componentType': 5126, 'count': len(P), 'type': 'VEC3', 'min': [min(p[0] for p in P), min(p[1] for p in P), min(p[2] for p in P)], 'max': [max(p[0] for p in P), max(p[1] for p in P), max(p[2] for p in P)]},
            {'bufferView': 1, 'componentType': 5126, 'count': len(Nn), 'type': 'VEC3'},
            {'bufferView': 2, 'componentType': 5126, 'count': len(uv), 'type': 'VEC2'},
            {'bufferView': 3, 'componentType': 5125, 'count': len(idx), 'type': 'SCALAR'},
        ],
        'bufferViews': bviews,
        'buffers': [{'byteLength': cur}],
    }
    # texture index mapping: we built textures in order [bc?, nm?, mr?] — ensure indices match material refs
    # Recompute order deterministically: 0=baseColor, 1=metallicRoughness, 2=normal
    order = []
    if bc is not None: order.append((bc_i, 0, 'baseColor'))
    if mr is not None: order.append((mr_i, 1, 'mr'))
    if nm is not None: order.append((nm_i, 2, 'normal'))
    # references above assumed 0=bc,1=mr,2=normal -> rebuild textures/images arrays in that order
    tex_defs = []
    images_final = []; img_bv_final = []; tex_map = {}
    for img_idx, slot, _ in order:
        tex_map[slot] = len(tex_defs)
        tex_defs.append({'sampler': 0, 'source': len(images_final)})
        images_final.append({'bufferView': img_bv[img_idx], 'mimeType': 'image/jpeg' if images_out[img_idx][1] == 'jpg' else 'image/png'})
    out['textures'] = tex_defs; out['images'] = images_final
    pm = out['materials'][0]['pbrMetallicRoughness']
    if bc is not None: pm['baseColorTexture'] = {'index': tex_map[0]}
    if mr is not None: pm['metallicRoughnessTexture'] = {'index': tex_map[1]}
    if nm is not None: out['materials'][0]['normalTexture'] = {'index': tex_map[2]}

    jb = json.dumps(out, separators=(',', ':')).encode('utf-8')
    jb += b' ' * ((4 - len(jb) % 4) % 4)
    bb = b''.join(binparts)
    total = 12 + 8 + len(jb) + 8 + len(bb)
    with open(dst, 'wb') as f:
        f.write(b'glTF' + struct.pack('<II', 2, total))
        f.write(struct.pack('<I', len(jb)) + b'JSON' + jb)
        f.write(struct.pack('<I', len(bb)) + b'BIN\x00' + bb)
    # report
    arm_y = [p[1] for p in P if abs(p[0]) > 0.2]
    print(json.dumps({'out': dst, 'bytes': os.path.getsize(dst), 'verts': len(P), 'tris': len(idx) // 3,
                      'bbox': [[round(min(p[k] for p in P), 4) for k in range(3)], [round(max(p[k] for p in P), 4) for k in range(3)]],
                      'tex': [len(d[0]) for d in images_out], 'armY': [round(min(arm_y), 4), round(max(arm_y), 4)] if arm_y else None}, ensure_ascii=False))

if __name__ == '__main__':
    main()
