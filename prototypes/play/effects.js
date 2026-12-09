// エフェクト（Effekseer の .efkefc）を、試し遊びのページで出せる形にする（第10版。D-132）
//   .efkefc の中の、エディタ用のデータ（EDIT。zlib で縮めた、名前と値の木）を読み、ノードごとの設定を取り出す。
//   ページは、この設定で、簡易の再生（art/effects/thunder/tools/preview.py）と同じ近似で、粒を出して描く。
//   本物の Effekseer の描き方の全部ではない。位置・速度・加速度、向き、大きさ、色、フェード、コマ送り、左右反転、
//   生成方法（点・線・円）、ブレンド（通常・加算）、エミッシブ倍率だけ。読むのは Root の直下の、スプライトのノードだけ。
//   ゲームが読む部分のデータ（BIN_）は使わない（こちらで書いたファイルには、まだ入っていないため）
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// .efkefc：「EFKE」＋ 4バイト、そのあとに「名前（4文字）＋ 大きさ（4バイト）＋ 中身」が並ぶ
function chunks(buf) {
  const out = {};
  let p = 8;
  while (p + 8 <= buf.length) {
    const tag = buf.toString('latin1', p, p + 4), size = buf.readInt32LE(p + 4);
    out[tag] = buf.subarray(p + 8, p + 8 + size);
    p += 8 + size;
  }
  return out;
}

// EDIT の木：名前の表、値の表、木（art/effects/thunder/tools/efkefc_tree.py と同じ読み方）。節は [名前, 値, 子の並び]
function parseEdit(x) {
  let p = 0;
  const u16 = () => { const v = x.readUInt16LE(p); p += 2; return v; };
  const u32 = () => { const v = x.readUInt32LE(p); p += 4; return v; };
  const table = () => {
    const t = {};
    for (let n = u16(); n > 0; n--) { const len = u16(); const s = x.toString('utf8', p, p + len); p += len; t[u16()] = s; }
    return t;
  };
  const names = table(), values = table();
  const node = () => {
    const name = names[u16()];
    const text = u32() ? values[u16()] : null;
    const kids = [];
    if (u32()) for (let n = u16(); n > 0; n--) kids.push(node());
    return [name, text, kids];
  };
  const roots = [];
  for (let n = u16(); n > 0; n--) roots.push(node());
  if (p !== x.length) throw new Error('エディタ用のデータ（EDIT）の長さが合わない');
  return roots.length === 1 ? roots[0] : ['(roots)', null, roots];
}

const child = (n, name) => (n ? n[2].find((k) => k[0] === name) || null : null);
const at = (n, p) => p.split('/').reduce((m, k) => child(m, k), n);
const text = (n, p, d) => { const k = at(n, p); return k && k[1] !== null ? k[1] : d; };
const num = (n, p, d) => { const v = parseFloat(text(n, p, d)); return Number.isFinite(v) ? v : d; };
// 幅のある値（Effekseer の「最大・最小」）。[最小, 最大]
const range = (n, p, d) => {
  const k = at(n, p);
  if (!k) return [d, d];
  const a = num(k, 'Min', d), b = num(k, 'Max', d);
  return [Math.min(a, b), Math.max(a, b)];
};
const v2 = (n, p, d) => [range(n, p + '/X', d), range(n, p + '/Y', d)];
const fixed = (v) => [v, v];

