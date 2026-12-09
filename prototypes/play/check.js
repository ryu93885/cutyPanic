// データ（リポジトリ直下の content/）の書き方を確かめる（docs/content_system.md の 6-1）
//   node check.js          … 確かめる（間違いがあれば、場所と理由を出して止まる）
//   node check.js cards    … 確かめたうえで、ぷにのカード（ステータスの計算結果）を表で出す
//   node check.js skills   … 確かめたうえで、スキルのデータベース（部品、数値、説明の文、持っているぷに）を一覧で出す
//   node check.js enemy-skills … 確かめたうえで、敵のスキル（攻撃の仕方）のデータベース（部品、数値、説明の文、使う敵）を一覧で出す
//   node check.js gimmicks … 確かめたうえで、ギミックとアイテムのデータベース（部品、数値、説明の文、置いているステージ）を一覧で出す
// build.js も、この確かめを使う。部品の名前の一覧は、ページ（index.html）の BASES などと同じにしておく
'use strict';
const fs = require('fs');
const path = require('path');
const { readEffect } = require('./effects.js');   // エフェクト（Effekseer のファイル）を読む（第10版。D-132）

const CONTENT = path.join(__dirname, '..', '..', 'content');
const ART = path.join(__dirname, '..', '..', 'art');   // 絵（docs/art_format.md。D-101）
const DIRS = ['rules', 'punis', 'skills', 'materials', 'capsules', 'teams', 'enemies', 'enemy_skills', 'gimmicks', 'items', 'lineups', 'stages'];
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
const KNOBS = ['hpMul', 'atkMul', 'everyMul', 'speed', 'moveStep'];   // ステージのつまみ（D-73。今入れているもの。everyMul：敵の攻撃までの回数に掛ける倍率。第7版）
// スキルのデータベース（D-69、D-96）：スキルは、効果の部品（rules/skill_parts.json）を並べて作る。
// 部品の数値の種類（skill_parts.json の params の type）と、決まり
const PARAM_TYPES = {
  sec: { rule: '0より大きく60までの数（秒）', test: (v) => isNum(v) && v > 0 && v <= 60 },
  len: { rule: '0より大きく1200までの数（盤面の目盛り。盤面の幅は600）', test: (v) => isNum(v) && v > 0 && v <= 1200 },
  total: { rule: '0〜6000の数（長さの合計。盤面の目盛り。0 は上限なし）', test: (v) => isNum(v) && v >= 0 && v <= 6000 },
  mul: { rule: '0より大きく10までの数（倍率）', test: (v) => isNum(v) && v > 0 && v <= 10 },
  rate: { rule: '0〜1の数（割合。説明の文では百分率）', test: (v) => isNum(v) && v >= 0 && v <= 1 },
  count: { rule: '1〜99の整数（回数）', test: (v) => Number.isInteger(v) && v >= 1 && v <= 99 },
  dmg: { rule: '0以上の整数（ダメージ）', test: (v) => Number.isInteger(v) && v >= 0 },
  push: { rule: '0〜20000の数（強さ）', test: (v) => isNum(v) && v >= 0 && v <= 20000 },
  speed: { rule: '0〜3000の数（速さ。1秒に進む盤面の目盛り。はじいたときの速さは最大1250）', test: (v) => isNum(v) && v >= 0 && v <= 3000 },
  bool: { rule: 'true（する）か false（しない）', test: (v) => v === true || v === false },
};
// 試し遊びのページ（index.html の PART_DO）に、動きがある部品。部品の一覧に足したら、ページにも動きを足して、ここにも書く
const PAGE_PARTS = ['heal', 'power', 'stop', 'wall', 'spike', 'burst', 'free', 'open', 'shield'];
// 敵のスキル（攻撃の仕方。D-100）の部品（rules/enemy_skill_parts.json）のうち、試し遊びのページに動きがあるもの
const ENEMY_PAGE_PARTS = ['aim', 'quake', 'beam', 'drop'];
// ギミック（盤面のしかけ。D-108、D-113）の部品（rules/gimmick_parts.json）と、アイテムの部品（rules/item_parts.json）のうち、試し遊びのページに動きがあるもの
const GIMMICK_PAGE_PARTS = ['block', 'bumper', 'thorns'];
const ITEM_PAGE_PARTS = ['heal', 'gauge'];
const SOLID_PARTS = ['block', 'bumper'];        // ユニットと敵が通れない部品（ギミック1つに1つまで）
const ITEM_MARKS = ['heart', 'star', 'drop', 'circle'];   // アイテムの印の形（ページが描く）
// スキルの使い方（D-68）。向きを選ぶ・場所を選ぶスキルは、作るときにこことページに足す
const USES = { now: 'すぐ効く' };
// ファイルの書き方の版。スキルは2（効果を部品の並び effects で書く形。2026-12-05）、ほかは1
const FORMATS = { skills: 2 };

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
const isSize = (x) => isNum(x) && x >= 10 && x <= 600;

