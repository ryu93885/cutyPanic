# Effekseer 1.80 の編集用ファイル（.efkefc）を、プログラムで組み立てる道具
#
# .efkefc の中身（Effekseer 1.80.8 のソースと、受け取ったファイルで確かめた）
#   "EFKE" + 版(int32 0) のあとに、かたまり（チャンク）が並ぶ：名前4文字 + 長さ(uint32) + 中身
#   INFO … 使う画像の一覧（エディタは読むときに使わない。保存するときに作り直す）
#   EDIT … エディタ用のデータ（設定の値の木。zlib で圧縮）
#   BIN_ … ゲームが読むデータ（エディタで保存すると作られる）。ここでは作らない
#
# 設定の名前は、エディタのプログラム（C#）のプロパティの名前と同じ。
# 知らない名前は、エディタが黙って読み飛ばすので、名前の誤りは check_names() で調べる。
import struct, zlib

# ---- 木（[名前, 値, 子]）の組み立て --------------------------------------------------

def num(x):
    if isinstance(x, bool):
        return 'True' if x else 'False'
    if isinstance(x, int):
        return str(x)
    if isinstance(x, float):
        s = ('%.6f' % x).rstrip('0').rstrip('.')
        return '0' if s in ('', '-0') else s
    return str(x)

def E(name, value=None, kids=None):
    return [name, None if value is None else num(value), list(kids or [])]

def rng_pair(v):
    return (v, v) if not isinstance(v, (tuple, list)) else (v[0], v[1])

def F(v):
    # 幅のある小数（FloatWithRandom）。読み込みは「まん中 → 最大・最小」の順なので、3つとも書く
    lo, hi = rng_pair(v)
    lo, hi = float(min(lo, hi)), float(max(lo, hi))
    return [E('Center', (lo + hi) / 2), E('Max', hi), E('Min', lo)]

