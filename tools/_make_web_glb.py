"""Normalize a Hunyuan GLB to 1.0 m height, ground pivot, centered X/Z,
shrink its embedded 4K textures to 1024px JPEG, and add node-level
Idle / Jump animations.  Source meshes are left untouched.
"""
import io, json, math, os, struct, sys
from PIL import Image

TARGET_H = 1.0
IMG_SIZE = 1024


def read_glb(path):
    d = open(path, 'rb').read()
    magic, ver, total = struct.unpack('<III', d[:12])
    assert magic == 0x46546C67 and ver == 2 and total == len(d)
    jl = struct.unpack('<I', d[12:16])[0]
    j = json.loads(d[20:20 + jl].decode('utf-8'))
    bo = 20 + jl
    bl, bt = struct.unpack('<II', d[bo:bo + 8])
    assert bt == 0x004E4942
    return j, d[bo + 8:bo + 8 + bl]


def write_glb(path, j, binary):
    js = json.dumps(j, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    js += b' ' * ((4 - len(js) % 4) % 4)
    binp = binary + b'\0' * ((4 - len(binary) % 4) % 4)
    out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(binp))
    out += struct.pack('<II', len(js), 0x4E4F534A) + js
    out += struct.pack('<II', len(binp), 0x004E4942) + binp
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, 'wb').write(out)


def quat(axis, angle):
    a = math.sin(angle / 2)
    x, y, z = axis
    n = math.sqrt(x*x + y*y + z*z)
    x, y, z = x/n, y/n, z/n
    return [x*a, y*a, z*a, math.cos(angle/2)]


def qmul(a, b):
    ax, ay, az, aw = a; bx, by, bz, bw = b
    return [aw*bx + ax*bw + ay*bz - az*by,
            aw*by - ax*bz + ay*bw + az*bx,
            aw*bz + ax*by - ay*bx + az*bw,
            aw*bw - ax*bx - ay*by - az*bz]


def mkanim(j, blobs, name, times, trans, rots, scales):
    def add(data, typ, count, comp=5126):
        raw = b''.join(struct.pack('<f', v) for v in data)
        while len(raw) % 4: raw += b'\0'
        bi = len(j['bufferViews'])
        j['bufferViews'].append({'buffer': 0, 'byteOffset': len(blobs), 'byteLength': len(raw)})
        blobs.append(raw)
        ai = len(j['accessors'])
        acc = {'bufferView': bi, 'componentType': comp, 'count': count, 'type': typ}
        ai_meta = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[typ]
        lo = [min(data[i::ai_meta]) for i in range(ai_meta)]
        hi = [max(data[i::ai_meta]) for i in range(ai_meta)]
        acc['min'], acc['max'] = lo, hi
        j['accessors'].append(acc)
        return ai
    at = add(times, 'SCALAR', len(times))
    atn = add([v for tr in trans for v in tr], 'VEC3', len(times))
    ar = add([v for q in rots for v in q], 'VEC4', len(times))
    asc = add([v for sc in scales for v in sc], 'VEC3', len(times))
    samplers = [{'input': at, 'output': o, 'interpolation': 'LINEAR'} for o in (atn, ar, asc)]
    paths = ('translation', 'rotation', 'scale')
    j['animations'].append({'name': name,
        'samplers': samplers,
        'channels': [{'sampler': s, 'target': {'node': 1, 'path': p}} for s, p in enumerate(paths)]})


def make(src, dst):
    j, bin_chunk = read_glb(src)
    pos = j['accessors'][0]
    mnx, mny, mnz = pos['min']; mxx, mxy, mxz = pos['max']
    # node_0 is rotation +90 deg about X: (x,y,z) -> (x,-z,y)
    height = mxz - mnz
    cx, cz = (mnx + mxx) / 2, (mny + mxy) / 2
    s = TARGET_H / height
    base_t = [-cx*s, mxz*s, -cz*s]
    root = {'name': 'CharacterRoot', 'children': [0],
            'translation': base_t,
            'scale': [s, s, s]}
    j['nodes'].append(root)
    j['scenes'][j.get('scene', 0)]['nodes'] = [1]
    j['animations'] = []

    # rebuild BIN: shrink image views, keep other views byte-for-byte
    image_bvs = {im['bufferView'] for im in j['images']}
    blobs = []
    for i, bv in enumerate(j['bufferViews']):
        raw = bin_chunk[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
        if i in image_bvs:
            im = Image.open(io.BytesIO(raw)).convert('RGB')
            im.thumbnail((IMG_SIZE, IMG_SIZE), Image.LANCZOS)
            out = io.BytesIO()
            q = 92 if 'normal' in j['images'][next(k for k,v in enumerate(j['images']) if v['bufferView']==i)].get('name','').lower() else 88
            im.save(out, 'JPEG', quality=q, optimize=True)
            raw = out.getvalue()
            for img in j['images']:
                if img['bufferView'] == i:
                    img['mimeType'] = 'image/jpeg'
        blobs.append(raw)

    # Animation tracks target CharacterRoot, so they MUST include its
    # normalized base translation and base scale; otherwise playing an
    # animation resets the root to origin / unit scale and breaks height.
    def with_base(deltas, factors):
        return ([[base_t[i] + d[i] for i in range(3)] for d in deltas],
                [[s * f[i] for i in range(3)] for f in factors])

    # Idle: 2.4 s breathing, tiny sway, soft squash-stretch
    t = [0, .6, 1.2, 1.8, 2.4]
    tr = [[0, 0.008*math.sin(2*math.pi*x/2.4), 0] for x in t]
    ro = [qmul(quat((0,1,0), 0.035*math.sin(2*math.pi*x/2.4)),
               quat((0,0,1), 0.012*math.sin(2*math.pi*x/1.6))) for x in t]
    sc = [[1-0.012*math.sin(2*math.pi*x/2.4),
           1+0.020*math.sin(2*math.pi*x/2.4),
           1-0.012*math.sin(2*math.pi*x/2.4)] for x in t]
    tr, sc = with_base(tr, sc)
    mkanim(j, blobs, 'Idle', t, tr, ro, sc)

    # Jump: crouch -> launch stretch -> float -> land squash -> recover
    tj = [0, .10, .30, .55, .72, .86]
    trj = [[0,0,0], [0,-0.035,0], [0,0.025,0], [0,0.018,0], [0,-0.030,0], [0,0,0]]
    roj = [quat((0,0,1), a) for a in (0, -0.05, 0.09, 0.02, -0.06, 0)]
    scj = [[1,1,1], [1.07,.88,1.07], [.94,1.09,.94], [.99,1.02,.99], [1.08,.89,1.08], [1,1,1]]
    trj, scj = with_base(trj, scj)
    mkanim(j, blobs, 'Jump', tj, trj, roj, scj)

    # repack bufferViews with new offsets
    out = bytearray()
    for bv, raw in zip(j['bufferViews'][:len(blobs)], blobs):
        while len(out) % 4: out.append(0)
        bv['byteOffset'] = len(out)
        bv['byteLength'] = len(raw)
        out.extend(raw)
    out = bytearray()
    for i, bv in enumerate(j['bufferViews']):
        raw = blobs[i]
        while len(out) % 4: out.append(0)
        bv['byteOffset'] = len(out)
        bv['byteLength'] = len(raw)
        out.extend(raw)
    j['buffers'][0]['byteLength'] = len(out)
    for bv in j['bufferViews']:
        bv.pop('target', None)
    write_glb(dst, j, bytes(out))
    return len(open(dst,'rb').read())


if __name__ == '__main__':
    src, dst = sys.argv[1], sys.argv[2]
    print('OUT', dst, make(src, dst))
