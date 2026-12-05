// データ（リポジトリ直下の content/）の書き方を確かめる（docs/content_system.md の 6-1）
//   node check.js          … 確かめる（間違いがあれば、場所と理由を出して止まる）
//   node check.js cards    … 確かめたうえで、ぷにのカード（ステータスの計算結果）を表で出す
// build.js も、この確かめを使う。部品の名前の一覧は、ページ（index.html）の BASES などと同じにしておく
'use strict';
const fs = require('fs');
const path = require('path');

const CONTENT = path.join(__dirname, '..', '..', 'content');
const DIRS = ['rules', 'punis', 'skills', 'materials', 'capsules', 'teams', 'enemies', 'lineups', 'stages'];
const STATUS = { draft: '下書き', test: '試し中', final: '決定' };
const ELS = ['ob', 'mm', 'tn'];
const BASES = ['wander', 'patrol', 'wall', 'corner', 'open', 'zigzag', 'hide', 'chase', 'guard'];
const REACTIONS = ['dodge', 'hp', 'charge'];
const SPECIALS = ['dash', 'warp'];
const ROUTES = ['circle', 'line', 'eight'];
const HP_TO = ['chase', 'corner', 'same'];
const SLOT_SPEEDS = [0.75, 1, 1.25, 1.5];
const KINDS = ['こうげき', 'まもり', 'じゃま', 'うごき', 'へんか'];   // スキルの種類（D-57）
const TRAITS = ['merge'];                                            // 特性（今は合体だけ。U-30）
const KNOBS = ['hpMul', 'atkMul', 'speed', 'moveStep'];              // ステージのつまみ（D-73。今入れているもの）
// スキルの効果の部品と、その数値（D-62。今は、1つの部品を使うスキルは1つだけ）
const EFFECTS = {
  heal: ['rate'], power: ['time', 'mul'], stop: ['r', 'time', 'hold'], wall: ['time', 'life'], spike: ['time', 'every', 'mul'],
  shock: ['r', 'base', 'per'], again: ['time'], parade: ['r', 'dmg', 'time'], teppeki: ['hits', 'mul'],
};
const COMBO_EFFECTS = ['parade', 'teppeki'];

// 読みやすい JSON にする（短いものは1行に、長いものは1項目ずつ改行）
function inline(v) {
  if (Array.isArray(v)) return '[' + v.map(inline).join(', ') + ']';
  if (v && typeof v === 'object') { const e = Object.entries(v); return e.length ? '{ ' + e.map(([k, x]) => JSON.stringify(k) + ': ' + inline(x)).join(', ') + ' }' : '{}'; }
  return JSON.stringify(v);
}
function format(v, ind, top) {
  ind = ind || '';
  if (top === undefined) top = true;
  const one = inline(v);
  if (!v || typeof v !== 'object' || (!top && ind.length + one.length <= 100)) return one;
  const pad = ind + '  ';
  if (Array.isArray(v)) return '[\n' + v.map((x) => pad + format(x, pad, false)).join(',\n') + '\n' + ind + ']';
  return '{\n' + Object.entries(v).map(([k, x]) => pad + JSON.stringify(k) + ': ' + format(x, pad, false)).join(',\n') + '\n' + ind + '}' + (top ? '\n' : '');
}

// content/ を読む。files：[{ dir, file, obj }]
function readContent(root) {
  root = root || CONTENT;
  const files = [];
  for (const dir of DIRS) {
    const d = path.join(root, dir);
    if (!fs.existsSync(d)) continue;
    for (const f of fs.readdirSync(d).filter((x) => x.endsWith('.json')).sort()) {
      const text = fs.readFileSync(path.join(d, f), 'utf8');
      let obj = null, err = null;
      try { obj = JSON.parse(text); } catch (e) { err = e.message; }
      files.push({ dir, file: dir + '/' + f, obj, err });
    }
  }
  return files;
}

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const isId = (x) => typeof x === 'string' && /^[A-Za-z0-9_]+$/.test(x);
const isColor = (x) => typeof x === 'string' && /^#[0-9A-Fa-f]{6}$/.test(x);
const isCount = (x) => Number.isInteger(x) && x >= 1 && x <= 99;