function check(files) {
  const errors = [], warns = [];
  const E = (f, msg) => errors.push(f + '：' + msg);
  const by = Object.fromEntries(DIRS.map((d) => [d, new Map()]));
  for (const x of files) {
    if (x.err) { E(x.file, 'JSON として読めない（' + x.err + '）'); continue; }
    const o = x.obj;
    if (!o || typeof o !== 'object' || Array.isArray(o)) { E(x.file, '中身が { } の形ではない'); continue; }
    const fmtWant = FORMATS[x.dir] || 1;
    if (o.format !== fmtWant) E(x.file, '書き方の版（format）は ' + fmtWant + (x.dir === 'skills' ? '（効果を部品の並び effects で書く形。content/README.md の「スキル（skills/）の書き方」）' : ''));
    if (!isId(o.id)) E(x.file, 'ID は半角英数字と _ だけ');
    else if (x.file !== x.dir + '/' + o.id + '.json') E(x.file, 'ファイル名は「ID.json」にする（' + o.id + '.json）');
    if (!Object.prototype.hasOwnProperty.call(STATUS, o.status)) E(x.file, '状態（status）は draft、test、final のどれか');
    if (typeof o.name !== 'string' || !o.name) E(x.file, '名前（name）がない');
    if (by[x.dir].has(o.id)) E(x.file, 'ID が重なっている：' + o.id);
    by[x.dir].set(o.id, x);
  }
  const get = (dir, id) => (by[dir].get(id) || {}).obj;
  const rule = (id) => get('rules', id);
  for (const id of ['battle', 'stats', 'bodies', 'skill_parts', 'enemy_skill_parts', 'gimmick_parts', 'item_parts', 'looks']) if (!rule(id)) E('rules/' + id + '.json', 'ない');
  if (errors.length) return { errors, warns, by };
  const RS = rule('stats'), RB = rule('battle'), RD = rule('bodies');
  const need = (f, o, keys, test, what) => { for (const k of keys) if (!test(o && o[k])) E(f, k + ' が' + what + 'ではない'); };
  // 敵が使うスキルの並び（敵のファイルの skills と、顔ぶれ・ステージの敵ごとの skills）
  const checkEnemySkillList = (f, list, slot) => {
    if (!Array.isArray(list) || !list.length || list.length > 4) { E(f, (slot ? '敵ごとの' : '') + 'スキル（skills）は、敵のスキル（enemy_skills/）の ID を1〜4つ並べたもの（順番に使う）'); return; }
    for (const sid of list) if (!by.enemy_skills.has(sid)) E(f, '敵のスキルがない：' + sid + '（enemy_skills/ のファイルの ID を書く）');
  };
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
  need('rules/battle.json', RB.flick, ['speed'], isNum, '数');   // はじく速さ（第8版）
  if (RB.flick && isNum(RB.flick.speed) && (RB.flick.speed < 600 || RB.flick.speed > 2500)) E('rules/battle.json', 'flick.speed（はじく速さ）は 600〜2500 の数（第7版は 1250）');
  for (const [b, v] of Object.entries(RD.bodies || {})) need('rules/bodies.json', v, ['r', 'mass', 'hp', 'interval', 'atk', 'vmin', 'vmax'], isNum, '数（体 ' + b + '）');
  for (const k of ['normal', 'minion', 'boss']) if (!(RD.bodies || {})[k]) E('rules/bodies.json', '体 ' + k + ' がない');
  for (const [a, v] of Object.entries(RD.attacks || {})) need('rules/bodies.json', v, ['atk', 'every'], isNum, '数（攻撃の型 ' + a + '）');
  if (!(RD.attacks || {}).normal) E('rules/bodies.json', '攻撃の型 normal がない');
  // スキルの効果の部品の一覧（rules/skill_parts.json。D-96）と、敵のスキルの部品の一覧（rules/enemy_skill_parts.json。D-100）
  const FP = 'rules/skill_parts.json', PARTS = checkParts(FP, (rule('skill_parts') || {}).parts, PAGE_PARTS, ['ball'], E, warns);
  const EFP = 'rules/enemy_skill_parts.json', EPARTS = checkParts(EFP, (rule('enemy_skill_parts') || {}).parts, ENEMY_PAGE_PARTS, [], E, warns);
  // ギミックの部品と、アイテムの部品（D-108、D-113）
  const GFP = 'rules/gimmick_parts.json', GPARTS = checkParts(GFP, (rule('gimmick_parts') || {}).parts, GIMMICK_PAGE_PARTS, [], E, warns);
  const IFP = 'rules/item_parts.json', IPARTS = checkParts(IFP, (rule('item_parts') || {}).parts, ITEM_PAGE_PARTS, [], E, warns);
  if (!PARTS || !EPARTS || !GPARTS || !IPARTS) return { errors, warns, by };
  // スキル（D-96）：効果の部品を並べる。コンボスキルは combo（組み合わせのぷにと、後の段の回数。D-56、D-59）を足す
  for (const [id, x] of by.skills) {
    const o = x.obj, f = x.file;
    if (o.format !== 2) continue;
    if (!KINDS.includes(o.kind)) E(f, '種類（kind）は ' + KINDS.join('、') + ' のどれか');
    if (!Object.prototype.hasOwnProperty.call(USES, o.use)) E(f, '使い方（use）は ' + Object.entries(USES).map(([k, v]) => k + '（' + v + '）').join('、') + '。向きや場所を選ぶスキル（D-68）は、作るときに足す');
    if (!Array.isArray(o.effects) || !o.effects.length) { E(f, '効果（effects）は、部品を1つ以上並べたもの（[{ "part": "heal", "rate": 0.12 }] など）'); continue; }
    checkEffects(f, o, PARTS, FP, PAGE_PARTS, E);
    if (o.combo) {
      if (!Array.isArray(o.combo.members) || o.combo.members.length < 2) E(f, 'コンボスキルの combo.members は、ぷに2体以上');
      else for (const m of o.combo.members) if (!by.punis.has(m)) E(f, 'combo.members のぷにがない：' + m);
      if (!Number.isInteger(o.combo.count) || o.combo.count < 1 || o.combo.count > 20) E(f, 'combo.count（後の段の回数）は1〜20');
      if (o.turn !== undefined) E(f, 'コンボスキルには turn を書かない（使うと、中のぷにがそれぞれのスキルターンの0.6倍を待つ。D-55）');
    } else if (!Number.isInteger(o.turn) || o.turn < 1 || o.turn > 99) E(f, 'スキルターン（turn）は1〜99');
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
    checkEnemySkillList(f, o.skills, false);
  }
  // 絵（D-109）：art/ からの場所を書く。ファイルと、ページに入れる小さい版（art/web/ の .webp。python3 art/prepare.py で作る）があるかを確かめる
  const checkArt = (f, what, p) => {
    if (p === null) return;
    if (typeof p !== 'string' || !/^[a-z0-9_]+(\/[a-z0-9_]+)*\.png$/.test(p)) { E(f, what + 'は、art/ からの PNG の場所（"enemies/enemy01.png" など）か null'); return; }
    if (!fs.existsSync(path.join(ART, p))) E(f, what + 'のファイルがない：art/' + p);
    else if (!fs.existsSync(path.join(ART, 'web', p.replace(/\.png$/, '.webp')))) E(f, what + 'の、ページに入れる小さい版がない：art/web/' + p.replace(/\.png$/, '.webp') + '（python3 art/prepare.py で作る）');
  };
  const RL = rule('looks'), LF = 'rules/looks.json';
  for (const k of ELS) checkArt(LF, '属性の印の絵（elements.' + k + '）', ((RL && RL.elements) || {})[k] === undefined ? '' : RL.elements[k]);
  for (const k of ['enemy', 'puni']) checkArt(LF, '絵のないときの絵（defaultArt.' + k + '）', ((RL && RL.defaultArt) || {})[k] === undefined ? '' : RL.defaultArt[k]);
  for (const dir of ['enemies', 'punis']) for (const [, x] of by[dir]) checkArt(x.file, '絵（look.art）', ((x.obj.look || {}).art === undefined) ? null : x.obj.look.art);
  // エフェクト（第10版。D-132）：rules/looks.json の effects に、名前ごとに Effekseer のファイル（.efkefc。art/ からの場所）と、
  // ゲームの中の大きさの合わせ方（radius：スキルの届く半径に合わせる、ファイルの中の長さ。length：ビームの長さに合わせる長さ）を書く。
  // スキルと敵のスキルの look.fx に名前を書くと、使ったときに出る。ページは、ファイルの中の設定を読んで出す（effects.js）
  const FXS = (RL && RL.effects) || {};
  if (RL && RL.effects !== undefined && (!RL.effects || typeof RL.effects !== 'object' || Array.isArray(RL.effects))) E(LF, 'エフェクト（effects）は、名前ごとの { "file": …, "radius" か "length": … }');
  for (const [k, d] of Object.entries(FXS)) {
    const w = 'エフェクト（effects.' + k + '）';
    if (!/^[a-z0-9_]+$/.test(k)) E(LF, w + 'の名前は、半角の小文字・数字・_');
    if (!d || typeof d !== 'object') { E(LF, w + 'は { "file": …, … }'); continue; }
    if (typeof d.file !== 'string' || !/^[a-z0-9_]+(\/[a-z0-9_]+)*\.efkefc$/.test(d.file)) { E(LF, w + 'の file は、art/ からの .efkefc の場所（"effects/thunder/thunder_skill.efkefc" など）'); continue; }
    if ((d.radius === undefined) === (d.length === undefined)) E(LF, w + 'には、radius（スキルの届く半径に合わせる、ファイルの中の長さ）か length（ビームの長さに合わせる長さ）のどちらか1つを書く');
    for (const n of ['radius', 'length']) if (d[n] !== undefined && !(isNum(d[n]) && d[n] > 0 && d[n] <= 100)) E(LF, w + 'の ' + n + ' は、0より大きく100までの数');
    if (d.skip !== undefined && (!Array.isArray(d.skip) || d.skip.some((s) => typeof s !== 'string'))) E(LF, w + 'の skip は、出さないノードの名前の並び');
    const base = /_red$/.test(k) ? FXS[k.slice(0, -4)] : null;   // 名前_red は、設定で「赤」を選んだときに使う版（U-66）。合わせ方は元と同じにする
    if (base && (base.radius === undefined) !== (d.radius === undefined)) E(LF, w + 'は ' + k.slice(0, -4) + ' の赤の版なので、radius か length かを同じにする');
    if (!fs.existsSync(path.join(ART, d.file))) { E(LF, w + 'のファイルがない：art/' + d.file); continue; }
    let r;
    try { r = readEffect(ART, d.file, d.skip); } catch (err) { E(LF, w + 'のファイルを読めない：art/' + d.file + '（' + err.message + '）'); continue; }
    if (!r.nodes.length) E(LF, w + 'に、ページで出せるノードがない');
    for (const m of r.warns) warns.push(LF + '：' + w + '：' + m);
    for (const t of r.textures) {
      if (!fs.existsSync(path.join(ART, t))) E(LF, w + 'の絵のファイルがない：art/' + t);
      else if (!fs.existsSync(path.join(ART, 'web', t.replace(/\.png$/, '.webp')))) E(LF, w + 'の絵の、ページに入れる小さい版がない：art/web/' + t.replace(/\.png$/, '.webp') + '（python3 art/prepare.py effects で作る）');
    }
  }
  // スキルと敵のスキルの見た目（look）：fx は、上の effects の名前。ぷにのスキルは radius のもの（ユニットのまわりに出す）。
  // 敵のスキルは、ビーム（beam）を含むなら length のもの、振動・落下（quake、drop）を含むなら radius のもの
  const checkFx = (f, o, enemy) => {
    if (o.look === undefined) return;
    if (!o.look || typeof o.look !== 'object' || Array.isArray(o.look)) { E(f, '見た目（look）は { "fx": エフェクトの名前 }'); return; }
    const k = o.look.fx;
    if (k === undefined) return;
    if (!Object.prototype.hasOwnProperty.call(FXS, k)) { E(f, 'エフェクト（look.fx）がない：' + k + '（rules/looks.json の effects に書いた名前）'); return; }
    const parts = (Array.isArray(o.effects) ? o.effects : []).map((fx) => fx && fx.part);
    const byLen = !!FXS[k] && FXS[k].length !== undefined;
    if (!enemy && byLen) E(f, 'ぷにのスキルのエフェクト（look.fx）は、radius で大きさを合わせるもの（ユニットのまわりに出す）');
    if (enemy && byLen && !parts.includes('beam')) E(f, 'length で大きさを合わせるエフェクト（look.fx）は、ビーム（beam）を含む敵のスキルに使う');
    if (enemy && !byLen && !parts.some((p) => p === 'quake' || p === 'drop')) E(f, 'radius で大きさを合わせるエフェクト（look.fx）は、振動・落下（quake、drop）を含む敵のスキルに使う');
  };
  for (const [, x] of by.skills) checkFx(x.file, x.obj, false);
  for (const [, x] of by.enemy_skills) checkFx(x.file, x.obj, true);
  // 敵のスキル（攻撃の仕方。D-100）：敵のスキルの部品を並べる。敵は、ファイルの skills に書いた順に使う
  for (const [id, x] of by.enemy_skills) {
    const o = x.obj, f = x.file;
    if (!/^es_/.test(id)) E(f, '敵のスキルの ID は es_ で始める（ぷにのスキル sk_ と分けるため）');
    if (!Array.isArray(o.effects) || !o.effects.length) { E(f, '効果（effects）は、部品を1つ以上並べたもの（[{ "part": "quake", "r": 110, "warn": 1.2 }] など）'); continue; }
    checkEffects(f, o, EPARTS, EFP, ENEMY_PAGE_PARTS, E);
  }
  // ギミック（盤面のしかけ。D-108、D-113）：形（shape）と、ギミックの部品の並び（effects）。どこに置くかは、ステージの gimmicks に書く
  for (const [id, x] of by.gimmicks) {
    const o = x.obj, f = x.file, sh = o.shape || {};
    if (!/^gm_/.test(id)) E(f, 'ギミックの ID は gm_ で始める');
    if (sh.type === 'rect') { if (!isSize(sh.w) || !isSize(sh.h)) E(f, '四角の形（shape）の w（横）と h（縦）は、10〜600の数'); }
    else if (sh.type === 'circle') { if (!isNum(sh.r) || sh.r < 8 || sh.r > 150) E(f, '丸の形（shape）の r（半径）は、8〜150の数'); }
    else E(f, '形（shape）は { "type": "rect", "w": 横, "h": 縦 } か { "type": "circle", "r": 半径 }');
    if (!Array.isArray(o.effects) || !o.effects.length) { E(f, '効果（effects）は、部品を1つ以上並べたもの（[{ "part": "block" }] など）'); continue; }
    checkEffects(f, o, GPARTS, GFP, GIMMICK_PAGE_PARTS, E);
    const solid = o.effects.filter((fx) => fx && SOLID_PARTS.includes(fx.part)).length;
    if (solid > 1) E(f, '通れない部品（' + SOLID_PARTS.join('、') + '）は、1つのギミックに1つまで');
    if (solid && o.effects.some((fx) => fx && fx.part === 'thorns')) E(f, 'トゲの床（thorns）は、通れない部品と一緒には使えない（上に乗れないと効かないため）');
    if (o.look !== undefined && (!o.look || typeof o.look !== 'object' || (o.look.color !== undefined && !isColor(o.look.color)))) E(f, '見た目（look）の color は、#RRGGBB の形の色');
  }
  // アイテム（D-108、D-113）：アイテムの部品の並び（effects）と、拾えるまま残る秒数（life）。どれを落とすかは、ステージの drops に書く
  for (const [id, x] of by.items) {
    const o = x.obj, f = x.file;
    if (!/^it_/.test(id)) E(f, 'アイテムの ID は it_ で始める');
    if (!Array.isArray(o.effects) || !o.effects.length) { E(f, '効果（effects）は、部品を1つ以上並べたもの（[{ "part": "heal", "rate": 0.15 }] など）'); continue; }
    checkEffects(f, o, IPARTS, IFP, ITEM_PAGE_PARTS, E);
    if (!PARAM_TYPES.sec.test(o.life)) E(f, '残る秒数（life）は ' + PARAM_TYPES.sec.rule);
    const l = o.look || {};
    if (!ITEM_MARKS.includes(l.mark) || !isColor(l.color)) E(f, '見た目（look）は { "mark": 印の形（' + ITEM_MARKS.join('、') + '）, "color": "#RRGGBB" }');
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
      for (const k of Object.keys(s)) if (!['enemy', 'count', 'el', 'route', 'speed', 'attack', 'tempo', 'hpTo', 'skills'].includes(k)) E(f, '敵ごとに変えられない項目：' + k);
      if ('skills' in s) checkEnemySkillList(f, s.skills, true);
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
    // ギミックの置き場所（D-113）：x と y は盤面の横幅・高さに対する割合（0〜1）。w、h、r、angle（度）で、ギミックの形を変えられる
    if (o.gimmicks !== undefined) {
      if (!Array.isArray(o.gimmicks) || o.gimmicks.length > 12) E(f, 'ギミック（gimmicks）は、置き場所の並び（12個まで）');
      else o.gimmicks.forEach((pl, i) => {
        const at = 'ギミックの' + (i + 1) + 'つ目の';
        const g = pl && get('gimmicks', pl.gimmick);
        if (!g) { E(f, at + 'ギミック（gimmick）がない：' + (pl && pl.gimmick) + '（gimmicks/ のファイルの ID を書く）'); return; }
        for (const k of Object.keys(pl)) if (!['gimmick', 'x', 'y', 'w', 'h', 'r', 'angle'].includes(k)) E(f, at + '書けない項目：' + k + '（使えるのは gimmick、x、y、w、h、r、angle）');
        if (!isNum(pl.x) || pl.x < 0 || pl.x > 1 || !isNum(pl.y) || pl.y < 0 || pl.y > 1) E(f, at + 'x と y は、盤面の横幅・高さに対する割合（0〜1）');
        const type = (g.shape || {}).type;
        for (const k of ['w', 'h']) if (k in pl && (type !== 'rect' || !isSize(pl[k]))) E(f, at + k + ' は、四角のギミックだけに書ける10〜600の数');
        if ('r' in pl && (type !== 'circle' || !isNum(pl.r) || pl.r < 8 || pl.r > 150)) E(f, at + 'r は、丸のギミックだけに書ける8〜150の数');
        if ('angle' in pl && (!isNum(pl.angle) || pl.angle < -180 || pl.angle > 180)) E(f, at + '向き（angle）は -180〜180 の数（度。時計回り）');
      });
    }
    // 敵を倒すと落とすアイテム（D-108、D-113）：倒した順に、並びの先頭から1つずつ落とす（最後まで行ったら先頭に戻る）。決着がつく敵は落とさない
    if (o.drops !== undefined) {
      if (!Array.isArray(o.drops) || o.drops.length > 10) E(f, '落とすアイテム（drops）は、アイテムの ID の並び（10個まで）');
      else for (const d of o.drops) if (!by.items.has(d)) E(f, '落とすアイテムがない：' + d + '（items/ のファイルの ID を書く）');
    }
  }
  if (!by.stages.size) E('stages/', 'ステージが1つもない');
  if (!by.teams.size) E('teams/', 'チームの形が1つもない');
  return { errors, warns, by };
}

