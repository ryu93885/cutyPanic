// V-6（強さの釣り合い）：V-9 の試作の戦闘のプログラムを、画面を出さずに動かし、自動の操作でたくさん対戦させる（D-74）
// V-9 のファイルそのものは変えない。読み込んだ写しに、測るための手直しを加えて開く（patchSource）。
//
// 使い方（ほかのファイルから）：
//   const { openBench } = require('./bench');
//   const bench = await openBench({ workers: 4 });
//   const rows = await bench.run([{ comp: 'c', stage: 's1', seed: 1 }, ...]);
//   await bench.close();
// 第3版（データで動く試し遊びのページ。prototypes/play/index.html）で測るとき：
//   const bench = await openBench({ src: PLAY });   // ステージの ID は s001 など。第3版には測るための入口（window.__v6）が入っているので、手直しはしない
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');

const SRC = path.join(__dirname, '..', 'v9_skills', 'index.html');
// 第3版（データで動く試し遊びのページ。D-79）
const PLAY = path.join(__dirname, '..', 'play', 'index.html');
// 人の遊び方に近い自動の操作（第7版。D-103、D-114）：集合をよく使う。第5版のステージ1を人が遊んだ記録（玉1つ＋ぷに3体。88.4秒、操作59回、
// 衝突カウント285、移動カウント62、敵の攻撃33回、受けたダメージ123%）に、操作の速さと、衝突カウント・移動カウントの増え方を合わせた（各48戦で
// 81.5秒、操作55回、衝突カウント275、移動カウント72、敵の攻撃25.8回、受けたダメージ93%）。受けるダメージは、人より約4分の1少なく出る。
// 使い方：bench.run([{ ...PEOPLE, stage, comp, seed }])。aim: 'people' の中身は、試し遊びのページの botPeople
const PEOPLE = { aim: 'people', every: 1.5, freeEvery: 0, aimNoise: 0.45, botOpts: { gatherRate: 0.4, onEnemy: 0.15, scatterRate: 0.06, power: [0.4, 1] } };
// 盤面の高さ（論理単位。幅は 600）。390×844 のスマホで V-9 を開いたときの高さ
const FIELD_H = 973;

// 外から変えられるようにする数値（V-9 では const。測るときだけ let にする）
const TUNABLE = [
  'COMBO_WAIT', 'SINGLE_WAIT', 'START_IN_BALL',
  'HEAL_RATE', 'POWER_TIME', 'POWER_MUL', 'STOP_R', 'STOP_TIME',
  'WALL_TIME', 'WALL_LIFE', 'SPIKE_TIME', 'SPIKE_MUL', 'SHOCK_R', 'SHOCK_BASE', 'SHOCK_PER', 'FREE_TIME',
  'PARADE_R', 'PARADE_DMG', 'PARADE_TIME', 'SHIELD_HITS', 'SHIELD_MUL',
  'ADV', 'DIS', 'UP_MUL', 'FAV_MUL', 'PUNI_HP',
];
// 測るときに足す数値（V-9 にはない）。START_BARE：戦闘の始めの、玉の外のぷにの待つ回数（スキルターンに掛ける数。V-9 は1）。
// BARE_HP：最初から玉の外にいるぷにの HP に掛ける数（V-9 は1）。
// STOP_HOLD：1 にすると、ストップで止まっている敵は、攻撃までの回数が減らない（V-9 は減る＝0。V-6 で試す決まり）
// POP_RETURN：0 より大きいと、玉から飛び出したぷには、その秒数がたつと元の玉に戻る（空きがあるとき。V-9 は戻らない＝0。U-42 の案）
const ADDED = ['START_BARE', 'BARE_HP', 'STOP_HOLD', 'POP_RETURN'];
// 中身を書き換えられる表（V-9 でも const の入れ物なので、中身は変えられる）
const OBJS = ['SKILLS', 'COMBOS', 'MOVE_STEPS', 'STAGES', 'COMPS', 'ENEMY_TYPES', 'ATTACKS', 'MATERIALS', 'PUNI_SIZES', 'PUNI_DEFS', 'FREQ_SCALE'];

