# Effekseer .efkefc の EDIT（エディタ用データ）を木の形で表示する
# 形式（解読結果）: 要素名の表, 値の表, 木
#   表: 個数(u16), 各項目 = 長さ(u16) + UTF-8 文字列 + 番号(u16)
#   木: 一番上の節の数(u16) + 節...
#   節: 名前番号(u16), 値あり(u32) [+ 値番号(u16)], 子あり(u32) [+ 子の数(u16) + 子...]
import struct, sys, zlib

def chunks(b):
    p, out = 8, {}
    while p + 8 <= len(b):
        tag = b[p:p+4].decode('latin1'); size = struct.unpack_from('<i', b, p+4)[0]
        out[tag] = b[p+8:p+8+size]; p += 8 + size
    return out

class R:
    def __init__(s, x): s.x, s.p = x, 0
    def u16(s): v = struct.unpack_from('<H', s.x, s.p)[0]; s.p += 2; return v
    def u32(s): v = struct.unpack_from('<I', s.x, s.p)[0]; s.p += 4; return v
    def raw(s, n): v = s.x[s.p:s.p+n]; s.p += n; return v

def parse_edit(x):
    r = R(x)
    def table():
        t = {}
        for _ in range(r.u16()):
            s = r.raw(r.u16()).decode('utf-8'); t[r.u16()] = s
        return t
    names = table(); values = table()
    def node():
        name = names[r.u16()]
        text = values[r.u16()] if r.u32() else None
        kids = [node() for _ in range(r.u16())] if r.u32() else []
        return [name, text, kids]
    roots = [node() for _ in range(r.u16())]
    assert r.p == len(x), (r.p, len(x))
    return roots[0] if len(roots) == 1 else ['(roots)', None, roots]

def show(n, d=0):
    name, text, kids = n
    print('  ' * d + name + ('' if text is None else ' = ' + text))
    for k in kids: show(k, d + 1)

if __name__ == '__main__':
    c = chunks(open(sys.argv[1], 'rb').read())
    print('chunks:', {k: len(v) for k, v in c.items()})
    show(parse_edit(zlib.decompress(c['EDIT'])))