// 部品の一覧（skill_parts.json と enemy_skill_parts.json）を確かめる。where：部品の使える場所に書けるもの（なければ where は書けない）。
// 間違いがなければ部品の一覧を返す（形が違って、先へ進めないときは null）
function checkParts(FP, PARTS, pageParts, whereOk, E, warns) {
  if (!PARTS || typeof PARTS !== 'object' || Array.isArray(PARTS)) { E(FP, '部品の一覧（parts）は { "部品の ID": { … } } の形'); return null; }
  for (const [pid, d] of Object.entries(PARTS)) {
    const at = '部品 ' + pid + ' の';
    if (!isId(pid)) E(FP, '部品の ID は半角英数字と _ だけ：' + pid);
    if (!d || typeof d !== 'object') { E(FP, at + '中身が { } の形ではない'); continue; }
    if (typeof d.name !== 'string' || !d.name) E(FP, at + '名前（name）がない');
    if (typeof d.what !== 'string' || !d.what) E(FP, at + '何をするか（what）がない');
    if (d.where !== undefined && !whereOk.includes(d.where)) E(FP, at + (whereOk.length ? '使える場所（where）は、書かないか ' + whereOk.map((w) => '"' + w + '"').join('、') + '（ball は玉のスキルだけ）' : '使える場所（where）は書けない'));
    if (!d.params || typeof d.params !== 'object' || Array.isArray(d.params)) { E(FP, at + '数値（params）は { "名前": { "name": …, "type": … } } の形'); continue; }
    for (const [k, pd] of Object.entries(d.params)) {
      if (!isId(k) || k === 'part') E(FP, at + '数値の名前は半角英数字と _ だけ（part は使えない）：' + k);
      if (!pd || typeof pd.name !== 'string' || !pd.name) E(FP, at + '数値 ' + k + ' の名前（name）がない');
      if (!pd || !Object.prototype.hasOwnProperty.call(PARAM_TYPES, pd.type)) { E(FP, at + '数値 ' + k + ' の種類（type）は ' + Object.keys(PARAM_TYPES).join('、') + ' のどれか'); continue; }
      if (pd.default !== undefined && !PARAM_TYPES[pd.type].test(pd.default)) E(FP, at + '数値 ' + k + ' の初めの値（default）は ' + PARAM_TYPES[pd.type].rule);
    }
    const segs = Array.isArray(d.text) ? d.text : [d.text];
    if (!segs.length) E(FP, at + '説明の文（text）がない');
    for (const sg of segs) {
      const strs = typeof sg === 'string' ? [sg] : sg && typeof sg === 'object' && typeof sg.if === 'string' ? [sg.then || '', sg.else || ''] : null;
      if (!strs) { E(FP, at + '説明の文（text）は、文字か、文字と { "if": 数値の名前, "then": 文字, "else": 文字 } の並び'); continue; }
      if (typeof sg === 'object' && !(sg.if in d.params)) E(FP, at + '説明の文の if にある数値がない：' + sg.if);
      for (const t of strs) for (const m of String(t).matchAll(/\{(\w+)%?\}/g)) if (!(m[1] in d.params)) E(FP, at + '説明の文の {' + m[1] + '} が、数値にない');
    }
    if (!pageParts.includes(pid)) warns.push(FP + '：部品 ' + pid + ' は、試し遊びのページにまだ動きがない（使うスキルは作れない）');
  }
  for (const pid of pageParts) if (!PARTS[pid]) E(FP, '部品 ' + pid + ' がない（試し遊びのページが使う）');
  return PARTS;
}
// スキル（ぷにのスキルと、敵のスキル）の効果の並び（effects）と、説明の文（desc）、メモ（memo）を確かめる
function checkEffects(f, o, PARTS, FP, pageParts, E) {
  o.effects.forEach((fx, i) => {
    const at = '効果の' + (i + 1) + 'つ目';
    if (!fx || typeof fx !== 'object' || Array.isArray(fx)) { E(f, at + 'は { "part": 部品の ID, 数値の名前: 値 } の形'); return; }
    const d = PARTS[fx.part];
    if (!d) { E(f, at + 'の部品（part）がない：' + fx.part + '（部品の一覧は ' + FP + '）'); return; }
    const atp = at + '（' + fx.part + '）の';
    if (!pageParts.includes(fx.part)) E(f, atp + '部品は、試し遊びのページにまだ動きがない');
    if (d.where === 'ball' && !o.combo) E(f, atp + '部品は、玉のスキル（コンボスキル）にだけ使える');
    for (const [k, pd] of Object.entries(d.params || {})) {
      if (!(k in fx)) { if (pd.default === undefined) E(f, atp + '数値 ' + k + '（' + pd.name + '）がない'); continue; }
      const T = PARAM_TYPES[pd.type];
      if (T && !T.test(fx[k])) E(f, atp + k + '（' + pd.name + '）は ' + T.rule);
    }
    for (const k of Object.keys(fx)) if (k !== 'part' && !(k in (d.params || {}))) E(f, atp + '部品にない数値：' + k);
  });
  if (o.desc !== undefined) {
    if (typeof o.desc !== 'string' || !o.desc) E(f, '説明の文（desc）は文字。書かなければ、部品から自動で作る');
    else for (const m of o.desc.matchAll(/\{(\w+)%?\}/g)) if (!o.effects.some((fx) => fx && PARTS[fx.part] && m[1] in PARTS[fx.part].params)) E(f, '説明の文の {' + m[1] + '} が、どの部品の数値にもない');
  }
  if (o.memo !== undefined && typeof o.memo !== 'string') E(f, 'メモ（memo）は文字');
}