function replaceOnce(s, from, to) {
  const i = s.indexOf(from);
  if (i < 0 || s.indexOf(from, i + 1) >= 0) throw new Error('手直しの場所が見つからないか、2つ以上ある：' + from.slice(0, 60));
  return s.slice(0, i) + to + s.slice(i + from.length);
}

// V-9 の写しに、測るための手直しを加える
function patchSource(src) {
  let s = src;
  // ① 数値を外から変えられるようにする（const → let。__v6.set で書き換える）
  s = replaceOnce(s, '  const COMBO_WAIT = 0.6, SINGLE_WAIT = 0.4, START_IN_BALL = 0.6;', '  let COMBO_WAIT = 0.6, SINGLE_WAIT = 0.4, START_IN_BALL = 0.6, START_BARE = 1, BARE_HP = 1, STOP_HOLD = 0, POP_RETURN = 0;');
  const lines = s.split('\n');
  const found = new Set(['COMBO_WAIT', 'SINGLE_WAIT', 'START_IN_BALL']);
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].startsWith('  const ')) continue;
    const names = TUNABLE.filter((n) => new RegExp('\\b' + n + ' = ').test(lines[i]));
    if (!names.length) continue;
    lines[i] = '  let ' + lines[i].slice('  const '.length);
    names.forEach((n) => found.add(n));
  }
  const missing = TUNABLE.filter((n) => !found.has(n));
  if (missing.length) throw new Error('見つからない数値：' + missing.join(', '));
  s = lines.join('\n');
  const names = TUNABLE.concat(ADDED);
  const api = '  window.__v6 = {\n'
    + '    set(k, v) { switch (k) { ' + names.map((n) => "case '" + n + "': " + n + ' = v; return true;').join(' ') + ' } return false; },\n'
    + '    get(k) { switch (k) { ' + names.map((n) => "case '" + n + "': return " + n + ';').join(' ') + ' } return undefined; },\n'
    + '    objs: { ' + OBJS.join(', ') + ' },\n'
    + '  };\n';
  s = replaceOnce(s, '  window.__cutyProto = {', api + '  window.__cutyProto = {');
  // ② 戦闘の始めの、玉の外のぷにの待つ回数（V-9 は1。START_BARE で変えられるようにする）
  s = replaceOnce(s, 'const r = Math.round(SKILLS[no].turn * (bare ? 1 : START_IN_BALL));', 'const r = Math.round(SKILLS[no].turn * (bare ? START_BARE : START_IN_BALL));');
  s = replaceOnce(s, 'hp: Math.round(PUNI_HP * (bare && fav ? FAV_MUL : 1)),', 'hp: Math.round(PUNI_HP * (bare ? BARE_HP : 1) * (bare && fav ? FAV_MUL : 1)),');
  // ⑧ ストップで止まっている敵は、攻撃までの回数が減らない（STOP_HOLD が 1 のときだけ。動いた距離と、衝突カウントの両方）
  s = replaceOnce(s, '        e.countdown -= 1;\n        e.movePulse = 0.5;', '        if (STOP_HOLD && e.stopT > 0) continue;\n        e.countdown -= 1;\n        e.movePulse = 0.5;');
  s = replaceOnce(s, '        e.countdown -= added;', '        if (STOP_HOLD && e.stopT > 0) continue;\n        e.countdown -= added;');
  // ⑨ 玉から飛び出したぷには、POP_RETURN 秒たつと元の玉に戻る（POP_RETURN が 0 より大きいときだけ。元の玉に空きがなければ、0.5秒ごとに確かめ直す）
  s = replaceOnce(s, '    const b = makeBareUnit([p]);\n    const ang = Math.atan2(dy, dx) + rand(-0.35, 0.35);',
    '    const b = makeBareUnit([p]);\n    if (POP_RETURN > 0) { b.homeId = u.cap.id; b.homeT = POP_RETURN; }\n    const ang = Math.atan2(dy, dx) + rand(-0.35, 0.35);');
  s = replaceOnce(s, '  function step(dt) {\n    state.t += dt;\n',
    '  function step(dt) {\n    state.t += dt;\n'
    + '    if (POP_RETURN > 0) for (const b of state.units) {\n'
    + '      if (b.dead || b.cap || b.merged || !b.homeId || (b.homeT -= dt) > 0) continue;\n'
    + '      const home = state.units.find((x) => !x.dead && x.cap && x.cap.id === b.homeId);\n'
    + '      if (home && home.punis.length < home.cap.capCount && sizeOf(home.punis) + b.punis[0].size <= home.cap.capSize) enterCapsule(b, home); else b.homeT = 0.5;\n'
    + '    }\n');
  // ⑦ 自動の操作のスキルの使い方：skillOk(state, action, slot) が false のときは使わない（人に近い使い方を試すため）
  s = replaceOnce(s, 'if (o.skills) for (const s of state.slots) if (Math.random() < (o.skillRate || 0.6)) fireSkill(s, false);',
    'if (o.skills) for (const s of state.slots) if (Math.random() < (o.skillRate || 0.6) && (!o.skillOk || o.skillOk(state, slotAction(s), s))) fireSkill(s, false);');
  // ③ 自動の操作：もういちど（続けて操作できる）が効いている間は、操作の間隔を freeEvery にする（人は待ち時間がなければ続けて操作するため）
  s = replaceOnce(s, '          next = state.t + every;', '          next = state.t + (state.freeT > 0 && o.freeEvery ? o.freeEvery : every);');
  // ⑤ 盤面の高さを決まった値にする（V-9 は画面の大きさで変わり、スキルのボタンの並びなどでも変わるため。測るときは、どの対戦も同じ高さにする）
  s = replaceOnce(s, 'const newH = Math.round(clamp((W * ah) / aw, MIN_H, MAX_H));', 'const newH = window.__fixedH || Math.round(clamp((W * ah) / aw, MIN_H, MAX_H));');
  // ⑥ 人に近い狙い方のぶれ（V-9 は ±0.06 ラジアン）を、対戦ごとに変えられるようにする（腕前の違いを試すため）
  s = replaceOnce(s, 'const ang = Math.atan2(ty - u.y, tx - u.x) + rand(-0.06, 0.06);', 'const an = window.__v6aim || 0.06; const ang = Math.atan2(ty - u.y, tx - u.x) + rand(-an, an);');
  // ④ 決着がついたら止める（until が true を返したら終わる。0.1秒ごとに確かめる）
  s = replaceOnce(s, '      for (let i = 0; i < steps; i++) {\n', '      for (let i = 0; i < steps; i++) {\n        if (o.until && i % 12 === 0 && o.until(state)) break;\n');
  return wrapPage(s);
}
// ページの断片（<title> から始まる）を、1つの HTML にする（公開するときに包まれるのと同じ形）
function wrapPage(s) {
  return '<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"></head><body>' + s + '</body></html>';
}
// 読み込んだページを、測れる形にする。第3版は、測るための入口（window.__v6）が初めから入っているので、包むだけ
function prepare(src) {
  return src.includes('  window.__v6 = {') ? wrapPage(src) : patchSource(src);
}