// PNG の大きさ（コマの場所を、絵の大きさに対する割合にするため。ページの絵は小さい版なので）
function pngSize(file) {
  const b = fs.readFileSync(file);
  if (b.toString('latin1', 1, 4) !== 'PNG') throw new Error('PNG ではない：' + file);
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

// 1つのノードの設定。出せないノードは null（理由は warn に書く）
function nodeSpec(nd, dir, artDir, warn) {
  const name = text(nd, 'Name', 'Node');
  if (text(nd, 'IsRendered', 'True') === 'False') return null;
  const kids = at(nd, 'Children');
  if (kids && kids[2].length) warn(name + '：子のノードは、このページではまだ出さない');
  const dv = child(nd, 'DrawingValues');
  const dtype = text(dv, 'Type', '2');
  if (dtype !== '2') { warn(name + '：描画の種類がスプライトでないので、このページでは出さない'); return null; }
  const cv = child(nd, 'CommonValues');
  const rc = child(nd, 'RendererCommonValues');
  const texRel = (text(rc, 'ColorTexture', '') || '').replace(/\\/g, '/');
  if (!texRel) { warn(name + '：色/歪み画像がないので、このページでは出さない'); return null; }
  const tex = path.posix.normalize(path.posix.join(dir, texRel));   // art/ からの場所
  const [tw, th] = pngSize(path.join(artDir, tex));
  const s = { name, tex };
  // 共通
  s.count = Math.max(0, Math.round(num(cv, 'MaxGeneration/Value', 1)));
  s.inf = text(cv, 'MaxGeneration/Infinite', 'False') === 'True';
  s.life = range(cv, 'Life', 100);
  s.every = range(cv, 'Generation/GenerationTime', 1);
  s.offset = range(cv, 'Generation/GenerationTimeOffset', 0);
  // 描画共通
  const fit = text(rc, 'FadeInType', '0'), fot = text(rc, 'FadeOutType', '0');
  s.fin = fit === '1' ? num(rc, 'FadeIn/Frame', 1) : 0;
  s.fout = fot === '1' || fot === '2' ? num(rc, 'FadeOut/Frame', 1) : 0;
  s.foutAfter = fot === '2';   // 削除後にフェードアウト：生存時間のあとに、フレーム数だけ薄くなって消える
  s.flip = num(rc, 'UVFlipHorizontalProbability', 0) / 100;
  s.blend = Math.round(num(rc, 'AlphaBlend', 1));   // 1 通常、2 加算（ほかは通常として描く）
  if (s.blend !== 1 && s.blend !== 2) warn(name + '：ブレンド（' + s.blend + '）は、このページでは通常として描く');
  s.emis = num(rc, 'EmissiveScaling', 1);
  s.uv = null;
  const uvType = text(rc, 'UV', '0');
  if (uvType === '2') {
    const ap = at(rc, 'UVAnimation/AnimationParams');
    const w = num(ap, 'Size/X', tw), h = num(ap, 'Size/Y', th);
    s.uv = {
      u: num(ap, 'Start/X', 0) / tw, v: num(ap, 'Start/Y', 0) / th, du: w / tw, dv: h / th,
      cols: Math.max(1, Math.round(num(ap, 'FrameCountX', 1))), rows: Math.max(1, Math.round(num(ap, 'FrameCountY', 1))),
      frame: text(ap, 'FrameLength/Infinite', 'False') === 'True' ? 0 : Math.max(1, num(ap, 'FrameLength/Value', 1)),
      loop: Math.round(num(ap, 'LoopType', 0)), start: range(ap, 'StartSheet', 0),
    };
  } else if (uvType !== '0') warn(name + '：UV（' + uvType + '）は、このページでは絵の全体を使う');
  // 描画（全体色）
  const ca = child(dv, 'ColorAll'), ct = text(ca, 'Type', '0');
  if (ct === '1') s.col = { r: range(ca, 'Random/R', 255), g: range(ca, 'Random/G', 255), b: range(ca, 'Random/B', 255), a: range(ca, 'Random/A', 255) };
  else {
    if (ct !== '0') warn(name + '：全体色（' + ct + '）は、このページでは白にする');
    const f = (c) => fixed(ct === '0' ? num(ca, 'Fixed/' + c, 255) : 255);
    s.col = { r: f('R'), g: f('G'), b: f('B'), a: f('A') };
  }
  // 生成方法（0 点、3 円、4 線）
  const gv = child(nd, 'GenerationLocationValues'), gt = text(gv, 'Type', '0');
  s.turn = text(gv, 'EffectsRotation', 'False') === 'True';
  s.gen = null;
  if (gt === '4') s.gen = { type: 'line', s: v2(gv, 'Line/PositionStart', 0), e: v2(gv, 'Line/PositionEnd', 0), div: Math.max(1, Math.round(num(gv, 'Line/Division', 8))), noise: range(gv, 'Line/PositionNoize', 0) };
  else if (gt === '3') s.gen = { type: 'circle', r: range(gv, 'Circle/Radius', 0), div: Math.max(1, Math.round(num(gv, 'Circle/Division', 8))), a0: range(gv, 'Circle/AngleStart', 0), a1: range(gv, 'Circle/AngleEnd', 360), noise: range(gv, 'Circle/AngleNoize', 0) };
  else if (gt !== '0') warn(name + '：生成方法（' + gt + '）は、このページでは点にする');
  // 位置（0 固定、1 位置・速度・加速度）。画面の中の X と Y だけ
  const lv = child(nd, 'LocationValues'), lt = text(lv, 'Type', '0');
  const zero = [fixed(0), fixed(0)];
  s.loc = null;
  if (lt === '1') s.loc = { p: v2(lv, 'PVA/Location', 0), v: v2(lv, 'PVA/Velocity', 0), a: v2(lv, 'PVA/Acceleration', 0) };
  else if (lt === '0') { const x = num(lv, 'Fixed/Location/X', 0), y = num(lv, 'Fixed/Location/Y', 0); if (x || y) s.loc = { p: [fixed(x), fixed(y)], v: zero, a: zero }; }
  else warn(name + '：位置の種類（' + lt + '）は、このページでは動かさない');
  // 回転（Z だけ。度）
  const rv = child(nd, 'RotationValues'), rt = text(rv, 'Type', '0');
  s.rot = null;
  if (rt === '1') s.rot = { p: range(rv, 'PVA/Rotation/Z', 0), v: range(rv, 'PVA/Velocity/Z', 0), a: range(rv, 'PVA/Acceleration/Z', 0) };
  else if (rt === '0') { const z = num(rv, 'Fixed/Rotation/Z', 0); if (z) s.rot = { p: fixed(z), v: fixed(0), a: fixed(0) }; }
  else warn(name + '：回転の種類（' + rt + '）は、このページでは回さない');
  // 拡大（0 固定、1 拡大率・速度・加速度、3 単一 拡大率・速度・加速度）
  const sv = child(nd, 'ScalingValues'), st = text(sv, 'Type', '0');
  if (st === '1') s.scale = { single: false, p: v2(sv, 'PVA/Scale', 1), v: v2(sv, 'PVA/Velocity', 0), a: v2(sv, 'PVA/Acceleration', 0) };
  else if (st === '3') s.scale = { single: true, p: [range(sv, 'SinglePVA/Scale', 1)], v: [range(sv, 'SinglePVA/Velocity', 0)], a: [range(sv, 'SinglePVA/Acceleration', 0)] };
  else {
    if (st !== '0') warn(name + '：拡大の種類（' + st + '）は、このページでは大きさ1にする');
    const x = st === '0' ? num(sv, 'Fixed/Scale/X', 1) : 1, y = st === '0' ? num(sv, 'Fixed/Scale/Y', 1) : 1;
    s.scale = { single: false, p: [fixed(x), fixed(y)], v: zero, a: zero };
  }
  return s;
}

// エフェクトを1つ読む。file は art/ からの場所。skip に書いた名前のノードは出さない（確かめ用の仮のレーザーなど）
function readEffect(artDir, file, skip) {
  const buf = fs.readFileSync(path.join(artDir, file));
  if (buf.toString('latin1', 0, 4) !== 'EFKE') throw new Error('Effekseer のファイル（.efkefc）ではない');
  const c = chunks(buf);
  if (!c.EDIT) throw new Error('エディタ用のデータ（EDIT）がない');
  const tree = parseEdit(zlib.inflateSync(c.EDIT));
  const list = at(tree, 'Root/Children');
  if (!list) throw new Error('ノードがない');
  const warns = [], dir = path.posix.dirname(file);
  const nodes = [];
  for (const nd of list[2]) {
    if (nd[0] !== 'Node' || (skip || []).includes(text(nd, 'Name', ''))) continue;
    const s = nodeSpec(nd, dir, artDir, (m) => warns.push(m));
    if (s) nodes.push(s);
  }
  return { nodes, textures: [...new Set(nodes.map((n) => n.tex))], warns, hasBin: !!c.BIN_ };
}

module.exports = { readEffect, parseEdit, chunks };