// ぷに1体の基本のステータス（ページの baseStats と同じ計算。属性と得意な属性のバフを掛ける前）
function baseStats(RS, p) {
  const z = RS.sizes[p.size], t = (RS.types[p.type] || {}).mul || {}, m = (k) => (t[k] === undefined ? 1 : t[k]);
  const r1000 = (v) => Math.round(v / 1000) * 1000;   // HP、攻撃力、防御力は1000の位で丸める（D-87）
  return { hp: r1000(RS.hp * m('hp')), atk: r1000(z.atk * m('atk')), def: r1000(RS.base.def * m('def')), mass: Math.round(z.mass * m('mass')), speed: Math.round(RS.base.speed * m('speed')), rest: Math.round(RS.base.rest * m('rest')) };
}

// ---- スキルのデータベース（D-96）：省いた数値を初めの値で埋め、説明の文を部品から作る（build.js も、これでページに入れる） ----
const fmtNum = (v) => (typeof v === 'number' && Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('ja-JP') : String(v));
const pctText = (v) => +(v * 100).toFixed(1) + '%';   // 1.5% のように、小数第1位まで（整数なら小数を付けない）
const fillText = (t, p) => String(t).replace(/\{(\w+)(%?)\}/g, (m, k, per) => (per ? pctText(p[k]) : fmtNum(p[k])));
// 部品1つ：数値を、部品の一覧の順に並べ、省いたものは初めの値（default）にする
function fillPart(fx, parts) {
  const o = { part: fx.part };
  for (const [k, pd] of Object.entries(parts[fx.part].params)) o[k] = k in fx ? fx[k] : pd.default;
  return o;
}
// 部品1つの説明の文（skill_parts.json の text。{ "if": 数値, "then": …, "else": … } は、数値が 0 や false でないときに then）
function partText(fx, parts) {
  const t = parts[fx.part].text;
  return (Array.isArray(t) ? t : [t]).map((sg) => fillText(typeof sg === 'string' ? sg : fx[sg.if] ? sg.then || '' : sg.else || '', fx)).join('');
}
// スキルの説明の文：desc があれば、それ（{数値の名前} は、その数値を持つ最初の部品の値）。なければ、部品の説明の文を「。」でつなぐ
function skillDesc(skill, parts) {
  const fxs = skill.effects.map((fx) => fillPart(fx, parts));
  if (typeof skill.desc === 'string') return fillText(skill.desc, Object.assign({}, ...fxs.slice().reverse()));
  return fxs.map((fx) => partText(fx, parts)).join('。');
}
// ページに入れる形：数値を埋めた部品の並びと、説明の文
function normalizeSkill(skill, parts) {
  return Object.assign({}, skill, { effects: skill.effects.map((fx) => fillPart(fx, parts)), desc: skillDesc(skill, parts) });
}
// スキルのデータベースを一覧で出す（node check.js skills）
function printSkills(by) {
  const parts = by.rules.get('skill_parts').obj.parts;
  const owners = new Map();
  for (const [pid, x] of by.punis) { const k = x.obj.skill; if (!owners.has(k)) owners.set(k, []); owners.get(k).push(pid); }
  const val = (v, pd) => (pd.type === 'rate' ? pctText(v) : pd.type === 'bool' ? (v ? 'する' : 'しない') : fmtNum(v));
  console.log('\nスキルのデータベース（' + by.skills.size + ' 件。部品は rules/skill_parts.json の ' + Object.keys(parts).length + ' 種類）');
  for (const [id, x] of by.skills) {
    const s = normalizeSkill(x.obj, parts);
    const how = s.combo ? 'コンボスキル：' + s.combo.members.join('・') + ' が同じ玉の中、後の段' + s.combo.count + '回' : 'スキルターン' + s.turn + '・持っているぷに：' + ((owners.get(id) || []).join('、') || 'なし');
    console.log('\n' + id + '　' + s.name + '（' + s.kind + '・' + USES[s.use] + '）　' + how);
    for (const fx of s.effects) {
      const d = parts[fx.part];
      console.log('  部品 ' + fx.part + '（' + d.name + '）：' + Object.entries(d.params).map(([k, pd]) => pd.name + (pd.type === 'bool' ? '：' : ' ') + val(fx[k], pd)).join('、'));
    }
    console.log('  説明：' + s.desc);
  }
}