// 乱数を、決まった種（seed）から作るものに置き換える（同じ種なら同じ対戦になる）。ページの読み込みより前に動かす
function seededRandom() {
  let s = 1;
  Math.random = () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  window.__seed = (v) => { s = v >>> 0; };
}

// ページの中で動かす部分：1回の対戦を設定どおりに始めて、決着まで自動で動かし、測った値を返す
function installRunner() {
  const P = window.__cutyProto, V = window.__v6, D = P.debug;
  window.requestAnimationFrame = () => 0;   // 画面の描画を止める（測るのに要らない）
  const baseSettings = structuredClone(P.settings);
  const baseObjs = structuredClone(V.objs);
  const baseVals = {};
  for (const k of V.names || Object.keys(window.__v6names)) baseVals[k] = V.get(k);   // 第3版は、書き換えられる数値の名前をページが持っている
  const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
  // 表の中身を、もとの値に戻す（配列は入れ替える。表そのものは同じものを使う）
  function restore(target, base) {
    if (Array.isArray(target)) { target.length = 0; for (const x of structuredClone(base)) target.push(x); return; }
    for (const k of Object.keys(target)) if (!(k in base)) delete target[k];
    for (const [k, v] of Object.entries(base)) {
      if (isObj(v) && isObj(target[k])) restore(target[k], v);
      else target[k] = structuredClone(v);
    }
  }
  function merge(target, add) {
    for (const [k, v] of Object.entries(add)) {
      if (isObj(v) && isObj(target[k])) merge(target[k], v);
      else target[k] = structuredClone(v);
    }
  }
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  // スキルの使い方（use）。only：このボタン（slot の id。'G'、'P4' など）だけ使う。
  // smart：人に近い使い方。スキルの効果の部品で決める（D-96）。まわりに効く部品（ストップ、しょうげき波）は、届く敵がいるときに使う
  //   （6秒待っても届かなければ使う）。かいふくは、HP が最大の75%以下のときに使う。守り（てっぺき）は、どれかの敵の攻撃まであと6回以下の
  //   ときに使う。ほかは、溜まったらすぐ使う。部品をいくつか持つスキルは、heal → stop → burst → shield の順で、初めに見つかった部品で決める
  const WHEN = ['heal', 'stop', 'burst', 'shield'];
  function skillPolicy(use) {
    const since = new Map();
    return (st, a, slot) => {
      if (use.only && slot.id !== use.only) return false;
      if (!use.smart || a.off || !a.ready) return true;
      const sk = a.kind === 'combo' ? a.combo : V.objs.SKILLS[a.p.no], u = a.u;
      const id = sk.sid || sk.id;
      if (!since.has(slot.id) || since.get(slot.id).id !== id) since.set(slot.id, { id, t: st.t });
      const waited = st.t - since.get(slot.id).t;
      const near = (R) => st.enemies.some((e) => e.alive && Math.hypot(e.x - u.x, e.y - u.y) - e.r <= R);
      let ok = true;
      if (sk.effects) {   // スキルのデータベース（D-96。試し遊びのページの第5版から）
        const fx = WHEN.map((w) => sk.effects.find((x) => x.part === w)).find(Boolean);
        if (!fx) ok = true;
        else if (fx.part === 'heal') ok = st.teamHp <= st.teamMax * 0.75;
        else if (fx.part === 'stop') ok = near(fx.r) || waited > 6;
        else if (fx.part === 'burst') ok = near(fx.r + u.r) || waited > 6;
        else if (fx.part === 'shield') ok = st.enemies.some((e) => e.alive && e.countdown <= 6);
      }
      // 前の書き方（V-9 第2版。スキルの id が効果の名前）
      else if (id === 'heal') ok = st.teamHp <= st.teamMax * 0.75;
      else if (id === 'stop') ok = near(V.get('STOP_R')) || waited > 6;
      else if (id === 'shock') ok = near(V.get('SHOCK_R') + u.r) || waited > 6;
      else if (id === 'parade') ok = near(V.get('PARADE_R') + u.r) || waited > 6;
      else if (id === 'teppeki') ok = st.enemies.some((e) => e.alive && e.countdown <= 6);
      if (ok) since.delete(slot.id);
      return ok;
    };
  }
  window.__v6run = function battle(spec) {
    // もとの値に戻してから、この対戦の数値を入れる
    for (const k of Object.keys(baseObjs)) restore(V.objs[k], baseObjs[k]);
    for (const [k, v] of Object.entries(baseVals)) V.set(k, v);
    const prm = spec.params || {};
    for (const [k, v] of Object.entries(prm.consts || {})) if (!V.set(k, v)) throw new Error('変えられない数値：' + k);
    for (const [k, v] of Object.entries(prm.objs || {})) merge(V.objs[k], v);
    const S = P.settings;
    for (const k of Object.keys(S)) delete S[k];
    Object.assign(S, structuredClone(baseSettings), structuredClone(spec.settings || {}));
    // チームの形：COMPS の id か、その場で作る形（{ id, name, caps, bare }）
    if (spec.comp && typeof spec.comp === 'object') { V.objs.COMPS.push(structuredClone(spec.comp)); S.comp = spec.comp.id; } else if (spec.comp) S.comp = spec.comp;
    if (spec.stage) S.stage = spec.stage;
    if (spec.attrs) { S.attrs = { ...S.attrs, ...spec.attrs }; S.pending = { ...S.pending, ...spec.attrs }; }
    if (spec.plans) S.skillPlans = structuredClone(spec.plans);
    if (spec.lineup) S.lineup = structuredClone(spec.lineup);
    // slotMods：このステージ（練習なら練習の盤面）の敵、全部に足す設定（例 { attack: 'heavy' }、{ tempo: true }、{ speed: 1.25 }）
    if (spec.slotMods) {
      const slots = (spec.mode || 'stage') === 'stage' ? V.objs.STAGES.find((g) => g.id === S.stage).slots : S.lineup;
      for (const sl of slots) Object.assign(sl, structuredClone(spec.slotMods));
    }
    window.__v6aim = spec.aimNoise || 0.06;
    window.__seed(spec.seed || 1);
    P.reset(spec.mode || 'stage');
    const st = P.state;
    st.paused = true;
    const maxT = spec.maxT || 300;
    let firstUse = null, firstReady = null, end = null, downAt = null;
    const won = () => (st.win === 'boss' ? !st.enemies.some((e) => e.boss && e.alive) : st.enemies.every((e) => !e.alive));
    const until = (s) => {
      if (firstReady === null && spec.skills !== false && s.slots.some((sl) => { const a = D.slotAction(sl); return !a.off && a.ready; })) firstReady = s.t;
      if (firstUse === null && s.skillUses > 0) firstUse = s.t;
      if (s.teamHp <= 0 && downAt === null) downAt = s.t;
      if (s.teamHp <= 0 && !spec.noDefeat) end = 'over';
      else if (won()) end = 'clear';
      return end !== null;
    };
    const r = P.simulate(maxT, { bot: true, aim: spec.aim || 'human', delay: spec.delay, every: spec.every || 1.2, freeEvery: spec.freeEvery === undefined ? 0.6 : spec.freeEvery,
      skills: spec.skills !== false, skillRate: spec.skillRate || 0.6, until, skillOk: skillPolicy(spec.use || {}), ...(spec.botOpts || {}) });   // botOpts：自動の操作の細かい指定（人に近い操作 aim: 'people' の gatherRate など。第7版）
    const per = {};
    for (const x of r.skills) per[x.name] = (per[x.name] || 0) + x.n;
    const hpLeft = Math.max(0, st.teamHp);
    return {
      res: end || 'time', t: +st.t.toFixed(2), loss: Math.min(st.teamMax, st.teamMax - st.teamHp), lossRaw: st.teamMax - st.teamHp, teamMax: st.teamMax, hpLeft,
      downAt: downAt === null ? null : +downAt.toFixed(1),
      count: r.count, moveTurns: r.moveTurns, attacks: r.attacks, dodged: r.dodged || 0, attackHits: r.attackHits || 0, ops: r.ops, uses: r.skillUses, per,
      firstUse: firstUse === null ? null : +firstUse.toFixed(1), firstReady: firstReady === null ? null : +firstReady.toFixed(1),
      healed: r.healed, blocked: r.blocked, taken: r.taken === undefined ? null : r.taken, gim: r.gim || null, wallBlocks: r.wallBlocks, allyWallHits: r.allyWallHits || 0, wallLen: r.wallLen || 0, wallLens: r.wallLens || [], events: r.events,
      give: { up: r.aff.give.up, even: r.aff.give.even, down: r.aff.give.down }, take: { up: r.aff.take.up, even: r.aff.take.even, down: r.aff.take.down },
      enemyHp: sum(st.enemies.map((e) => Math.max(0, e.hp))), enemyHpMax: sum(st.enemies.map((e) => e.hpMax)), H: P.H,
      diag: st.diag,   // 調べもの用（o.patch で state.diag に書いたもの。ふつうはない）
    };
  };
}