def I(v):
    # 幅のある整数（IntWithRandom）
    lo, hi = rng_pair(v)
    lo, hi = int(min(lo, hi)), int(max(lo, hi))
    return [E('Center', (lo + hi) // 2), E('Max', hi), E('Min', lo)]

def V3R(x=0, y=0, z=0):
    return [E('X', kids=F(x)), E('Y', kids=F(y)), E('Z', kids=F(z))]

def V3(x, y, z):
    return [E('X', float(x)), E('Y', float(y)), E('Z', float(z))]

def V2(x, y):
    return [E('X', float(x)), E('Y', float(y))]

def COL(r, g, b, a=255):
    return [E('R', r), E('G', g), E('B', b), E('A', a)]

def COLR(r, g, b, a):
    return [E('R', kids=I(r)), E('G', kids=I(g)), E('B', kids=I(b)), E('A', kids=I(a))]

# ---- 部品（ノード） ------------------------------------------------------------------

BLEND_ADD = 2          # 加算（重ねると明るくなる）
BLEND_NORMAL = 1       # ふつうの重ね方（色を上に塗る。下を暗くできる）
BILLBOARD_ROTATED = 3  # カメラに向けたまま、画面の中で回せる
WRAP_CLAMP = 1         # 絵のふちをくり返さない

def node(name, tex, life, *, count=1, infinite=False, every=1.0, offset=0.0,
         loc=None, rot=None, scale=None, spawn=None, color=None,
         fade_in=None, fade_out=None, flip=0, uv=None, blend=BLEND_ADD, emissive=None, children=()):
    """1つの部品（粒の出し方）を作る。
    life     … 1粒が消えるまでのフレーム数（60で1秒）。(最小, 最大)
    count    … 出す粒の数（infinite=True で、止めるまで出し続ける）
    every    … 次の粒を出すまでのフレーム数。offset … 最初の粒を出すまでのフレーム数
    loc      … ('pva', 位置, 速さ, 加速度)。各 (x, y, z)、値は数か (最小, 最大)
    rot      … ('pva', 角度, 角速度, 角加速度)。度
    scale    … ('fixed', (x,y,z)) / ('pva', 大きさ, 速さ, 加速度) / ('single', 大きさ, 速さ, 加速度)
    spawn    … 出す場所：('line', 始め, 終わり, 分割数, ずれ) / ('circle', 半径, 分割数, 向きも回すか)
    color    … ('fixed', (r,g,b,a)) / ('random', r, g, b, a)。値は数か (最小, 最大)
    uv       … コマ送り：dict(size=(w,h), cols, rows, frame, start=(最小, 最大))
    blend    … 重ね方（BLEND_ADD 加算 / BLEND_NORMAL ふつう）
    emissive … エミッシブ倍率（色を何倍に明るくするか。書かなければ 1）
    """
    kids = []
    common = [
        E('MaxGeneration', kids=[E('Value', int(count)), E('Infinite', bool(infinite))]),
        E('Life', kids=I(life)),
        E('Generation', kids=[E('GenerationTime', kids=F(every)),
                              E('GenerationTimeOffset', kids=F(offset))]),
    ]
    kids.append(E('CommonValues', kids=common))

    if loc is not None:
        assert loc[0] == 'pva'
        kids.append(E('LocationValues', kids=[
            E('Type', 1),
            E('PVA', kids=[E('Location', kids=V3R(*loc[1])),
                           E('Velocity', kids=V3R(*loc[2])),
                           E('Acceleration', kids=V3R(*loc[3]))])]))

    if rot is not None:
        assert rot[0] == 'pva'
        kids.append(E('RotationValues', kids=[
            E('Type', 1),
            E('PVA', kids=[E('Rotation', kids=V3R(*rot[1])),
                           E('Velocity', kids=V3R(*rot[2])),
                           E('Acceleration', kids=V3R(*rot[3]))])]))

    if scale is not None:
        kind = scale[0]
        if kind == 'fixed':
            kids.append(E('ScalingValues', kids=[E('Type', 0), E('Fixed', kids=[E('Scale', kids=V3(*scale[1]))])]))
        elif kind == 'pva':
            kids.append(E('ScalingValues', kids=[
                E('Type', 1),
                E('PVA', kids=[E('Scale', kids=V3R(*scale[1])),
                               E('Velocity', kids=V3R(*scale[2])),
                               E('Acceleration', kids=V3R(*scale[3]))])]))
        elif kind == 'single':
            kids.append(E('ScalingValues', kids=[
                E('Type', 3),
                E('SinglePVA', kids=[E('Scale', kids=F(scale[1])),
                                     E('Velocity', kids=F(scale[2])),
                                     E('Acceleration', kids=F(scale[3]))])]))
        else:
            raise ValueError(kind)

    if spawn is not None:
        kind = spawn[0]
        if kind == 'line':
            _, start, end, div, noise = spawn
            kids.append(E('GenerationLocationValues', kids=[
                E('EffectsRotation', False),
                E('Type', 4),
                E('Line', kids=[E('Division', int(div)),
                                E('PositionStart', kids=V3R(*start)),
                                E('PositionEnd', kids=V3R(*end)),
                                E('PositionNoize', kids=F(noise)),
                                E('Type', 0)])]))
        elif kind == 'circle':
            _, radius, div, turn = spawn
            kids.append(E('GenerationLocationValues', kids=[
                E('EffectsRotation', bool(turn)),
                E('Type', 3),
                E('Circle', kids=[E('AxisDirection', 2),
                                  E('Division', int(div)),
                                  E('Radius', kids=F(radius)),
                                  E('AngleStart', kids=F(0.0)),
                                  E('AngleEnd', kids=F(360.0)),
                                  E('AngleNoize', kids=F((-180.0 / div, 180.0 / div))),
                                  E('Type', 0)])]))
        else:
            raise ValueError(kind)

    rc = []
    if emissive is not None:
        rc.append(E('EmissiveScaling', float(emissive)))
    rc += [E('ColorTexture', tex), E('Filter', 1), E('Wrap', WRAP_CLAMP), E('AlphaBlend', int(blend))]
    if fade_in is not None:
        rc += [E('FadeInType', 1), E('FadeIn', kids=[E('Frame', float(fade_in))])]
    if fade_out is not None:
        rc += [E('FadeOutType', 1), E('FadeOut', kids=[E('Frame', float(fade_out))])]
    if flip:
        rc.append(E('UVFlipHorizontalProbability', int(flip)))
    if uv is not None:
        w, h = uv['size']
        rc += [E('UV', 2), E('UVAnimation', kids=[E('AnimationParams', kids=[
            E('Start', kids=V2(0, 0)),
            E('Size', kids=V2(w, h)),
            E('FrameLength', kids=[E('Value', int(uv['frame'])), E('Infinite', False)]),
            E('FrameCountX', int(uv['cols'])),
            E('FrameCountY', int(uv['rows'])),
            E('LoopType', 1),
            E('StartSheet', kids=I(uv.get('start', (0, uv['cols'] * uv['rows'] - 1))))])])]
    kids.append(E('RendererCommonValues', kids=rc))

    dv = [E('Type', 2)]
    if color is not None:
        if color[0] == 'fixed':
            dv.append(E('ColorAll', kids=[E('Type', 0), E('Fixed', kids=COL(*color[1]))]))
        elif color[0] == 'random':
            dv.append(E('ColorAll', kids=[E('Type', 1), E('Random', kids=COLR(*color[1:]))]))
        else:
            raise ValueError(color[0])
    dv.append(E('Sprite', kids=[E('Billboard', BILLBOARD_ROTATED)]))
    kids.append(E('DrawingValues', kids=dv))

    kids.append(E('Name', name))
    kids.append(E('Children', kids=list(children)))
    return E('Node', kids=kids)

def project(nodes, end_frame, loop=True):
    # 受け取ったファイルと同じ形（ToolVersion 1.80.8・Version 3 なので、古い版からの変換は走らない）
    return E('EffekseerProject', kids=[
        E('Root', kids=[E('Name', 'Root'), E('Children', kids=nodes)]),
        E('Dynamic', kids=[E('Inputs', kids=[E('DynamicInput', kids=[E('Input', 0)]) for _ in range(4)]),
                           E('Equations')]),
        E('ProceduralModel', kids=[E('ProceduralModels')]),
        E('ToolVersion', '1.80.8'),
        E('Version', 3),
        E('StartFrame', 0),
        E('EndFrame', int(end_frame)),
        E('IsLoop', bool(loop)),
    ])

# ---- 書き出し ------------------------------------------------------------------------

def serialize_edit(roots):
    names, values = {}, {}
    def collect(n):
        name, text, kids = n
        names.setdefault(name, len(names))
        if text is not None:
            values.setdefault(text, len(values))
        for k in kids:
            collect(k)
    for r in roots:
        collect(r)
    out = bytearray()
    def table(t):
        out.extend(struct.pack('<H', len(t)))
        for s, i in t.items():
            b = s.encode('utf-8')
            out.extend(struct.pack('<H', len(b)) + b + struct.pack('<H', i))
    table(names); table(values)
    def node_(n):
        name, text, kids = n
        out.extend(struct.pack('<H', names[name]))
        if text is None:
            out.extend(struct.pack('<I', 0))
        else:
            out.extend(struct.pack('<IH', 1, values[text]))
        if kids:
            out.extend(struct.pack('<IH', 1, len(kids)))
            for k in kids:
                node_(k)
        else:
            out.extend(struct.pack('<I', 0))
    out.extend(struct.pack('<H', len(roots)))
    for r in roots:
        node_(r)
    return bytes(out)

def info_chunk(textures):
    # 1.80 の形：版(1810)、数、(種類 1=画像, 印 1=sRGB, 文字列)…
    out = bytearray(struct.pack('<ii', 1810, len(textures)))
    for p in textures:
        u = p.encode('utf-16le')
        out += struct.pack('<iii', 1, 1, len(u) // 2 + 1) + u + b'\0\0'
    return bytes(out)

def textures_used(tree):
    seen = []
    def walk(n):
        name, text, kids = n
        if name == 'ColorTexture' and text and text not in seen:
            seen.append(text)
        for k in kids:
            walk(k)
    walk(tree)
    return seen

def write_efkefc(path, tree):
    edit = zlib.compress(serialize_edit([tree]), 9)
    info = info_chunk(textures_used(tree))
    data = bytearray(b'EFKE' + struct.pack('<i', 0))
    for tag, body in ((b'INFO', info), (b'EDIT', edit)):
        data += tag + struct.pack('<I', len(body)) + body
    with open(path, 'wb') as f:
        f.write(data)
    return len(data)

# ---- 名前の照合 ----------------------------------------------------------------------

# どのクラスの中に、どの名前があってよいか（エディタのソースで確かめた名前）
ALLOWED = {
    'EffekseerProject': {'Root', 'Dynamic', 'ProceduralModel', 'ToolVersion', 'Version', 'StartFrame', 'EndFrame', 'IsLoop'},
    'Root': {'Name', 'Children'},
    'Dynamic': {'Inputs', 'Equations'},
    'Inputs': {'DynamicInput'},
    'DynamicInput': {'Input'},
    'ProceduralModel': {'ProceduralModels'},
    'Children': {'Node'},
    'Node': {'CommonValues', 'LocationValues', 'RotationValues', 'ScalingValues', 'GenerationLocationValues',
             'RendererCommonValues', 'DrawingValues', 'Name', 'Children'},
    'CommonValues': {'MaxGeneration', 'Life', 'Generation'},
    'MaxGeneration': {'Value', 'Infinite'},
    'Generation': {'GenerationTime', 'GenerationTimeOffset'},
    'LocationValues': {'Type', 'PVA'},
    'RotationValues': {'Type', 'PVA'},
    'ScalingValues': {'Type', 'Fixed', 'PVA', 'SinglePVA'},
    'GenerationLocationValues': {'EffectsRotation', 'Type', 'Line', 'Circle'},
    'Line': {'Division', 'PositionStart', 'PositionEnd', 'PositionNoize', 'Type'},
    'Circle': {'AxisDirection', 'Division', 'Radius', 'AngleStart', 'AngleEnd', 'AngleNoize', 'Type'},
    'RendererCommonValues': {'EmissiveScaling', 'ColorTexture', 'Filter', 'Wrap', 'AlphaBlend', 'FadeInType', 'FadeIn', 'FadeOutType',
                             'FadeOut', 'UVFlipHorizontalProbability', 'UV', 'UVAnimation'},
    'FadeIn': {'Frame'}, 'FadeOut': {'Frame'},
    'UVAnimation': {'AnimationParams'},
    'AnimationParams': {'Start', 'Size', 'FrameLength', 'FrameCountX', 'FrameCountY', 'LoopType', 'StartSheet'},
    'FrameLength': {'Value', 'Infinite'},
    'DrawingValues': {'Type', 'ColorAll', 'Sprite'},
    'ColorAll': {'Type', 'Fixed', 'Random'},
    'Fixed': {'Scale', 'R', 'G', 'B', 'A'},
    'PVA': {'Location', 'Rotation', 'Scale', 'Velocity', 'Acceleration'},
    'SinglePVA': {'Scale', 'Velocity', 'Acceleration'},
    'Sprite': {'Billboard'},
}
VEC = {'X', 'Y', 'Z'}
RANDOM = {'Center', 'Max', 'Min'}
COLORS = {'R', 'G', 'B', 'A'}

def check_names(tree, source_text):
    """木の名前が、決めた形どおりで、しかもエディタのソースに出てくる名前かを調べる"""
    problems = []
    def walk(n, parent, path):
        name, text, kids = n
        here = path + '/' + name
        if parent is not None:
            ok = ALLOWED.get(parent)
            if ok is not None:
                if name not in ok:
                    problems.append('想定外の名前 ' + here)
            elif name not in VEC | RANDOM | COLORS:
                problems.append('想定外の名前 ' + here)
        if name not in source_text:
            problems.append('ソースにない名前 ' + here)
        for k in kids:
            walk(k, name, here)
    walk(tree, None, '')
    return problems