// 敵のスキルのデータベースを一覧で出す（node check.js enemy-skills）
function printEnemySkills(by) {
  const parts = by.rules.get('enemy_skill_parts').obj.parts;
  const users = new Map();
  for (const [eid, x] of by.enemies) for (const sid of x.obj.skills || []) { if (!users.has(sid)) users.set(sid, []); users.get(sid).push(eid); }
  const val = (v, pd) => (pd.type === 'rate' ? pctText(v) : pd.type === 'bool' ? (v ? 'する' : 'しない') : fmtNum(v));
  console.log('\n敵のスキルのデータベース（' + by.enemy_skills.size + ' 件。部品は rules/enemy_skill_parts.json の ' + Object.keys(parts).length + ' 種類）');
  for (const [id, x] of by.enemy_skills) {
    const s = normalizeSkill(x.obj, parts);
    console.log('\n' + id + '　' + s.name + '　使う敵：' + ((users.get(id) || []).join('、') || 'なし（設定で試す）'));
    for (const fx of s.effects) {
      const d = parts[fx.part];
      console.log('  部品 ' + fx.part + '（' + d.name + '）：' + Object.entries(d.params).map(([k, pd]) => pd.name.replace(/（.*$/, '') + (pd.type === 'bool' ? '：' : ' ') + val(fx[k], pd)).join('、'));
    }
    console.log('  説明：' + s.desc);
    if (s.memo) console.log('  メモ：' + s.memo);
  }
}