function check(files) {
  const errors = [], warns = [];
  const E = (f, msg) => errors.push(f + '：' + msg);
  const by = Object.fromEntries(DIRS.map((d) => [d, new Map()]));
  for (const x of files) {
    if (x.err) { E(x.file, 'JSON として読めない（' + x.err + '）'); continue; }
    const o = x.obj;
    if (!o || typeof o !== 'object' || Array.isArray(o)) { E(x.file, '中身が { } の形ではない'); continue; }
    if (o.format !== 1) E(x.file, '書き方の版（format）は 1');
    if (!isId(o.id)) E(x.file, 'ID は半角英数字と _ だけ');
    else if (x.file !== x.dir + '/' + o.id + '.json') E(x.file, 'ファイル名は「ID.json」にする（' + o.id + '.json）');
    if (!Object.prototype.hasOwnProperty.call(STATUS, o.status)) E(x.file, '状態（status）は draft、test、final のどれか');
    if (typeof o.name !== 'string' || !o.name) E(x.file, '名前（name）がない');
    if (by[x.dir].has(o.id)) E(x.file, 'ID が重なっている：' + o.id);
    by[x.dir].set(o.id, x);
  }
  const get = (dir, id) => (by[dir].get(id) || {}).obj;
  const rule = (id) => get('rules', id);
  for (const id of ['battle', 'stats', 'bodies']) if (!rule(id)) E('rules/' + id + '.json', 'ない');
  if (errors.length) return { errors, warns, by };
  const RS = rule('stats'), RB = rule('battle'), RD = rule('bodies');
  const need = (f, o, keys, test, what) => { for (const k of keys) if (!test(o && o[k])) E(f, k + ' が' + what + 'ではない'); };
  // きまり
  need('rules/stats.json', RS.damage, ['ref', 'lo', 'hi'], isNum, '数');
  need('rules/stats.json', RS, ['defStd', 'hp', 'fav', 'bareHp', 'emptyCapsuleAtk', 'restMax'], isNum, '数');
  for (const k of [1, 2, 3]) need('rules/stats.json', (RS.sizes || {})[k], ['r', 'atk', 'mass'], isNum, '数（大きさ ' + k + '）');
  need('rules/stats.json', RS.base, ['def', 'speed', 'rest'], isNum, '数');
  need('rules/stats.json', RS.speedByMass, ['base', 'per', 'min', 'max'], isNum, '数');
  need('rules/stats.json', RS.merged, ['atk', 'rest'], isNum, '数');
  for (const [t, v] of Object.entries(RS.types || {})) for (const [k, m] of Object.entries(v.mul || {})) {
    if (!['hp', 'atk', 'def', 'mass', 'speed', 'rest'].includes(k)) E('rules/stats.json', '型 ' + t + ' のステータスの名前が違う：' + k);
    if (!isNum(m) || m <= 0 || m > 3) E('rules/stats.json', '型 ' + t + ' の倍率は 0〜3 の数：' + k);
  }
  for (const key of ['attrUp', 'attrDown']) for (const el of ELS) {
    const v = (RS[key] || {})[el];
    if (!Array.isArray(v) || !['hp', 'atk', 'def', 'mass', 'speed', 'rest'].includes(v[0]) || !isNum(v[1])) E('rules/stats.json', key + ' の ' + el + ' は ["ステータス", 倍率]');
  }
  need('rules/battle.json', RB.skillWait, ['combo', 'single', 'startInBall', 'startBare'], isNum, '数');
  need('rules/battle.json', RB.affinity, ['adv', 'dis'], isNum, '数');
  need('rules/battle.json', RB.moveSteps, ['low', 'normal', 'high'], isNum, '数');
  need('rules/battle.json', RB.money, ['cost', 'reward', 'start'], isNum, '数');
  for (const [b, v] of Object.entries(RD.bodies || {})) need('rules/bodies.json', v, ['r', 'mass', 'hp', 'interval', 'atk', 'vmin', 'vmax'], isNum, '数（体 ' + b + '）');
  for (const k of ['normal', 'minion', 'boss']) if (!(RD.bodies || {})[k]) E('rules/bodies.json', '体 ' + k + ' がない');
  for (const [a, v] of Object.entries(RD.attacks || {})) need('rules/bodies.json', v, ['atk', 'every'], isNum, '数（攻撃の型 ' + a + '）');
  if (!(RD.attacks || {}).normal) E('rules/bodies.json', '攻撃の型 normal がない');
  // スキル
  const used = new Map();
  for (const [id, x] of by.skills) {
    const o = x.obj, f = x.file;
    if (!KINDS.includes(o.kind)) E(f, '種類（kind）は ' + KINDS.join('、') + ' のどれか');
    if (!Object.prototype.hasOwnProperty.call(EFFECTS, o.effect)) { E(f, '効果の部品（effect）がない：' + o.effect); continue; }
    if (used.has(o.effect)) E(f, '効果の部品 ' + o.effect + ' は ' + used.get(o.effect) + ' も使っている（今は1つの部品を1つのスキルだけが使える）');
    used.set(o.effect, id);
    const p = o.params || {};
    for (const k of EFFECTS[o.effect]) if (!(k in p)) E(f, '効果の数値（params）に ' + k + ' がない');
    for (const [k, v] of Object.entries(p)) if (!EFFECTS[o.effect].includes(k)) E(f, '効果 ' + o.effect + ' にない数値：' + k); else if (k !== 'hold' && (!isNum(v) || v < 0)) E(f, k + ' は0以上の数');
    if (typeof o.desc !== 'string') E(f, '説明の文（desc）がない');
    else for (const m of o.desc.matchAll(/\{(\w+)%?\}/g)) if (!(m[1] in p)) E(f, '説明の文の {' + m[1] + '} が、効果の数値にない');
    const combo = COMBO_EFFECTS.includes(o.effect);
    if (combo) {
      if (!o.combo || !Array.isArray(o.combo.members) || o.combo.members.length < 2) E(f, 'コンボスキルには combo.members（ぷに2体以上）が要る');
      else for (const m of o.combo.members) if (!by.punis.has(m)) E(f, 'combo.members のぷにがない：' + m);
      if (!o.combo || !Number.isInteger(o.combo.count) || o.combo.count < 1 || o.combo.count > 20) E(f, 'combo.count（後の段の回数）は1〜20');
    } else {
      if (o.combo) E(f, 'combo は、コンボスキルの効果（' + COMBO_EFFECTS.join('、') + '）にだけ書く');
      if (!Number.isInteger(o.turn) || o.turn < 1 || o.turn > 99) E(f, 'スキルターン（turn）は1〜99');
    }
  }
  // ぷに
  for (const [id, x] of by.punis) {
    const o = x.obj, f = x.file;
    if (!/^p\d{3}$/.test(id)) E(f, 'ぷにの ID は p と3けたの数字（p001 など）');
    if (!ELS.includes(o.fav)) E(f, '得意な属性（fav）は ob、mm、tn のどれか');
    if (![1, 2, 3].includes(o.size)) E(f, '大きさ（size）は1〜3');
    if (!(RS.types || {})[o.type]) E(f, '型（type）がない：' + o.type);
    const s = get('skills', o.skill);
    if (!s) E(f, 'スキル（skill）がない：' + o.skill); else if (s.combo) E(f, 'ぷにのスキルに、コンボスキルは付けられない：' + o.skill);
    if (!Array.isArray(o.traits) || o.traits.some((t) => !TRAITS.includes(t))) E(f, '特性（traits）は ' + TRAITS.join('、') + ' の並び');
  }
  // 玉の素材（D-86）。ファイルを足すだけで、新しい素材の玉を作れる
  for (const [id, x] of by.materials) {
    const o = x.obj, f = x.file;
    if (typeof o.short !== 'string' || !o.short || [...o.short].length > 2) E(f, '印の文字（short）は1〜2文字');
    need(f, o, ['mass', 'rest', 'atkMul', 'change'], (v) => isNum(v) && v > 0, '0より大きい数');
    if (isNum(o.rest) && o.rest > 100) E(f, '跳ね返りやすさ（rest）は100まで');
    if (o.break !== null && !(isNum(o.break) && o.break > 0)) E(f, '割れるのに要る衝撃（break）は、0より大きい数か null（割れない）');
    if (o.returnCount !== null && !isCount(o.returnCount)) E(f, '元の玉に戻るまでの衝突カウント（returnCount）は1〜99か null（戻らない）');
    if (o.break === null) { if (o.restoreCount !== null) E(f, '割れない素材（break が null）は、restoreCount を null にする'); }
    else if (!isCount(o.restoreCount)) E(f, '割れた玉が元に戻るまでの衝突カウント（restoreCount）は1〜99');
    const l = o.look || {};
    if (!isColor(l.color) || !isColor(l.rim)) E(f, '見た目（look）の color と rim は、#RRGGBB の形の色');
    if (!isNum(l.rimWidth) || l.rimWidth < 1 || l.rimWidth > 8) E(f, '見た目（look）の rimWidth（ふちの太さ）は1〜8');
  }
  // 玉
  for (const [id, x] of by.capsules) {
    const o = x.obj, f = x.file;
    if (!by.materials.has(o.material)) E(f, '素材（material）がない：' + o.material + '（materials/ のファイルの ID を書く）');
    if (!Number.isInteger(o.capCount) || o.capCount < 1 || o.capCount > 3) E(f, '入る数（capCount）は1〜3（ぷにの並べ方が3体まで）');
    if (!Number.isInteger(o.capSize) || o.capSize < 1) E(f, '入る大きさ（capSize）は1以上');
    if (!isNum(o.r) || o.r < 20 || o.r > 60) E(f, '半径（r）は20〜60');
  }
  // チームの形
  for (const [id, x] of by.teams) {
    const o = x.obj, f = x.file, seen = new Set();
    const caps = o.caps || {}, bare = o.bare || [];
    if (Object.keys(caps).length + bare.length > 4) E(f, 'ユニットは4つまで（玉の数＋玉の外のぷにの数）');
    for (const [c, list] of Object.entries(caps)) {
      const cap = get('capsules', c);
      if (!cap) { E(f, '玉がない：' + c); continue; }
      if (!Array.isArray(list) || !list.length) { E(f, '玉 ' + c + ' の中身がない'); continue; }
      if (list.length > cap.capCount) E(f, '玉 ' + c + ' に入る数を超えている');
      const size = list.reduce((s, p) => s + ((get('punis', p) || {}).size || 0), 0);
      if (size > cap.capSize) E(f, '玉 ' + c + ' に入る大きさを超えている（' + size + ' > ' + cap.capSize + '）');
    }
    for (const p of Object.values(caps).flat().concat(bare)) {
      if (!by.punis.has(p)) E(f, 'ぷにがない：' + p);
      if (seen.has(p)) E(f, '同じぷにが2回出ている：' + p);
      seen.add(p);
    }
    if (!seen.size) E(f, 'ぷにが1体もいない');
  }
  // 敵
  for (const [id, x] of by.enemies) {
    const o = x.obj, f = x.file;
    if (!(RD.bodies || {})[o.body]) E(f, '体（body）がない：' + o.body);
    if (o.el !== null && !ELS.includes(o.el)) E(f, '属性（el）は ob、mm、tn か null');
    if (!Array.isArray(o.bases) || !o.bases.length || o.bases.length > 3 || o.bases.some((b) => !BASES.includes(b))) E(f, 'ふだんの動き（bases）は ' + BASES.join('、') + ' から1〜3つ');
    if (!Array.isArray(o.reactions) || o.reactions.length > 2 || o.reactions.some((b) => !REACTIONS.includes(b))) E(f, '反応（reactions）は ' + REACTIONS.join('、') + ' から0〜2つ');
    if (!Array.isArray(o.specials) || o.specials.length > 2 || o.specials.some((b) => !SPECIALS.includes(b))) E(f, '大技（specials）は ' + SPECIALS.join('、') + ' から0〜2つ');
    if (!ROUTES.includes(o.route)) E(f, '巡回の道（route）は ' + ROUTES.join('、'));
    if (!HP_TO.includes(o.hpTo)) E(f, '体力で変わる先（hpTo）は ' + HP_TO.join('、'));
    if (!SLOT_SPEEDS.includes(o.speed)) E(f, '速さ（speed）は ' + SLOT_SPEEDS.join('、'));
    if (!(RD.attacks || {})[o.attack]) E(f, '攻撃の型（attack）がない：' + o.attack);
    if (typeof o.tempo !== 'boolean') E(f, '緩急（tempo）は true か false');
  }
  // 顔ぶれとステージ：敵の並び
  const slotsOf = (f, list) => {
    let n = 0, boss = false;
    if (!Array.isArray(list) || !list.length) { E(f, '敵（enemies）がない'); return { n, boss }; }
    for (const s of list) {
      const e = get('enemies', s.enemy);
      if (!e) { E(f, '敵がない：' + s.enemy); continue; }
      const c = s.count === undefined ? 1 : s.count;
      if (!Number.isInteger(c) || c < 1 || c > 3) E(f, '数（count）は1〜3');
      n += c;
      if ((RD.bodies[e.body] || {}).boss) boss = true;
      for (const k of Object.keys(s)) if (!['enemy', 'count', 'el', 'route', 'speed', 'attack', 'tempo', 'hpTo'].includes(k)) E(f, '敵ごとに変えられない項目：' + k);
      if ('el' in s && s.el !== null && !ELS.includes(s.el)) E(f, '属性（el）は ob、mm、tn か null');
      if ('route' in s && !ROUTES.includes(s.route)) E(f, '巡回の道（route）が違う');
      if ('speed' in s && !SLOT_SPEEDS.includes(s.speed)) E(f, '速さ（speed）は ' + SLOT_SPEEDS.join('、'));
      if ('attack' in s && !(RD.attacks || {})[s.attack]) E(f, '攻撃の型（attack）がない');
    }
    if (n > 3) E(f, '敵は3体まで（盤面の置き場所が3つ）');
    return { n, boss };
  };
  for (const [id, x] of by.lineups) {
    const o = x.obj, f = x.file, r = slotsOf(f, o.enemies);
    if (r.n !== 3) E(f, '練習の顔ぶれは、ちょうど3体');
    if (!['all', 'boss'].includes(o.win)) E(f, '勝ち方（win）は all か boss');
    if (o.win === 'boss' && !r.boss) E(f, 'win が boss なのに、ボスの体の敵がいない');
    if (!isNum(o.order)) E(f, '並びの順（order）がない');
  }
  for (const [id, x] of by.stages) {
    const o = x.obj, f = x.file, r = slotsOf(f, o.enemies);
    if (!['all', 'boss'].includes(o.win)) E(f, '勝ち方（win）は all か boss');
    if (o.win === 'boss' && !r.boss) E(f, 'win が boss なのに、ボスの体の敵がいない');
    if (typeof o.title !== 'string') E(f, '題（title）がない');
    for (const [k, v] of Object.entries(o.knobs || {})) {
      if (!KNOBS.includes(k)) E(f, 'つまみ（knobs）にない項目：' + k + '（使えるのは ' + KNOBS.join('、') + '）');
      else if (!isNum(v) || v <= 0) E(f, 'つまみ ' + k + ' は0より大きい数');
    }
    if (o.timeLimit !== null && o.timeLimit !== undefined) warns.push(f + '：時間制限（timeLimit）は、まだページに入れていない');
    if (o.target && (!Array.isArray(o.target.time) || o.target.time.length !== 2)) E(f, '目標（target.time）は [短いほう, 長いほう]（秒）');
  }
  if (!by.stages.size) E('stages/', 'ステージが1つもない');
  if (!by.teams.size) E('teams/', 'チームの形が1つもない');
  return { errors, warns, by };
}