// workers 個のページを開き、対戦の一覧を手分けして回す
async function openBench(opts) {
  const o = opts || {};
  const workers = o.workers || Math.max(1, Math.min(4, os.cpus().length));
  // o.patch：調べもの用に、さらに書きかえる関数（ふつうは使わない）
  // o.src：測るページ（ふつうは V-9 第2版。第3版は PLAY）
  const html = (o.patch || ((h) => h))(prepare(fs.readFileSync(o.src || SRC, 'utf8')));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuty-v6-'));
  const file = path.join(dir, 'page.html');
  fs.writeFileSync(file, html);
  const browser = await chromium.launch(o.executablePath ? { executablePath: o.executablePath } : {});
  const pages = [];
  const names = Object.fromEntries(TUNABLE.concat(ADDED).map((n) => [n, 1]));
  const fieldH = o.fieldH || FIELD_H;
  for (let i = 0; i < workers; i++) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await page.addInitScript(seededRandom);
    await page.addInitScript(([n, h]) => { window.__v6names = n; window.__fixedH = h; }, [names, fieldH]);
    await page.goto('file://' + file);
    await page.waitForFunction(() => window.__cutyProto && window.__cutyProto.state);
    await page.evaluate(installRunner);
    pages.push({ page, errors });
  }
  // 対戦の一覧（specs）を回して、同じ順番で結果を返す。onDone(済んだ数, 全部の数) で進み具合を知らせる
  async function run(specs, onDone) {
    const out = new Array(specs.length);
    let next = 0, done = 0;
    await Promise.all(pages.map(async (w) => {
      for (;;) {
        const i = next++;
        if (i >= specs.length) return;
        try {
          out[i] = await w.page.evaluate((spec) => window.__v6run(spec), specs[i]);
        } catch (e) {
          throw new Error('対戦 ' + i + ' で止まった：' + e.message + (w.errors.length ? ' / ' + w.errors.join(' / ') : ''));
        }
        done += 1;
        if (onDone) onDone(done, specs.length);
      }
    }));
    return out;
  }
  async function close() { await browser.close(); fs.rmSync(dir, { recursive: true, force: true }); }
  return { run, close, workers };
}

// データ（content/）のスキルを、試し遊びのページの SKILLS と同じ形で、ぷにの番号ごとに返す（D-96）。
// ぷにのスキルを別のスキルに入れ替えて測るときに使う（例 params.objs = { SKILLS: { 1: contentSkills()[2] } } で、ぷに1がパワーアップを持つ）
function contentSkills() {
  const { readContent, normalizeSkill } = require('../play/check.js');
  const files = readContent();
  const get = (dir) => files.filter((f) => f.dir === dir && f.obj).map((f) => f.obj);
  const parts = get('rules').find((r) => r.id === 'skill_parts').parts;
  const byId = Object.fromEntries(get('skills').map((x) => [x.id, normalizeSkill(x, parts)]));
  const out = {};
  for (const d of get('punis')) {
    const x = byId[d.skill];
    out[Number(String(d.id).slice(1))] = { id: x.id, sid: x.id, name: x.name, kind: x.kind, use: x.use, effects: x.effects, desc: x.desc, turn: x.turn };
  }
  return out;
}

module.exports = { openBench, patchSource, prepare, wrapPage, contentSkills, TUNABLE, ADDED, OBJS, FIELD_H, SRC, PLAY, PEOPLE };