// ギミックとアイテムのデータベースを一覧で出す（node check.js gimmicks）
function printGimmicks(by) {
  const where = new Map();
  for (const [sid, x] of by.stages) for (const k of [...(x.obj.gimmicks || []).map((g) => g.gimmick), ...(x.obj.drops || [])]) { if (!where.has(k)) where.set(k, new Set()); where.get(k).add(sid); }
  const val = (v, pd) => (pd.type === 'rate' ? pctText(v) : pd.type === 'bool' ? (v ? 'する' : 'しない') : fmtNum(v));
  for (const [dir, rid, what] of [['gimmicks', 'gimmick_parts', 'ギミック'], ['items', 'item_parts', 'アイテム']]) {
    const parts = by.rules.get(rid).obj.parts;
    console.log('\n' + what + 'のデータベース（' + by[dir].size + ' 件。部品は rules/' + rid + '.json の ' + Object.keys(parts).length + ' 種類）');
    for (const [id, x] of by[dir]) {
      const s = normalizeSkill(x.obj, parts), sh = s.shape;
      const form = sh ? (sh.type === 'rect' ? '四角 ' + sh.w + '×' + sh.h : '丸 半径' + sh.r) : '残る秒数 ' + s.life + '秒';
      console.log('\n' + id + '　' + s.name + '（' + form + '）　使うステージ：' + ([...(where.get(id) || [])].join('、') || 'なし（設定で試す）'));
      for (const fx of s.effects) {
        const d = parts[fx.part], ps = Object.entries(d.params);
        console.log('  部品 ' + fx.part + '（' + d.name + '）' + (ps.length ? '：' + ps.map(([k, pd]) => pd.name.replace(/（.*$/, '') + (pd.type === 'bool' ? '：' : ' ') + val(fx[k], pd)).join('、') : ''));
      }
      console.log('  説明：' + s.desc);
    }
  }
}