// ぷに1体の基本のステータス（ページの baseStats と同じ計算。属性と得意な属性のバフを掛ける前）
function baseStats(RS, p) {
  const z = RS.sizes[p.size], t = (RS.types[p.type] || {}).mul || {}, m = (k) => (t[k] === undefined ? 1 : t[k]);
  const r1000 = (v) => Math.round(v / 1000) * 1000;   // HP、攻撃力、防御力は1000の位で丸める（D-87）
  return { hp: r1000(RS.hp * m('hp')), atk: r1000(z.atk * m('atk')), def: r1000(RS.base.def * m('def')), mass: Math.round(z.mass * m('mass')), speed: Math.round(RS.base.speed * m('speed')), rest: Math.round(RS.base.rest * m('rest')) };
}

function main() {
  const files = readContent();
  const { errors, warns, by } = check(files);
  for (const w of warns) console.log('注意：' + w);
  if (errors.length) { for (const e of errors) console.log('間違い：' + e); console.log('間違い ' + errors.length + ' 件'); process.exit(1); }
  const n = Object.fromEntries(DIRS.map((d) => [d, by[d].size]));
  console.log('書き方の確認：問題なし（' + files.length + ' ファイル。ぷに ' + n.punis + '、スキル ' + n.skills + '、素材 ' + n.materials + '、玉 ' + n.capsules + '、チームの形 ' + n.teams + '、敵 ' + n.enemies + '、顔ぶれ ' + n.lineups + '、ステージ ' + n.stages + '）');
  if (process.argv[2] === 'cards') {
    const RS = by.rules.get('stats').obj;
    const f = (v) => v.toLocaleString('en-US');
    console.log('\nID    名前   大きさ 型        得意  スキル        HP       攻撃力   防御力  重さ 速さ 跳ね返り');
    for (const [id, x] of by.punis) {
      const p = x.obj, b = baseStats(RS, p), sk = by.skills.get(p.skill).obj;
      console.log([id, p.name, RS.sizes[p.size].name, RS.types[p.type].name.padEnd(5, '　'), p.fav, sk.name.padEnd(6, '　'), f(b.hp).padStart(8), f(b.atk).padStart(8), f(b.def).padStart(7), String(b.mass).padStart(4), String(b.speed).padStart(4), String(b.rest).padStart(4)].join('  '));
    }
  }
}

if (require.main === module) main();
module.exports = { readContent, check, format, baseStats, DIRS, CONTENT };
