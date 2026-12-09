// データ（リポジトリ直下の content/）を確かめて、試し遊びのページ（index.html）に入れる（docs/content_system.md の 6-1）
//   node build.js          … 確かめたうえで、index.html の <script id="cuty-content"> の中身を書き換える
//   node build.js --check  … 書き換えずに、ページの中身が content/ と同じかだけを確かめる（違えば止まる）
// 確かめ方は check.js と同じ。間違いがあれば、場所と理由を出して止まり、ページは書き換えない
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { readContent, check, normalizeSkill } = require('./check.js');
const { readEffect } = require('./effects.js');

const PAGE = path.join(__dirname, 'index.html');
const ART = path.join(__dirname, '..', '..', 'art');
const OPEN = '<script id="cuty-content" type="application/json">';
const CLOSE = '</script>';

// ページに入れる形：きまりは種類ごとに1つ、それ以外は一覧。顔ぶれは order の順、ほかは ID の順
// スキルは、省いた数値を部品の初めの値で埋め、説明の文を部品から作って入れる（D-96。check.js の normalizeSkill）。
// 敵のスキル（攻撃の仕方。D-100）も同じように、敵のスキルの部品（enemy_skill_parts.json）で埋めて入れる。
// ギミックとアイテム（D-108、D-113）も同じように、それぞれの部品（gimmick_parts.json、item_parts.json）で埋めて入れる
function bundle(by) {
  const list = (dir) => [...by[dir].values()].map((x) => x.obj).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const rule = (id) => by.rules.get(id).obj;
  const parts = rule('skill_parts').parts, eparts = rule('enemy_skill_parts').parts, gparts = rule('gimmick_parts').parts, iparts = rule('item_parts').parts;
  const b = {
    format: 1,
    rules: { battle: rule('battle'), stats: rule('stats'), bodies: rule('bodies'), skillParts: rule('skill_parts'), enemySkillParts: rule('enemy_skill_parts'), gimmickParts: rule('gimmick_parts'), itemParts: rule('item_parts'), looks: rule('looks') },
    punis: list('punis'),
    skills: list('skills').map((x) => normalizeSkill(x, parts)),
    materials: list('materials'),
    capsules: list('capsules'),
    teams: list('teams'),
    enemies: list('enemies'),
    enemySkills: list('enemy_skills').map((x) => normalizeSkill(x, eparts)),
    gimmicks: list('gimmicks').map((x) => normalizeSkill(x, gparts)),
    items: list('items').map((x) => normalizeSkill(x, iparts)),
    lineups: list('lineups').sort((a, b) => a.order - b.order),
    stages: list('stages'),
  };
  // 絵（D-109）：データに書いた絵の、ページ用の小さい版（art/web/ の .webp）を、場所ごとに data URL にして入れる
  const L = b.rules.looks, paths = new Set();
  for (const p of [...Object.values(L.elements || {}), ...Object.values(L.defaultArt || {}), ...[...b.enemies, ...b.punis].map((x) => (x.look || {}).art)]) if (typeof p === 'string') paths.add(p);
  // エフェクト（第10版。D-132）：looks.json の effects の Effekseer のファイルを読み、ノードごとの設定にして入れる（effects.js）。
  // radius・length は、ゲームの中の大きさの合わせ方。使う絵は、ほかの絵と同じく、ページ用の版を b.art に入れる
  b.effects = {};
  for (const k of Object.keys(L.effects || {}).sort()) {
    const d = L.effects[k], r = readEffect(ART, d.file, d.skip);
    b.effects[k] = { file: d.file, radius: d.radius || 0, length: d.length || 0, nodes: r.nodes };
    for (const t of r.textures) paths.add(t);
  }
  b.art = Object.fromEntries([...paths].sort().map((p) => [p, 'data:image/webp;base64,' + fs.readFileSync(path.join(ART, 'web', p.replace(/\.png$/, '.webp'))).toString('base64')]));
  // データの版：中身から作る7文字（中身が同じなら同じ版。結果をコピーしたときに、どのデータで遊んだかがわかる）
  const version = crypto.createHash('sha1').update(JSON.stringify(b)).digest('hex').slice(0, 7);
  return Object.assign({ format: 1, version }, b);
}

// ページの中に書く文字。1件ずつ1行にする（index.html の変わったところが、git で見やすいように）。
// 「<」は < に置きかえる（</script> などで、ページの書き方が崩れないように）
function serialize(b) {
  const lines = ['{'];
  const keys = Object.keys(b);
  keys.forEach((k, i) => {
    const v = b[k], comma = i < keys.length - 1 ? ',' : '';
    if (Array.isArray(v)) {
      lines.push(JSON.stringify(k) + ': [');
      v.forEach((x, j) => lines.push(JSON.stringify(x) + (j < v.length - 1 ? ',' : '')));
      lines.push(']' + comma);
    } else if (v && typeof v === 'object') {
      lines.push(JSON.stringify(k) + ': {');
      const ks = Object.keys(v);
      ks.forEach((kk, j) => lines.push(JSON.stringify(kk) + ': ' + JSON.stringify(v[kk]) + (j < ks.length - 1 ? ',' : '')));
      lines.push('}' + comma);
    } else lines.push(JSON.stringify(k) + ': ' + JSON.stringify(v) + comma);
  });
  lines.push('}');
  return lines.join('\n').replace(/</g, '\\u003c');
}

function main() {
  const files = readContent();
  const { errors, warns, by } = check(files);
  for (const w of warns) console.log('注意：' + w);
  if (errors.length) {
    for (const e of errors) console.log('間違い：' + e);
    console.log('間違い ' + errors.length + ' 件。ページは書き換えていません');
    process.exit(1);
  }
  const b = bundle(by), text = serialize(b);
  JSON.parse(text);   // 念のため、読み戻せるかを確かめる
  const page = fs.readFileSync(PAGE, 'utf8');
  const i = page.indexOf(OPEN);
  if (i < 0 || page.indexOf(OPEN, i + 1) >= 0) { console.log('index.html に ' + OPEN + ' が1つだけあるはずです'); process.exit(1); }
  const j = page.indexOf(CLOSE, i + OPEN.length);
  const next = page.slice(0, i + OPEN.length) + '\n' + text + '\n' + page.slice(j);
  const summary = '（データの版 ' + b.version + '。ぷに ' + b.punis.length + '、スキル ' + b.skills.length + '、素材 ' + b.materials.length + '、玉 ' + b.capsules.length + '、チームの形 ' + b.teams.length
    + '、敵 ' + b.enemies.length + '、敵のスキル ' + b.enemySkills.length + '、ギミック ' + b.gimmicks.length + '、アイテム ' + b.items.length + '、顔ぶれ ' + b.lineups.length + '、ステージ ' + b.stages.length + '、エフェクト ' + Object.keys(b.effects).length + '）';
  if (process.argv.includes('--check')) {
    if (next !== page) { console.log('ページの中身が content/ と違います。node build.js を実行してください' + summary); process.exit(1); }
    console.log('ページの中身は content/ と同じです' + summary);
    return;
  }
  if (next === page) { console.log('変わったところはありません' + summary); return; }
  fs.writeFileSync(PAGE, next);
  console.log('index.html にデータを入れました' + summary);
}

if (require.main === module) main();
module.exports = { bundle, serialize };