function main() {
  const files = readContent();
  const { errors, warns, by } = check(files);
  for (const w of warns) console.log('注意：' + w);
  if (errors.length) { for (const e of errors) console.log('間違い：' + e); console.log('間違い ' + errors.length + ' 件'); process.exit(1); }
  const n = Object.fromEntries(DIRS.map((d) => [d, by[d].size]));
  console.log('書き方の確認：問題なし（' + files.length + ' ファイル。ぷに ' + n.punis + '、スキル ' + n.skills + '、素材 ' + n.materials + '、玉 ' + n.capsules + '、チームの形 ' + n.teams + '、敵 ' + n.enemies + '、敵のスキル ' + n.enemy_skills + '、ギミック ' + n.gimmicks + '、アイテム ' + n.items + '、顔ぶれ ' + n.lineups + '、ステージ ' + n.stages + '）');
  if (process.argv[2] === 'skills') printSkills(by);
  if (process.argv[2] === 'enemy-skills') printEnemySkills(by);
  if (process.argv[2] === 'gimmicks') printGimmicks(by);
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
module.exports = { readContent, check, format, baseStats, normalizeSkill, skillDesc, partText, DIRS, CONTENT, PAGE_PARTS, ENEMY_PAGE_PARTS, GIMMICK_PAGE_PARTS, ITEM_PAGE_PARTS, PARAM_TYPES };
