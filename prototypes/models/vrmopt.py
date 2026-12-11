# VRM 0.x 瘦身：縮貼圖、去法線貼圖、只留遊戲用到的表情 morph（去掉 morph 法線）
import json, struct, sys, io
from PIL import Image

KEEP_PRESETS = {'neutral', 'a', 'i', 'u', 'e', 'o', 'blink', 'blink_l', 'blink_r', 'joy', 'fun', 'sorrow', 'angry'}

def load(p):
    b = open(p, 'rb').read()
    l0 = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + l0])
    o = 20 + l0
    l1 = struct.unpack('<I', b[o:o + 4])[0]
    return j, b[o + 8:o + 8 + l1]

def view_bytes(j, binb, i):
    v = j['bufferViews'][i]
    s = v.get('byteOffset', 0)
    return binb[s:s + v['byteLength']]

def enc_image(data, name, maxdim):
    im = Image.open(io.BytesIO(data))
    im.load()
    if name.endswith('_nml'):
        out = io.BytesIO(); Image.new('RGB', (4, 4), (128, 128, 255)).save(out, 'PNG'); return out.getvalue(), 'image/png'
    w, h = im.size
    k = min(1, maxdim / max(w, h))
    if k < 1: im = im.resize((max(4, round(w * k)), max(4, round(h * k))), Image.LANCZOS)
    has_alpha = im.mode in ('RGBA', 'LA') and im.getchannel('A').getextrema()[0] < 250
    out = io.BytesIO()
    if not has_alpha and max(im.size) >= 256:
        im.convert('RGB').save(out, 'JPEG', quality=90, optimize=True); return out.getvalue(), 'image/jpeg'
    im.save(out, 'PNG', optimize=True); return out.getvalue(), 'image/png'

def main(src, dst, maxdim):
    j, binb = load(src)
    vrm = j['extensions']['VRM']
    # 1) 表情：只留需要的 group 與 morph
    groups = [g for g in vrm['blendShapeMaster']['blendShapeGroups'] if g.get('presetName') in KEEP_PRESETS]
    vrm['blendShapeMaster']['blendShapeGroups'] = groups
    keep = {}
    for g in groups:
        for bd in g['binds']: keep.setdefault(bd['mesh'], set()).add(bd['index'])
    remap = {}
    for mi, m in enumerate(j['meshes']):
        ks = sorted(keep.get(mi, set()))
        if not m['primitives'][0].get('targets'): continue
        remap[mi] = {old: new for new, old in enumerate(ks)}
        for pr in m['primitives']:
            pr['targets'] = [{'POSITION': pr['targets'][k]['POSITION']} for k in ks]
            if not pr['targets']: del pr['targets']
            ex = pr.get('extras', {})
            if 'targetNames' in ex: ex['targetNames'] = [ex['targetNames'][k] for k in ks]
        if 'weights' in m: m['weights'] = [m['weights'][k] for k in ks]
        ex = m.get('extras', {})
        if 'targetNames' in ex: ex['targetNames'] = [ex['targetNames'][k] for k in ks]
    for g in groups:
        for bd in g['binds']: bd['index'] = remap[bd['mesh']][bd['index']]
    # 2) 不用法線貼圖
    for mp in vrm['materialProperties']:
        mp.get('textureProperties', {}).pop('_BumpMap', None)
        if 'keywordMap' in mp: mp['keywordMap'].pop('_NORMALMAP', None)
    for m in j['materials']: m.pop('normalTexture', None)
    # 3) 收集還在用的 accessor
    used = set()
    for m in j['meshes']:
        for pr in m['primitives']:
            used.update(pr['attributes'].values())
            if 'indices' in pr: used.add(pr['indices'])
            for t in pr.get('targets', []): used.update(t.values())
    for s in j.get('skins', []):
        if 'inverseBindMatrices' in s: used.add(s['inverseBindMatrices'])
    for a in j.get('animations', []):
        for sm in a['samplers']: used.update([sm['input'], sm['output']])
    acc_map = {old: new for new, old in enumerate(sorted(used))}
    accessors = [j['accessors'][i] for i in sorted(used)]
    for m in j['meshes']:
        for pr in m['primitives']:
            pr['attributes'] = {k: acc_map[v] for k, v in pr['attributes'].items()}
            if 'indices' in pr: pr['indices'] = acc_map[pr['indices']]
            for t in pr.get('targets', []):
                for k in t: t[k] = acc_map[t[k]]
    for s in j.get('skins', []):
        if 'inverseBindMatrices' in s: s['inverseBindMatrices'] = acc_map[s['inverseBindMatrices']]
    for a in j.get('animations', []):
        for sm in a['samplers']: sm['input'] = acc_map[sm['input']]; sm['output'] = acc_map[sm['output']]
    # 4) 重建 buffer
    out = bytearray(); views = []; vmap = {}
    def put(data, extra):
        while len(out) % 8: out.append(0)
        v = {'buffer': 0, 'byteOffset': len(out), 'byteLength': len(data)}; v.update(extra)
        out.extend(data); views.append(v); return len(views) - 1
    for a in accessors:
        if 'bufferView' not in a: continue
        ov = a['bufferView']
        if ov not in vmap:
            src_v = j['bufferViews'][ov]
            vmap[ov] = put(view_bytes(j, binb, ov), {k: src_v[k] for k in ('byteStride', 'target') if k in src_v})
        a['bufferView'] = vmap[ov]
    before = after = 0
    for im in j['images']:
        data = view_bytes(j, binb, im['bufferView']); before += len(data)
        nd, mime = enc_image(data, im.get('name', ''), maxdim); after += len(nd)
        im['bufferView'] = put(nd, {}); im['mimeType'] = mime
    j['accessors'] = accessors; j['bufferViews'] = views
    while len(out) % 4: out.append(0)
    j['buffers'] = [{'byteLength': len(out)}]
    js = json.dumps(j, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    while len(js) % 4: js += b' '
    total = 12 + 8 + len(js) + 8 + len(out)
    with open(dst, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, total))
        f.write(struct.pack('<I4s', len(js), b'JSON')); f.write(js)
        f.write(struct.pack('<I4s', len(out), b'BIN\0')); f.write(out)
    print(f'{src} -> {dst}: {total/1e6:.2f} MB (images {before/1e6:.1f} -> {after/1e6:.1f} MB)')

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 1024)
