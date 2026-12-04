// V-6：results/ の結果から、結果のページ report.html を作る
//   node report.js
// ページは claude.ai のアーティファクトとして公開する形（<title> から書き始める。doctype などは公開のときに足される）。
// ブラウザでそのまま開いても読める
'use strict';
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, 'results');
const load = (n) => JSON.parse(fs.readFileSync(path.join(DIR, n + '.json'), 'utf8'));
const R = { forms: load('forms'), skills: load('skills'), tune: load('tune'), aff: load('affinity'), knobs: load('knobs'), bot: load('bot'), freq: load('freq'), combo: load('combo') };
const { CHANGES, KEEP } = R.forms.values;

const STAGES = ['s1', 's2', 's3'];
const COMPS = ['a', 'b', 'c', 'd', 'e'];
const COMP_NAME = { a: '玉3つ＋ぷに1体', b: '玉2つ＋ぷに2体', c: '玉1つ＋ぷに3体', d: 'ぷにだけ4体', e: '玉2つ＋ぷに2体（コンボなし）' };
const ST_NAME = { s1: 'ステージ1', s2: 'ステージ2', s3: 'ステージ3' };
const SK = [
  { id: 'heal', name: 'かいふく', key: 'ball-1', base: 'none-c' }, { id: 'power', name: 'パワーアップ', key: 'ball-2', base: 'none-c' },
  { id: 'stop', name: 'ストップ', key: 'ball-3', base: 'none-c' }, { id: 'wall', name: 'かべづくり', key: 'ball-4', base: 'none-c', skip: true },
  { id: 'spike', name: 'トゲトゲ', key: 'ball-5', base: 'none-c' }, { id: 'shock', name: 'しょうげき', key: 'ball-6', base: 'none-c' },
  { id: 'again', name: 'もういちど', key: 'ball-7', base: 'none-c', skip: true },
  { id: 'parade', name: 'ぷにパレード', key: 'parade', base: 'none-c' }, { id: 'teppeki', name: 'てっぺき', key: 'teppeki', base: 'none-t' },
];
const SK_NAME = Object.fromEntries(SK.map((s) => [s.id, s.name]));
const ATTR = [{ id: 'ob', name: 'おばか' }, { id: 'mm', name: 'まんまる' }, { id: 'tn', name: '短足' }];

// ---- 計算 ----
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const f0 = (v) => (v === null || v === undefined || Number.isNaN(v) ? '—' : String(Math.round(v)));
const f1 = (v) => (v === null || v === undefined || Number.isNaN(v) ? '—' : (Math.round(v * 10) / 10).toFixed(1));
const sg = (v, d = 0) => (Math.round(v * 10 ** d) === 0 ? '±0' : (v > 0 ? '+' : '−') + Math.abs(v).toFixed(d));
const jst = (iso) => { const d = new Date(Date.parse(iso) + 9 * 3600e3); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); };
const DATE = jst(R.forms.date);
const BATTLES = Object.values(R).reduce((a, r) => a + r.battles, 0);
const MINUTES = Math.round(Object.values(R).reduce((a, r) => a + r.seconds, 0) / 60);

// チームの形（目標①、③）
function formStats(set) {
  const out = {};
  for (const st of STAGES) {
    const rows = COMPS.map((c) => ({ comp: c, ...R.forms.data[set + '|' + st + '|' + c] }));
    const mT = mean(rows.map((r) => r.tAll)), mL = mean(rows.map((r) => r.lossRawPct));
    out[st] = { mT, mL, rows: rows.map((r) => ({ comp: r.comp, n: r.n, t: r.tAll, l: r.lossRawPct, dT: (100 * (r.tAll - mT)) / mT, dL: (100 * (r.lossRawPct - mL)) / mL, fr: r.firstReady, nr: r.noReady, uses: r.uses, down: r.down, hp: r.teamMax })) };
  }
  const all = STAGES.flatMap((st) => out[st].rows);
  out.maxT = Math.max(...all.map((r) => Math.abs(r.dT)));
  out.maxL = Math.max(...all.map((r) => Math.abs(r.dL)));
  const s1 = out.s1.rows;
  out.s1T = mean(s1.map((r) => r.t));
  // 最初のスキルまでの時間は、使えるようになった対戦の数で重みをつけた平均
  const w = s1.map((r) => r.n * (1 - r.nr / 100));
  out.s1FR = w.reduce((a, x) => a + x, 0) ? s1.reduce((a, r, i) => a + (r.fr || 0) * w[i], 0) / w.reduce((a, x) => a + x, 0) : null;
  out.s1NR = mean(s1.map((r) => r.nr));
  out.s1U = mean(s1.map((r) => r.uses));
  return out;
}
// スキルの効き目：スキルを使わない対戦と比べて、クリアまでの時間が何%短くなったか＋受けたダメージが何%減ったか（ステージ1〜3 の平均）
function score(src, set, key, base) {
  const per = STAGES.map((st) => {
    const b = src.data[(set ? set + '|' : '') + st + '|' + base], x = src.data[(set ? set + '|' : '') + st + '|' + key];
    const dT = (100 * (b.tAll - x.tAll)) / b.tAll, dL = (100 * (b.lossRaw - x.lossRaw)) / b.lossRaw;
    return { st, dT, dL, e: dT + dL, uses: x.uses };
  });
  return { per, e: mean(per.map((p) => p.e)), uses: mean(per.map((p) => p.uses)) };
}
function skillStats(set) {
  const sc = Object.fromEntries(SK.map((s) => [s.id, score(R.skills, set, s.key, s.base)]));
  const m = SK.filter((s) => !s.skip);
  const avg = mean(m.map((s) => sc[s.id].e));
  const dev = Object.fromEntries(SK.map((s) => [s.id, (100 * (sc[s.id].e - avg)) / avg]));
  return { sc, avg, dev, maxDev: Math.max(...m.map((s) => Math.abs(dev[s.id]))) };
}
// 相性：有利な属性と不利な属性で、クリアまでの時間がどれだけ違うか
function affStats(set) {
  const out = {};
  for (const st of STAGES) for (const comp of ['c', 'd']) {
    const t = Object.fromEntries(['fav', 'ob', 'mm', 'tn'].map((a) => [a, R.aff.data[set + '|' + st + '|' + comp + '|' + a].tAll]));
    const l = Object.fromEntries(['fav', 'ob', 'mm', 'tn'].map((a) => [a, R.aff.data[set + '|' + st + '|' + comp + '|' + a].lossRaw]));
    const ts = ATTR.map((a) => t[a.id]);
    const best = ATTR[ts.indexOf(Math.min(...ts))].id, worst = ATTR[ts.indexOf(Math.max(...ts))].id;
    out[st + comp] = { t, l, best, worst, gap: (100 * (t[worst] - t[best])) / t[worst] };
  }
  out.s1min = Math.min(out.s1c.gap, out.s1d.gap);
  return out;
}
const F = { CUR: formStats('CUR'), REC: formStats('REC') };
const S = { CUR: skillStats('CUR'), REC: skillStats('REC') };
const A = { CUR: affStats('CUR'), REC: affStats('REC') };
const niceUp = (v, step) => Math.ceil(v / step) * step;

const GOALS = [
  { no: '①', name: 'チームの形：クリアまでの時間', cond: '5つの形のずれが、平均の±20%以内', cur: F.CUR.maxT, rec: F.REC.maxT, zone: [0, 20], unit: '%', fmt: (v) => '最大 ' + f0(v) + '%' },
  { no: '①', name: 'チームの形：受けたダメージ', cond: 'チームの HP に対する割合で、同じく±20%以内', cur: F.CUR.maxL, rec: F.REC.maxL, zone: [0, 20], unit: '%', fmt: (v) => '最大 ' + f0(v) + '%' },
  { no: '②', name: 'スキルの効き目', cond: '測れる7つのずれが、平均の±30%以内', cur: S.CUR.maxDev, rec: S.REC.maxDev, zone: [0, 30], unit: '%', fmt: (v) => '最大 ' + f0(v) + '%' },
  { no: '③', name: 'ステージ1の長さ', cond: '60〜90秒でクリアできる', cur: F.CUR.s1T, rec: F.REC.s1T, zone: [60, 90], axis: [0, 120], tick: 30, unit: '秒', fmt: (v) => f0(v) + '秒' },
  { no: '③', name: '最初のスキルまで', cond: '平均20秒以内に使える', cur: F.CUR.s1FR, rec: F.REC.s1FR, zone: [0, 20], axis: [0, 40], tick: 10, unit: '秒', fmt: (v) => f0(v) + '秒',
    curNote: F.CUR.s1NR >= 1 ? f0(F.CUR.s1NR) + '%の戦闘は、使える前に決着' : '', recNote: F.REC.s1NR >= 1 ? f0(F.REC.s1NR) + '%の戦闘は、使える前に決着' : '' },
  { no: '③', name: 'スキルを使う回数', cond: '1回の戦闘で3〜6回', cur: F.CUR.s1U, rec: F.REC.s1U, zone: [3, 6], axis: [0, 8], tick: 2, unit: '回', fmt: (v) => f1(v) + '回' },
  { no: '④', name: '相性', cond: '有利な属性のほうが、2割以上早くクリア（ステージ1）', cur: A.CUR.s1min, rec: A.REC.s1min, zone: [20, 50], axis: [0, 50], tick: 10, unit: '%', fmt: (v) => f0(v) + '%早い' },
];
for (const g of GOALS) {
  if (!g.axis) { const hi = niceUp(Math.max(g.cur, g.rec, g.zone[1]) * 1.12, 10); g.axis = [0, hi]; g.tick = hi > 100 ? 50 : hi > 50 ? 20 : 10; }
  g.ok = g.rec >= g.zone[0] && g.rec <= g.zone[1];
}
const OKN = GOALS.filter((g) => g.ok).length;

// ---- 部品 ----
const P = (v, a, b) => Math.max(0, Math.min(100, (100 * (v - a)) / (b - a)));
const pct = (v) => v.toFixed(2) + '%';
function ticks(a, b, step, unit) {
  const out = [];
  for (let v = a; v <= b + 1e-9; v += step) out.push(v);
  return '<div class="ticks" aria-hidden="true">' + out.map((v, i) => `<span style="left:${pct(P(v, a, b))}"${i === 0 ? ' class="first"' : i === out.length - 1 && Math.abs(v - b) < 1e-9 ? ' class="last"' : ''}>${v}${i === out.length - 1 ? esc(unit) : ''}</span>`).join('') + '</div>';
}
const dot = (cls, x, tip, inner) => `<span class="pt ${cls}" style="left:${pct(x)}" tabindex="0" data-tip="${esc(tip)}">${inner || ''}</span>`;
const zoneDiv = (a, b, lo, hi) => `<div class="zone" style="left:${pct(P(lo, a, b))};width:${pct(P(hi, a, b) - P(lo, a, b))}"></div>`;
const link = (x1, x2) => `<div class="link" style="left:${pct(Math.min(x1, x2))};width:${pct(Math.abs(x2 - x1))}"></div>`;
// stack の表は、せまい画面で1行を縦に並べる。セルの中身を1つの要素にまとめて、見出しの右に並ぶようにする
const table = (head, rows, cls) => { const st = /\bstack\b/.test(cls || ''); return `<div class="scroll"><table class="${cls || ''}"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td data-l="${esc(String(head[i]).replace(/<[^>]+>/g, ''))}">${st ? '<span>' + c + '</span>' : c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`; };
const details = (label, body) => `<details><summary>${esc(label)}</summary>${body}</details>`;

// ---- 目標ごとの結果（いちばん上の図） ----
function goalRow(g) {
  const [a, b] = g.axis, xc = P(g.cur, a, b), xr = P(g.rec, a, b);
  return `<div class="goal">
  <div class="g-name"><span class="g-no">${g.no}</span><span><b>${esc(g.name)}</b><small>${esc(g.cond)}</small></span></div>
  <div class="trk" role="img" aria-label="${esc('今 ' + g.fmt(g.cur) + '、おすすめ ' + g.fmt(g.rec) + '、目標 ' + g.zone[0] + '〜' + g.zone[1] + g.unit)}">${zoneDiv(a, b, g.zone[0], g.zone[1])}${link(xc, xr)}${dot('cur', xc, '今：' + g.fmt(g.cur))}${dot('rec', xr, 'おすすめ：' + g.fmt(g.rec))}${ticks(a, b, g.tick, g.unit)}</div>
  <div class="g-val"><span class="v-cur">今 ${esc(g.fmt(g.cur))}${g.curNote ? `<small>${esc(g.curNote)}</small>` : ''}</span><span class="v-rec">おすすめ <b>${esc(g.fmt(g.rec))}</b>${g.recNote ? `<small>${esc(g.recNote)}</small>` : ''}</span></div>
  <div class="verdict ${g.ok ? 'ok' : 'ng'}">${g.ok ? '<i aria-hidden="true">✓</i>入った' : '<i aria-hidden="true">✕</i>入らない'}</div>
</div>`;
}

// ---- 変える数値 ----
const DIR_LABEL = { up: '強く・多く', down: '弱く・少なく' };
function changesTable() {
  const rows = CHANGES.map((c) => [
    `<b>${esc(c.name)}</b>${c.rule ? '<span class="chip rule">新しい決まり</span>' : ''}`,
    esc(c.cur),
    `<span class="chip ${c.dir}">${DIR_LABEL[c.dir]}</span> <b>${esc(c.rec)}</b>`,
    esc(c.goal),
    esc(c.why),
  ]);
  return table(['変えるもの', '今（V-9 第2版）', 'おすすめ', '目標', '理由'], rows, 'stack changes');
}

// ---- 操作の速さ ----
function botData() {
  const every = [1.2, 1.6, 2, 2.5, 3];
  const line = (set, n) => every.map((e) => { const v = R.bot.data[set + '|' + e + '|' + n]; return { e, t: v.tAll, l: v.lossRawPct, u: v.uses, fr: v.firstReady, cps: v.cps }; });
  return { every, REC: line('REC', 0.06), CUR: line('CUR', 0.06), REC2: line('REC', 0.15), CUR2: line('CUR', 0.15) };
}
const BOT = botData();
function botTable() {
  const rows = BOT.every.map((e, i) => [e + '秒', f0(BOT.CUR[i].t) + '秒', f0(BOT.REC[i].t) + '秒', f0(BOT.REC2[i].t) + '秒', f1(BOT.REC[i].u) + '回', f1(BOT.REC[i].cps)]);
  return table(['操作の間隔', '今', 'おすすめ', 'おすすめ（狙いのぶれ 大）', '使った回数（おすすめ）', '1秒あたりの衝突カウント'], rows, 'num');
}
// おすすめの数値で、ステージ1が60〜90秒に入る操作の間隔（測った点のあいだを直線でつないで読む）
function everyAt(pts, y) {
  for (let i = 1; i < pts.length; i++) { const p = pts[i - 1], q = pts[i]; if ((p.t - y) * (q.t - y) <= 0 && p.t !== q.t) return p.e + ((y - p.t) / (q.t - p.t)) * (q.e - p.e); }
  return null;
}
const BAND = (() => { const lo = everyAt(BOT.REC, 60), hi = everyAt(BOT.REC, 90); return lo !== null && hi !== null ? [lo, hi] : null; })();
const AT2 = BOT.REC.find((p) => p.e === 2);   // 人の操作が2秒ごとのとき

// ---- チームの形 ----
function formsChart(set, metric, title) {
  const a = -30, b = 30;
  const rows = COMPS.map((c) => {
    const pts = STAGES.map((st, i) => { const r = F[set][st].rows.find((x) => x.comp === c); return dot('rec lane' + i, P(Math.max(a, Math.min(b, r[metric])), a, b), ST_NAME[st] + '：' + sg(r[metric]) + '%（' + (metric === 'dT' ? f0(r.t) + '秒' : f0(r.l) + '%') + '）', String(i + 1)); }).join('');
    return `<div class="frow"><div class="f-name"><b>形 ${c}</b><small>${esc(COMP_NAME[c])}</small></div><div class="trk tall" role="img" aria-label="${esc('形 ' + c + ' の ' + title)}">${zoneDiv(a, b, -20, 20)}<div class="mid" style="left:50%"></div>${pts}</div></div>`;
  }).join('');
  return `<div class="fpanel"><h3>${esc(title)}</h3>${rows}<div class="frow axis"><div></div><div class="trk bare">${ticksSigned(a, b, 10)}</div></div></div>`;
}
function ticksSigned(a, b, step) {
  const out = [];
  for (let v = a; v <= b + 1e-9; v += step) out.push(v);
  return '<div class="ticks" aria-hidden="true">' + out.map((v, i) => `<span style="left:${pct(P(v, a, b))}"${i === 0 ? ' class="first"' : i === out.length - 1 ? ' class="last"' : ''}>${v === 0 ? '平均' : sg(v) + '%'}</span>`).join('') + '</div>';
}
function formsTable() {
  const rows = [];
  for (const st of STAGES) for (const c of COMPS) {
    const cu = F.CUR[st].rows.find((x) => x.comp === c), re = F.REC[st].rows.find((x) => x.comp === c);
    rows.push([ST_NAME[st], '形 ' + c, f0(cu.t) + '秒', f0(re.t) + '秒（' + sg(re.dT) + '%）', f0(cu.l) + '%', f0(re.l) + '%（' + sg(re.dL) + '%）', f0(re.hp), re.fr === null ? '—' : f0(re.fr) + '秒', f1(re.uses) + '回']);
  }
  return table(['ステージ', '形', '時間（今）', '時間（おすすめ）', 'ダメージ（今）', 'ダメージ（おすすめ）', 'チームの HP', '最初のスキル', '使った回数'], rows, 'num');
}

// ---- スキル ----
function skillsChart() {
  const vals = SK.flatMap((s) => [S.CUR.sc[s.id].e, S.REC.sc[s.id].e]);
  const a = Math.min(-10, Math.floor(Math.min(...vals) / 10) * 10), b = niceUp(Math.max(...vals) * 1.08, 10);
  const lo = S.REC.avg * 0.7, hi = S.REC.avg * 1.3;
  const rows = SK.map((s) => {
    const c = S.CUR.sc[s.id], r = S.REC.sc[s.id], xc = P(c.e, a, b), xr = P(r.e, a, b);
    const ok = s.skip ? null : r.e >= lo && r.e <= hi;
    return `<div class="srow${s.skip ? ' skip' : ''}"><div class="s-name"><b>${esc(s.name)}</b>${s.skip ? '<small>自動の操作では測れない</small>' : ''}</div>
      <div class="trk" role="img" aria-label="${esc(s.name + '：今 ' + f0(c.e) + '、おすすめ ' + f0(r.e))}">${zoneDiv(a, b, lo, hi)}<div class="mid" style="left:${pct(P(S.REC.avg, a, b))}"></div>${link(xc, xr)}${dot('cur', xc, s.name + '（今）：' + f0(c.e) + '、1回の戦闘で' + f1(c.uses) + '回')}${dot('rec', xr, s.name + '（おすすめ）：' + f0(r.e) + '、1回の戦闘で' + f1(r.uses) + '回')}</div>
      <div class="s-val"><b>${f0(r.e)}</b><small>${s.skip ? '参考' : (ok ? '' : '範囲の外　') + sg(S.REC.dev[s.id]) + '%'}</small></div></div>`;
  }).join('');
  return `<div class="skills">${rows}<div class="srow axis"><div></div><div class="trk bare">${ticks(a, b, 10, '')}</div><div></div></div></div>`;
}
function skillsTable() {
  const rows = SK.map((s) => {
    const c = S.CUR.sc[s.id], r = S.REC.sc[s.id];
    return [esc(s.name) + (s.skip ? '（参考）' : ''), f0(c.e), f1(c.uses) + '回', '<b>' + f0(r.e) + '</b>', ...r.per.map((p) => f0(p.e) + '<small>（時間' + sg(p.dT) + '・ダメージ' + sg(p.dL) + '）</small>'), f1(r.uses) + '回'];
  });
  return table(['スキル', '今', '使った回数（今）', 'おすすめ', 'ステージ1', 'ステージ2', 'ステージ3', '使った回数'], rows, 'num');
}
function tuneTable() {
  const byId = {};
  for (const lb of R.tune.labels) { const sc = score(R.tune, '', lb.key, lb.base); (byId[lb.skill] = byId[lb.skill] || []).push({ ...lb, e: sc.e, uses: sc.uses }); }
  const avg = S.REC.avg;
  const rows = [];
  for (const [id, list] of Object.entries(byId)) list.forEach((v, i) => rows.push([i === 0 ? '<b>' + esc(SK_NAME[id]) + '</b>' : '', esc(v.label) + (v.cur ? '<span class="chip cur">今</span>' : '') + (v.rec ? '<span class="chip rec">おすすめ</span>' : ''), f0(v.e), sg((100 * (v.e - avg)) / avg) + '%', f1(v.uses) + '回']));
  return table(['スキル', '数値', '効き目', '平均（' + f0(avg) + '）との差', '使った回数'], rows, 'num tune');
}
function bareTable() {
  const rows = SK.filter((s) => s.key.startsWith('ball-')).map((s) => {
    const no = s.key.split('-')[1], r = score(R.skills, 'REC', 'bare-' + no, 'none-c');
    return [esc(s.name), f0(r.e), f1(r.uses) + '回'];
  });
  return table(['スキル', '効き目', '使った回数'], rows, 'num');
}
const COMBO_N = (() => {
  const u = (set, key, nm) => mean(STAGES.map((st) => R.skills.data[set + '|' + st + '|' + key].per[nm] || 0));
  return { paradeOff: u('REC', 'parade', 'ぷにパレード'), paradeNormal: u('REC', 'parade-normal', 'ぷにパレード'), tepOff: u('REC', 'teppeki-iron', 'てっぺき'), tepNormal: u('REC', 'teppeki-normal', 'てっぺき'), tepFair: u('REC', 'teppeki', 'てっぺき') };
})();
// 中身の変化とコンボスキルの案（U-42。combo の実験。中身の変化は「ふつう」、ステージ1〜3 の平均）
const CB = (() => {
  const D = R.combo.data;
  const u = (k, nm) => mean(STAGES.map((st) => D[k + '|' + st].per[nm] || 0));
  const t = (k) => mean(STAGES.map((st) => D[k + '|' + st].tAll));
  const sc = (k) => mean(STAGES.map((st) => { const b = D['off|none|' + st], x = D[k + '|' + st]; return (100 * (b.tAll - x.tAll)) / b.tAll + (100 * (b.lossRaw - x.lossRaw)) / b.lossRaw; }));
  const lab = Object.fromEntries(R.combo.labels.map((l) => [l.id, l.label]));
  const p = Object.fromEntries(['now', 'brk', 'return', 'count2', 'both'].map((id) => [id, u(id + '|parade', 'ぷにパレード')]));
  const tep = { now: u('now|teppeki', 'てっぺき'), return: u('return|teppeki', 'てっぺき') };
  const dt = (id) => (100 * (t(id + '|none') - t('now|none'))) / t('now|none');
  return { lab, p, tep, dt: { brk: dt('brk'), return: dt('return') }, s5: sc('off|parade5'), s2: sc('off|parade2') };
})();
function comboTable() {
  const n2 = (v) => v.toFixed(2) + '回';
  const rows = [
    ['中身の変化なし（参考）', n2(COMBO_N.paradeOff), n2(COMBO_N.tepOff), '—'],
    ['今のまま', n2(CB.p.now), n2(CB.tep.now), '基準'],
    [esc(CB.lab.brk), n2(CB.p.brk), '—', sg(CB.dt.brk) + '%'],
    [esc(CB.lab.return), n2(CB.p.return), n2(CB.tep.return), sg(CB.dt.return) + '%'],
    [esc(CB.lab.count2), n2(CB.p.count2), '—', '—'],
    ['<b>' + esc(CB.lab.both) + '</b>', '<b>' + n2(CB.p.both) + '</b>', n2(CB.tep.return), sg(CB.dt.return) + '%'],
  ];
  return table(['案', 'ぷにパレード', 'てっぺき（鉄の玉）', 'クリアまでの時間'], rows, 'num combo');
}

// ---- 相性 ----
function affChart() {
  const vals = [];
  for (const k of ['s1c', 's1d', 's2c', 's2d', 's3c', 's3d']) for (const at of ['fav', 'ob', 'mm', 'tn']) vals.push(A.REC[k].t[at]);
  const a = Math.floor((Math.min(...vals) - 4) / 10) * 10, b = Math.ceil((Math.max(...vals) + 4) / 10) * 10;
  const rows = STAGES.map((st) => {
    const sub = ['c', 'd'].map((c) => {
      const s = A.REC[st + c];
      const pts = ATTR.map((at) => dot('attr ' + at.id, P(s.t[at.id], a, b), at.name + '：' + f0(s.t[at.id]) + '秒')).join('') + dot('fav', P(s.t.fav, a, b), '得意な属性のまま：' + f0(s.t.fav) + '秒');
      return `<div class="arow"><div class="a-name">${c === 'c' ? '<b>' + ST_NAME[st] + '</b>' : ''}<small>形 ${c}</small></div><div class="trk" role="img" aria-label="${esc(ST_NAME[st] + ' 形 ' + c)}">${pts}</div><div class="a-val">${st === 's2' ? '<small>敵の属性がまざる</small>' : '<b>' + f0(s.gap) + '%</b><small>早い</small>'}</div></div>`;
    }).join('');
    return sub;
  }).join('');
  return `<div class="aff">${rows}<div class="arow axis"><div></div><div class="trk bare">${ticks(a, b, 10, '秒')}</div><div></div></div></div>`;
}
function affTable() {
  const rows = [];
  for (const st of STAGES) for (const c of ['c', 'd']) {
    const s = A.REC[st + c], cu = A.CUR[st + c];
    rows.push([ST_NAME[st], '形 ' + c, ...['fav', 'ob', 'mm', 'tn'].map((at) => f0(s.t[at]) + '秒'), f0(s.gap) + '%', f0(cu.gap) + '%']);
  }
  return table(['ステージ', '形', '得意な属性のまま', 'おばか', 'まんまる', '短足', '早さの差（おすすめ）', '早さの差（今）'], rows, 'num');
}

// ---- 中身の変化 ----
const FQ = ['off', 'low', 'normal', 'high'], FQ_NAME = { off: 'なし', low: '少なめ', normal: 'ふつう', high: '多め' };
function freqChart() {
  const vals = COMPS.flatMap((c) => FQ.map((f) => R.freq.data[f + '|' + c].tAll));
  const a = 0, step = Math.max(...vals) * 1.05 > 60 ? 20 : 10, b = niceUp(Math.max(...vals) * 1.05, step);
  const rows = COMPS.map((c) => {
    const o = R.freq.data['off|' + c], n = R.freq.data['normal|' + c], xo = P(o.tAll, a, b), xn = P(n.tAll, a, b);
    return `<div class="qrow"><div class="q-name"><b>形 ${c}</b><small>${esc(COMP_NAME[c])}</small></div><div class="trk" role="img" aria-label="${esc('形 ' + c + '：なし ' + f0(o.tAll) + '秒、ふつう ' + f0(n.tAll) + '秒')}">${link(xo, xn)}${dot('cur', xo, '中身の変化なし：' + f0(o.tAll) + '秒')}${dot('rec', xn, '中身の変化ふつう：' + f0(n.tAll) + '秒')}</div><div class="q-val"><b>${(n.tAll / o.tAll).toFixed(1)}倍</b></div></div>`;
  }).join('');
  return `<div class="freq">${rows}<div class="qrow axis"><div></div><div class="trk bare">${ticks(a, b, step, '秒')}</div><div></div></div></div>`;
}
function freqTable() {
  const rows = COMPS.map((c) => ['形 ' + c, ...FQ.map((f) => f0(R.freq.data[f + '|' + c].tAll) + '秒'), ...FQ.map((f) => f1(R.freq.data[f + '|' + c].uses) + '回'), f1(R.freq.data['off|' + c].per['ぷにパレード'] || 0) + ' → ' + f1(R.freq.data['normal|' + c].per['ぷにパレード'] || 0)]);
  return table(['形', 'なし', '少なめ', 'ふつう', '多め', '使った回数（なし）', '（少なめ）', '（ふつう）', '（多め）', 'ぷにパレード（なし → ふつう）'], rows, 'num');
}

// ---- 敵のつまみ ----
const KNOB_GROUP = [
  ['全体の速さ', /^全体の速さ/], ['よけ始める近さ', /^よけ始める近さ/], ['次によけるまでの休み', /^次によけるまでの休み/], ['合図の長さ', /^合図の長さ/],
  ['攻撃の型', /^攻撃の型/], ['緩急', /^緩急/], ['動きの切り替え', /^動きの切り替え/], ['動いた距離（攻撃が近づく長さ）', /^動いた距離/],
  ['敵の HP', /^敵の HP/], ['敵の攻撃力', /^敵の攻撃力/], ['攻撃までの回数', /^攻撃までの回数/],
];
function knobCell(v) {
  const a = Math.min(1, Math.abs(v) / 40), cls = Math.abs(v) < 3 ? 'z' : v > 0 ? 'h' : 'e';
  return `<td class="k ${cls}" style="--a:${(a * 100).toFixed(0)}%" data-l="">${sg(v)}%</td>`;
}
function knobsTable() {
  const base = Object.fromEntries(STAGES.map((st) => [st, R.knobs.data[st + '|標準']]));
  const head = '<thead><tr><th rowspan="2">つまみ</th><th rowspan="2">値</th><th colspan="3">クリアまでの時間</th><th colspan="3">受けたダメージ</th></tr><tr>' + STAGES.map((s) => `<th>${s.replace('s', 'ステージ')}</th>`).join('') + STAGES.map((s) => `<th>${s.replace('s', 'ステージ')}</th>`).join('') + '</tr></thead>';
  let body = '<tr class="std"><td>標準（おすすめの数値）</td><td></td>' + STAGES.map((st) => `<td>${f0(base[st].tAll)}秒</td>`).join('') + STAGES.map((st) => `<td>${f0(base[st].lossRaw)}</td>`).join('') + '</tr>';
  for (const [g, re] of KNOB_GROUP) {
    const labels = R.knobs.labels.filter((l) => re.test(l));
    labels.forEach((lab, i) => {
      const val = lab.replace(re, '').trim() || 'あり';
      const cells = STAGES.map((st) => { const v = R.knobs.data[st + '|' + lab]; return (100 * (v.tAll - base[st].tAll)) / base[st].tAll; }).concat(STAGES.map((st) => { const v = R.knobs.data[st + '|' + lab]; return (100 * (v.lossRaw - base[st].lossRaw)) / base[st].lossRaw; }));
      body += `<tr${i === 0 ? ' class="g0"' : ''}><td>${i === 0 ? '<b>' + esc(g) + '</b>' : ''}</td><td>${esc(val)}</td>${cells.map(knobCell).join('')}</tr>`;
    });
  }
  return `<div class="scroll"><table class="knobs">${head}<tbody>${body}</tbody></table></div>`;
}

// ---- ページ ----
const title = OKN === GOALS.length ? 'おすすめの数値で、4つの目標に入りました' : 'おすすめの数値で、7つのうち' + OKN + 'つの目標に入りました';
const fr = BAND ? '約' + BAND[0].toFixed(1) + '〜' + BAND[1].toFixed(1) + '秒' : null;
const botL = BOT.REC.map((p) => p.l), botU = BOT.REC.map((p) => p.u);
const curFormMax = Math.max(F.CUR.maxT, F.CUR.maxL);
const formsCurText = curFormMax <= 20
  ? '今の数値でも±20%に入っています。ただ、'
  : '今の数値では、' + (F.CUR.maxL > 20 ? '受けたダメージ' : 'クリアまでの時間') + 'のずれが最大' + f0(curFormMax) + '%で、少し外れていました。また、';
const ratioFreq = mean(['a', 'b', 'c', 'e'].map((c) => R.freq.data['normal|' + c].tAll / R.freq.data['off|' + c].tAll));
const SKN = { tep: S.REC.sc.teppeki, iron: score(R.skills, 'REC', 'teppeki-iron', 'none-b') };

const html = `<meta charset="utf-8">
<title>V-6 強さの釣り合い</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=M+PLUS+Rounded+1c:wght@500;700;800&display=swap">
<style>
/* VOICE work: a balance report for the game's designer, read beside the V-9 prototype
   IDEA the game's own balance-change notice: each change printed as 今 → おすすめ, with the measurements beneath
   PICTURE a target scorecard: one track per target, mint target zone, hollow dot (今) → solid dot (おすすめ)
   COLOUR V-9 tokens: white ground, indigo ink #2A2346, mint zone, pink/yellow/blue only for the three attributes
   TYPE M PLUS Rounded 1c 800 for headings, 500 for text (the prototypes' own face)
   LAYOUT laptop: title and lead left, the one figure right, scorecard full width; phone: stacked, tracks full width */
:root{color-scheme:light dark;
--bg:light-dark(#FFFFFF,#15121E);--band:light-dark(#E3F3EE,#1B2421);--panel:light-dark(#F5F8F8,#1E1B2A);
--ink:light-dark(#2A2346,#EEEAF8);--soft:light-dark(#5F5984,#ADA7C9);--line:light-dark(#DAE2E9,#35304A);
--zone:light-dark(#CDEFDD,#1E4433);--zone-ink:light-dark(#1B6B47,#86E0B5);
--rec:light-dark(#2A2346,#F1EEFB);--cur:light-dark(#9C96BC,#7D7699);
--ng:light-dark(#B3264A,#FF9DB4);--ng-bg:light-dark(#FFE3EA,#3E1B27);
--up:light-dark(#6F4A00,#FFD27A);--up-bg:light-dark(#FFEDC2,#3A2D0B);
--down:light-dark(#2449A8,#A8C0FF);--down-bg:light-dark(#E2EAFF,#1A2548);
--rule:light-dark(#5A2CA8,#CDB4FF);--rule-bg:light-dark(#F1E9FF,#2B1E46);
--hot:light-dark(#E04E74,#FF6F91);--cool:light-dark(#2F5FD0,#6E95FF);
--ob:#F0649A;--mm:#FFC93C;--tn:#2E6FE0;
--font:"M PLUS Rounded 1c","Hiragino Maru Gothic ProN","Hiragino Sans","Yu Gothic","Meiryo",system-ui,sans-serif}
:root[data-theme=light]{color-scheme:light}
:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:500 16px/1.75 var(--font);overflow-x:clip;-webkit-text-size-adjust:100%}
table{font:inherit;border-collapse:collapse}
b,strong{font-weight:800}
small{font-size:13px}
.wrap{max-width:1180px;margin:0 auto}
.band{padding-block:clamp(28px,4vw,56px);padding-left:max(5vw,16px,env(safe-area-inset-left,0px));padding-right:max(5vw,16px,env(safe-area-inset-right,0px))}
.top{background:var(--band);margin-top:calc(-1*env(safe-area-inset-top,0px));padding-top:calc(env(safe-area-inset-top,0px) + clamp(28px,4vw,52px))}
.head{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:24px 48px;align-items:end}
.kicker{margin:0 0 10px;font-size:14px;color:var(--soft);font-weight:700}
h1{font-size:clamp(30px,4.2vw,46px);line-height:1.2;letter-spacing:-.01em;margin:0 0 14px;font-weight:800;max-width:20em}
.lead{margin:0;max-width:44em;font-size:17px}
.note{margin:12px 0 0;max-width:44em;color:var(--soft);font-size:14px}
.big{text-align:right;line-height:1}
.big b{display:block;font-size:clamp(56px,8vw,88px);font-weight:800;letter-spacing:-.02em}
.big b span{font-size:.45em;color:var(--soft)}
.big small{display:block;margin-top:8px;font-size:14px;color:var(--soft);line-height:1.5}
.legend{display:flex;flex-wrap:wrap;gap:6px 18px;margin:26px 0 6px;font-size:14px;color:var(--soft)}
.legend span{display:inline-flex;align-items:center;gap:7px}
.lg-cur,.lg-rec{width:14px;height:14px;border-radius:50%;display:inline-block}
.lg-cur{border:2.5px solid var(--cur);background:var(--bg)}
.lg-rec{background:var(--rec)}
.lg-zone{width:22px;height:12px;border-radius:3px;background:var(--zone);display:inline-block}
.goals{display:grid;gap:0;border-top:1px solid var(--line)}
.goal{display:grid;grid-template-columns:minmax(0,15em) minmax(0,1fr) minmax(0,13em) 6.5em;gap:8px 28px;align-items:center;padding:16px 0 18px;border-bottom:1px solid var(--line)}
.g-name{display:flex;gap:10px;align-items:flex-start}
.g-name b{display:block;line-height:1.45}
.g-name small{display:block;color:var(--soft);line-height:1.45;margin-top:2px}
.g-no{flex:none;width:28px;height:28px;border-radius:50%;background:var(--ink);color:var(--bg);display:grid;place-items:center;font-weight:800;font-size:15px;line-height:1}
.trk{position:relative;height:30px;margin-bottom:20px}
.trk::before{content:"";position:absolute;left:0;right:0;top:50%;height:2px;margin-top:-1px;background:var(--line);border-radius:2px}
.trk.bare{height:6px;margin-bottom:22px}
.trk.bare::before{display:none}
.trk.tall{height:40px;margin-bottom:0}
.zone{position:absolute;top:3px;bottom:3px;background:var(--zone);border-radius:6px}
.trk.tall .zone{top:2px;bottom:2px}
.mid{position:absolute;top:0;bottom:0;width:0;border-left:1.5px solid var(--zone-ink);opacity:.55}
.link{position:absolute;top:50%;height:4px;margin-top:-2px;background:var(--rec);opacity:.28;border-radius:2px}
.pt{position:absolute;top:50%;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;outline:none;cursor:default}
.pt::after{content:"";position:absolute;inset:-8px;border-radius:50%}
.pt.cur{background:var(--bg);border:3px solid var(--cur)}
.pt.rec{background:var(--rec);box-shadow:0 0 0 2px var(--bg)}
.pt:hover,.pt:focus-visible{transform:scale(1.25)}
.ticks{position:absolute;left:0;right:0;top:100%;height:20px;font-size:13px;color:var(--soft);font-variant-numeric:tabular-nums}
.ticks span{position:absolute;top:2px;transform:translateX(-50%);white-space:nowrap;line-height:1.3}
.ticks span.first{transform:none}
.ticks span.last{transform:translateX(-100%)}
.g-val{display:grid;gap:2px;font-size:15px;line-height:1.4}
.v-cur{color:var(--soft)}
.v-cur small,.v-rec small{display:block;color:var(--soft)}
.v-rec b{font-size:19px}
.verdict{justify-self:start;display:inline-flex;align-items:center;gap:6px;padding:5px 12px;border-radius:999px;font-weight:800;font-size:15px;white-space:nowrap}
.verdict i{font-style:normal}
.verdict.ok{background:var(--zone);color:var(--zone-ink)}
.verdict.ng{background:var(--ng-bg);color:var(--ng)}
section.band{border-top:1px solid var(--line)}
h2{font-size:clamp(24px,2.8vw,32px);line-height:1.3;margin:0 0 12px;font-weight:800;letter-spacing:-.01em;max-width:30em}
h3{font-size:18px;margin:0 0 10px;font-weight:800}
p{margin:0 0 12px;max-width:46em}
.two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:28px 48px;align-items:start}
.side{display:grid;gap:12px;align-content:start}
.ask{background:var(--rule-bg);border-radius:14px;padding:16px 20px}
.ask h3{color:var(--rule)}
.ask p,.ask ol{margin:0 0 8px}
.ask ol{padding-left:1.3em}
.chip{display:inline-block;padding:1px 9px;margin:0 6px 2px 0;border-radius:999px;font-size:13px;font-weight:800;line-height:1.7;white-space:nowrap;vertical-align:1px}
.chip.up{background:var(--up-bg);color:var(--up)}
.chip.down{background:var(--down-bg);color:var(--down)}
.chip.rule{background:var(--rule-bg);color:var(--rule);margin:0 0 0 8px}
.chip.cur{background:var(--panel);color:var(--soft);border:1px solid var(--line);margin-left:8px}
.chip.rec{background:var(--ink);color:var(--bg);margin-left:8px}
.scroll{overflow-x:auto;margin:6px 0 4px}
table{width:100%;font-size:15px}
th{text-align:left;font-weight:800;font-size:13px;color:var(--soft);padding:8px 10px;border-bottom:1.5px solid var(--ink);vertical-align:bottom;line-height:1.4}
td{padding:10px;border-bottom:1px solid var(--line);vertical-align:top;line-height:1.55}
table.num td{font-variant-numeric:tabular-nums;white-space:nowrap}
table.num td small{color:var(--soft);margin-left:4px}
table.changes td:nth-child(1){min-width:12em}
table.changes td:nth-child(3){min-width:12em}
table.changes th{white-space:nowrap}
table.changes td:nth-child(4){text-align:center;font-weight:800}
table.tune td:first-child{white-space:nowrap}
table.combo td:first-child{white-space:normal;min-width:11em}
.ask .scroll{margin:4px 0 10px}
.ask table{font-size:14px}
.ask th{border-bottom-color:var(--rule)}
.ask td{border-bottom-color:color-mix(in srgb,var(--rule) 22%,transparent);padding:6px 8px}
table.tune td:nth-child(2){white-space:normal;min-width:14em}
.keep{margin-top:14px;color:var(--soft);font-size:15px}
.fig{position:relative;height:340px;margin:4px 0 0}
.fig svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.fig text{font:500 13px var(--font);fill:var(--soft);paint-order:stroke;stroke:var(--bg);stroke-width:4px}
.fig .lab{font-weight:800;fill:var(--ink);font-size:14px}
.fpanels{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:28px 48px}
.frow{display:grid;grid-template-columns:9.5em minmax(0,1fr);gap:16px;align-items:center;padding:6px 0;border-bottom:1px solid var(--line)}
.frow.axis{border:0;padding-top:4px}
.f-name b{display:block;line-height:1.3}
.f-name small{color:var(--soft);line-height:1.3;display:block}
.pt.lane0{top:22%}.pt.lane1{top:50%}.pt.lane2{top:78%}
.trk.tall .pt{width:17px;height:17px;margin:-8.5px 0 0 -8.5px;font-size:11px;font-weight:800;color:var(--bg);display:grid;place-items:center;line-height:1}
.trk.tall::before{display:none}
.skills,.aff,.freq{border-top:1px solid var(--line)}
.srow,.arow,.qrow{display:grid;grid-template-columns:10em minmax(0,1fr) 7.5em;gap:20px;align-items:center;padding:9px 0;border-bottom:1px solid var(--line)}
.srow.axis,.arow.axis,.qrow.axis{border:0}
.srow .trk,.arow .trk,.qrow .trk{margin:0}
.srow.skip .s-name b{color:var(--soft)}
.srow.skip .pt.rec{background:var(--cur)}
.s-name small,.a-name small,.q-name small{display:block;color:var(--soft);line-height:1.35}
.s-name b,.q-name b,.a-name b{display:block;line-height:1.35}
.s-val,.a-val,.q-val{text-align:right;line-height:1.3;font-variant-numeric:tabular-nums}
.s-val b,.a-val b,.q-val b{font-size:18px;display:block}
.s-val small,.a-val small{color:var(--soft)}
.pt.attr{border:2px solid var(--bg)}
.pt.ob{background:var(--ob)}.pt.mm{background:var(--mm)}.pt.tn{background:var(--tn)}
.pt.fav{background:transparent;border:2.5px solid var(--ink);width:22px;height:22px;margin:-11px 0 0 -11px}
.lg-ob,.lg-mm,.lg-tn{width:14px;height:14px;border-radius:50%;display:inline-block}
.lg-ob{background:var(--ob)}.lg-mm{background:var(--mm)}.lg-tn{background:var(--tn)}
.lg-fav{width:16px;height:16px;border-radius:50%;display:inline-block;border:2.5px solid var(--ink)}
.knobs{font-size:14px}
.knobs th{text-align:center}
.knobs th:first-child,.knobs th:nth-child(2){text-align:left}
.knobs td{padding:7px 9px;white-space:nowrap}
.knobs td.k{text-align:right;font-variant-numeric:tabular-nums}
.knobs td.h{background:color-mix(in srgb,var(--hot) var(--a),transparent)}
.knobs td.e{background:color-mix(in srgb,var(--cool) var(--a),transparent)}
.knobs td.z{color:var(--soft)}
.knobs tr.g0 td{border-top:1.5px solid var(--line)}
.knobs tr.std td{font-weight:800;background:var(--panel)}
.klegend{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:14px;color:var(--soft);margin:4px 0 10px}
.klegend span{display:inline-flex;align-items:center;gap:7px}
.klegend i{width:22px;height:14px;border-radius:3px;display:inline-block}
details{margin:10px 0 0;border-top:1px solid var(--line);padding-top:8px}
summary{cursor:pointer;font-weight:800;font-size:15px;color:var(--soft);padding:6px 0;list-style-position:inside}
summary:hover{color:var(--ink)}
ol.list,ul.list{margin:0 0 12px;padding-left:1.4em;max-width:52em}
ol.list li,ul.list li{margin:0 0 10px}
pre{overflow-x:auto;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:12px 14px;font-size:14px;line-height:1.6;margin:8px 0 14px}
code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.92em;overflow-wrap:anywhere}
.foot{color:var(--soft);font-size:14px}
#tip{position:fixed;z-index:10;pointer-events:none;background:var(--ink);color:var(--bg);font-size:14px;font-weight:700;padding:6px 10px;border-radius:8px;max-width:280px;line-height:1.45;opacity:0;transition:opacity .12s}
@media (min-width:901px){.two>.side{position:sticky;top:calc(20px + env(safe-area-inset-top,0px))}}
@media (max-width:900px){
.goal{grid-template-columns:minmax(0,1fr) auto;gap:6px 16px}
.goal .trk{grid-column:1/-1;grid-row:2}
.goal .g-val{grid-row:3}
.goal .verdict{grid-row:3;align-self:center}
.two,.fpanels{grid-template-columns:minmax(0,1fr)}
}
@media (max-width:600px){
.head{grid-template-columns:minmax(0,1fr)}
.big{text-align:left}
.lead{font-size:16px}
.srow,.arow,.qrow{grid-template-columns:minmax(0,1fr) auto;gap:4px 12px}
.srow .trk,.arow .trk,.qrow .trk{grid-column:1/-1;grid-row:2}
.srow.axis>div:first-child,.arow.axis>div:first-child,.qrow.axis>div:first-child,.srow.axis>div:last-child,.arow.axis>div:last-child,.qrow.axis>div:last-child{display:none}
.frow{grid-template-columns:minmax(0,1fr)}
.frow.axis>div:first-child{display:none}
.s-val,.a-val,.q-val{grid-row:1;grid-column:2}
.s-val b,.a-val b,.q-val b{display:inline;margin-right:6px}
table{font-size:14px}
th,td{padding:7px 6px}
.stack thead{display:none}
.stack tr{display:grid;padding-block:10px;border-bottom:1px solid var(--line)}
.stack td{display:grid;grid-template-columns:6.5em minmax(0,1fr);gap:10px;border:0;padding:3px 0}
.stack td::before{content:attr(data-l);color:var(--soft);font-size:13px;font-weight:700}
table.changes td:nth-child(n){min-width:0;text-align:left}
}
@media (prefers-reduced-motion:reduce){.pt:hover,.pt:focus-visible{transform:none}#tip{transition:none}}
</style>

<header class="band top">
<div class="wrap">
<div class="head">
<div>
<p class="kicker">cutyPanic　検証 V-6（強さの釣り合い）の結果　${esc(DATE)}</p>
<h1>${esc(title)}</h1>
<p class="lead">V-9 の戦闘を、自動の操作で約${(BATTLES / 10000).toFixed(1)}万回動かして測りました。今の数値では、ステージ1が約${f0(F.CUR.s1T)}秒で終わり、スキルを使えるのは1回の戦闘で平均${f1(F.CUR.s1U)}回です。下の${CHANGES.length}か所を変えると、ステージ1は約${f0(F.REC.s1T)}秒、最初のスキルは約${f0(F.REC.s1FR)}秒で使えるようになり、1回の戦闘で約${f1(F.REC.s1U)}回使えます。</p>
<p class="note">どれも自動の操作で測った値です。人が操作すると、もっと長くかかることがあります（「操作の速さ」の節）。数値を決める前に、おすすめの数値を入れた V-9 の第3版を触って確かめてもらいます。</p>
</div>
<div class="big"><b>${OKN}<span> / ${GOALS.length}</span></b><small>目標に入った<br>（おすすめの数値）</small></div>
</div>
<div class="legend" aria-hidden="true"><span><i class="lg-cur"></i>今（V-9 第2版）</span><span><i class="lg-rec"></i>おすすめ</span><span><i class="lg-zone"></i>目標の範囲</span><span>点にふれると数字が出ます</span></div>
<div class="goals">
${GOALS.map(goalRow).join('\n')}
</div>
</div>
</header>

<section class="band"><div class="wrap">
<h2>変えるのは${CHANGES.length}か所。そのうち3つは新しい決まりです</h2>
<p>敵を3倍かたく、攻撃を少し弱くして、戦闘を長くしました。そのうえで、スキルが早く溜まるようにし、効き目の差が大きいスキルをそろえました。「新しい決まり」の3つは、数値だけでなくルールを足すので、よいかどうかを確かめてください。</p>
${changesTable()}
<p class="keep"><b>変えないもの：</b>${KEEP.map(esc).join('、')}</p>
</div></section>

<section class="band"><div class="wrap two">
<div>
<h2>ステージ1の長さは、操作の速さでほぼ比例して変わります</h2>
<p>形 c のステージ1で、自動の操作の間隔を変えて測りました（ほかの節は、どれも1.2秒ごと）。間隔を長くすると、クリアまでの時間はほぼ比例して長くなります。受けるダメージは少し増え（チームの HP の${f0(botL[0])}% → ${f0(botL[botL.length - 1])}%）、スキルを使う回数はあまり変わりません（1回の戦闘で${f1(Math.min(...botU))}〜${f1(Math.max(...botU))}回）。おすすめの数値では、${fr ? '操作の間隔が' + fr + 'のときに、60〜90秒に入ります（測った点のあいだを直線でつないで読んだ値）' : '60〜90秒に入る操作の間隔はありませんでした'}。</p>
<div class="legend" aria-hidden="true"><span><i class="lg-rec"></i>おすすめ</span><span><i class="lg-cur" style="background:var(--cur);border:0"></i>今</span><span><i class="lg-zone"></i>60〜90秒</span></div>
<div class="fig" id="bot-fig" role="img" aria-label="操作の間隔と、ステージ1のクリアまでの時間（形 c）"></div>
${details('表で見る', botTable())}
</div>
<div class="side">
<div class="ask">
<h3>教えてください：ステージ1をクリアしたときの数字</h3>
<p>自動の操作の速さを、人に合わせるために使います。V-9（第2版）のステージ1を、ふつうに遊んでクリアしたときの、結果の画面の次の3つです。2〜3回分あると助かります。</p>
<ol><li>かかった時間</li><li>操作した回数</li><li>衝突カウント</li></ol>
${AT2 ? `<p>たとえば人の操作の間隔が2秒くらいなら、ステージ1は約${Math.round(AT2.t / 10) * 10}秒になります。そのときは、敵の HP を3倍から約${((3 * 75) / AT2.t).toFixed(1)}倍に下げると、約75秒になります（敵の HP とクリアまでの時間は、ほぼ比例します）。</p>` : ''}
</div>
<p>狙いのぶれを大きくしても（±0.06 → ±0.15 ラジアン）、時間は1割ほどしか変わりませんでした。差を生むのは、狙いのうまさより、操作の回数です。</p>
</div>
</div></section>

<section class="band"><div class="wrap">
<h2>チームの形の差は、どのステージでも±${f0(Math.max(F.REC.maxT, F.REC.maxL))}%以内でした</h2>
<p>5つのチームの形で、クリアまでの時間と、受けたダメージ（チームの HP に対する割合）を比べました。点の数字はステージです。${formsCurText}戦闘を長くすると、HP の合計が少ない、ぷにだけのチーム（形 d）の受けるダメージの割合が、ステージ1で平均より2割以上多くなりました。そこで、最初から玉の外にいるぷにの HP を1.4倍にしました。</p>
<div class="fpanels">
${formsChart('REC', 'dT', 'クリアまでの時間（5つの平均との差）')}
${formsChart('REC', 'dL', '受けたダメージ（5つの平均との差）')}
</div>
${details('表で見る（今とおすすめ）', formsTable())}
</div></section>

<section class="band"><div class="wrap">
<h2>スキルの効き目は、測れる7つが平均の±${f0(S.REC.maxDev)}%に入りました</h2>
<p>効き目は、スキルを使わない対戦と比べて、クリアまでの時間が何%短くなったかと、受けたダメージが何%減ったかの合計です（同じ乱数で比べ、ステージ1〜3 を平均）。どのスキルも、形 c のガラス玉（3体入り）に持たせて比べました。かべづくりともういちどは、自動の操作では上手に使えないので、触って確かめます。</p>
<div class="legend" aria-hidden="true"><span><i class="lg-cur"></i>今</span><span><i class="lg-rec"></i>おすすめ</span><span><i class="lg-zone"></i>平均（${f0(S.REC.avg)}）の±30%</span></div>
${skillsChart()}
${details('表で見る（ステージごと）', skillsTable())}
${details('試した数値', '<p>おすすめの数値を土台に、そのスキルの数値だけを変えて測りました。ストップは、止める時間や範囲を広げても効き目が約30で頭打ちになったので、「止まっている間は、攻撃までの回数も減らない」を足す案にしました（4秒・半径280 はそのまま）。</p>' + tuneTable())}
${details('参考：玉の外のぷにに持たせたとき', '<p>形 c の玉の外のぷに4に持たせると、1回の戦闘で使う回数が少なく（自動の操作は、敵にいちばん近いユニットを選ぶので、玉の外のぷにはあまり選ばれません）、効き目は小さく出ます。人は、使いたいぷにを選んではじけるので、比べるのには使っていません。</p>' + bareTable())}
${details('参考：てっぺきを鉄の玉で測ったとき', `<p>形 b の鉄の玉に持たせると、効き目は ${f0(SKN.iron.e)}（ステージ1 ${f0(SKN.iron.per[0].e)}、ステージ3 ${f0(SKN.iron.per[2].e)}）で、ガラス玉の ${f0(SKN.tep.e)} とずれます。自動の操作がステージ1・2 では鉄の玉をあまり選ばないため、スキルが溜まらないことが理由です。スキルの差だけを比べるため、ガラス玉に入れて測りました。</p>`)}
</div></section>

<section class="band"><div class="wrap">
<h2>相性：有利な属性で組むと、ステージ1は${f0(A.REC.s1min)}%以上早くクリアできます</h2>
<p>玉の外のぷにの属性を、全部おばか、全部まんまる、全部短足にして比べました（形 c と形 d）。ステージ1の敵はまんまるが中心なので、おばかが有利です。ステージ2は敵の属性がまざっているので、差は小さくなります。ステージ3（ボスは短足）でも、${f0(Math.min(A.REC.s3c.gap, A.REC.s3d.gap))}〜${f0(Math.max(A.REC.s3c.gap, A.REC.s3d.gap))}%の差がありました。</p>
<div class="legend" aria-hidden="true"><span><i class="lg-ob"></i>おばか</span><span><i class="lg-mm"></i>まんまる</span><span><i class="lg-tn"></i>短足</span><span><i class="lg-fav"></i>得意な属性のまま</span></div>
${affChart()}
${details('表で見る', affTable())}
</div></section>

<section class="band"><div class="wrap two">
<div>
<h2>中身の変化があると、玉のあるチームは戦闘が約${ratioFreq.toFixed(1)}倍長くなります</h2>
<p>ステージ1で、中身の変化（飛び出し、入れ替え、融合、割れる、合体）の起きやすさを変えました。玉のある形は、中身の変化が「ふつう」だと、なしの約${ratioFreq.toFixed(1)}倍かかります。ぷにだけの形 d は変わりません。チームの形の釣り合い（目標①）は、中身の変化が「ふつう」のときに合わせています。</p>
<div class="legend" aria-hidden="true"><span><i class="lg-cur"></i>中身の変化なし</span><span><i class="lg-rec"></i>ふつう</span></div>
${freqChart()}
${details('表で見る（少なめ・多めも）', freqTable())}
</div>
<div class="side">
<div class="ask">
<h3>決めてほしいこと：中身の変化と、コンボスキル（U-42）</h3>
<p>中身の変化が「ふつう」だと、コンボスキルはほとんど使えません。1回の戦闘で、ぷにパレードは${CB.p.now.toFixed(2)}回、鉄の玉のてっぺきは${CB.tep.now.toFixed(2)}回でした（中身の変化がないときは、どちらも約1回）。玉から飛び出したぷにが元の玉に戻らず、組み合わせのぷにが同じ玉にそろわないためです。ガラス玉を割れにくくしても、使える回数は増えませんでした。</p>
<p>案を測りました（1回の戦闘で使えた回数。クリアまでの時間は、形 c でスキルを使わないとき）。</p>
${comboTable()}
<ol type="A"><li><b>そのまま</b>：コンボスキルは、組み合わせのぷにを同じ玉に守りきったときだけの大技にする</li><li><b>飛び出したぷにが、元の玉に戻る</b>：3秒たつと、空きがあれば元の玉に戻る（割れた玉が6秒で戻るのと同じ考え方）</li><li><b>B に加えて、ぷにパレードの後の段を5回 → 2回にする</b>（おすすめ）。中身の変化がないときの効き目は ${f0(CB.s5)} → ${f0(CB.s2)} で、目標②の範囲（平均 ${f0(S.REC.avg)} の±30%）のまま</li><li><b>組み合わせがそろわなくても使える</b>：中にいる組み合わせのぷにの数に応じて、効果を小さくする（まだ測っていない）</li></ol>
<p>B か C にすると、玉のあるチームの戦闘が約${f0(-CB.dt.return)}%短くなるので、チームの形の釣り合い（目標①）とステージ1の長さ（目標③）を測り直します。</p>
</div>
</div>
</div></section>

<section class="band"><div class="wrap">
<h2>敵のつまみ：時間は敵の HP、ダメージは攻撃の強さと回数でほぼ決まります</h2>
<p>おすすめの数値を標準にして、敵のつまみを1つずつ変えました（形 c、ステージごとに80戦）。ステージを作るときの目安の表です（D-73）。よける動きのつまみ（全体の速さ、よけ始める近さ、休み、合図）は、自動の操作では差が小さく出ました。人は動く敵を狙うのが苦手なので、触ると差が大きく感じられるかもしれません。ステージ2にはよける敵がいないので、よけ始める近さと休みは効きません。</p>
<div class="klegend" aria-hidden="true"><span><i style="background:color-mix(in srgb,var(--hot) 60%,transparent)"></i>長く・痛くなる（難しい）</span><span><i style="background:color-mix(in srgb,var(--cool) 60%,transparent)"></i>短く・痛くなくなる（やさしい）</span><span>±3%より小さい差は、ばらつきの範囲</span></div>
${knobsTable()}
</div></section>

<section class="band"><div class="wrap">
<h2>確かめてほしいこと</h2>
<ol class="list">
<li><b>ステージ1をクリアしたときの数字</b>（かかった時間、操作した回数、衝突カウント）。自動の操作の速さを人に合わせて、敵の HP の倍率を決め直します。</li>
<li><b>新しい決まりの3つ</b>：戦闘の始めの、玉の外のぷにの待つ回数を0.3倍にする。最初から玉の外にいるぷにの HP を1.4倍にする（ダメージとステータスの計算式 U-17 に関わります）。ストップで止まっている敵は、攻撃までの回数も減らない。</li>
<li><b>中身の変化と、コンボスキル</b>（上の4つの案。おすすめは C）。</li>
<li><b>かべづくりと、もういちど</b>は、自動の操作では測れません。第3版を触って、ほかのスキルと比べて弱すぎないかを見てください。</li>
<li><b>ステージ3の最初のスキル</b>：玉の多い形（a、b、e）では、最初のスキルまで約${f0(mean(['a', 'b', 'e'].map((c) => F.REC.s3.rows.find((r) => r.comp === c).fr)))}秒かかりました（ステージ1・2 は約10秒）。自動の操作がボスのそばの玉ばかり選ぶためで、人が遊ぶと違うかもしれません。</li>
</ol>
<p><b>次の作業：</b>おすすめの数値を V-9 に入れた第3版を作って公開し、触ってもらいます。そのうえで、数値を決定事項に記録します。</p>
</div></section>

<section class="band"><div class="wrap">
<h2>測り方</h2>
<ul class="list">
<li>V-9 の試作（第2版）の戦闘のプログラムを、画面を出さずに動かしました（D-74）。V-9 のファイルは変えず、読み込んだ写しに、測るための手直しを加えています。合わせて${BATTLES.toLocaleString('ja-JP')}戦、約${MINUTES}分（${esc(DATE)}）。</li>
<li>自動の操作：1.2秒ごとに、敵にいちばん近いユニットを、少し遅れて狙ってはじきます（人に近い狙い方。ぶれ ±0.06 ラジアン）。</li>
<li>スキルの使い方：溜まったら使います。ただし、まわりに効くスキル（ストップ、しょうげき、ぷにパレード）は届く敵がいるとき（6秒待っても届かなければ使う）、かいふくは HP が75%以下のとき、てっぺきは敵の攻撃まであと6回以下のときに使います。もういちどが効いている間は、0.6秒ごとに操作します。</li>
<li>負けても止めずに、決着まで動かしました。受けたダメージは、HP を超えた分も数えています。</li>
<li>中身の変化は「ふつう」です。スキルの比べ方だけ「なし」にしました（コンボスキルが使えなくなるため）。</li>
<li>どの対戦も、乱数の種と盤面の高さを決めて動かしたので、同じ条件なら同じ結果になります。比べる対戦どうしは、同じ種を使っています。</li>
<li>気をつけること：自動の操作は、人と違います（玉の外のぷにや鉄の玉を選びにくい、かべづくりやもういちどを上手に使えない）。測ったのは、V-9 のステージ1〜3 だけです。数値は本番（Unity）に持っていきます。</li>
</ul>
<p>作り直し方（<code>prototypes/v6_balance/</code> で）：</p>
<pre><code>npm install
node run.js
node report.js</code></pre>
<p class="foot">数字は <code>prototypes/v6_balance/results/</code> の結果から <code>report.js</code> が作りました。</p>
</div></section>

<div id="tip" role="tooltip"></div>
<script type="application/json" id="bot-data">${JSON.stringify(BOT).replace(/</g, '\\u003c')}</script>
<script>
{
  const tip = document.getElementById('tip');
  const show = (el, x, y) => { tip.textContent = el.getAttribute('data-tip'); tip.style.opacity = 1; const w = tip.offsetWidth, h = tip.offsetHeight; tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, x - w / 2)) + 'px'; tip.style.top = Math.max(8, y - h - 14) + 'px'; };
  const hide = () => { tip.style.opacity = 0; };
  document.addEventListener('pointerover', (e) => { const el = e.target.closest && e.target.closest('[data-tip]'); if (el) { const r = el.getBoundingClientRect(); show(el, r.left + r.width / 2, r.top); } });
  document.addEventListener('pointerout', (e) => { if (e.target.closest && e.target.closest('[data-tip]')) hide(); });
  document.addEventListener('focusin', (e) => { const el = e.target.closest && e.target.closest('[data-tip]'); if (el) { const r = el.getBoundingClientRect(); show(el, r.left + r.width / 2, r.top); } });
  document.addEventListener('focusout', hide);
  addEventListener('scroll', hide, { passive: true });

  const D = JSON.parse(document.getElementById('bot-data').textContent);
  const box = document.getElementById('bot-fig');
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, at, txt) => { const n = document.createElementNS(NS, tag); for (const k in at) n.setAttribute(k, at[k]); if (txt !== undefined) n.textContent = txt; return n; };
  const draw = () => {
    const W = box.clientWidth, H = box.clientHeight;
    if (!W || !H) return;
    const m = { l: 40, r: W < 520 ? 70 : 84, t: 12, b: 40 };
    const ymax = Math.ceil(Math.max(...D.REC.map((p) => p.t), ...D.CUR.map((p) => p.t), 90) / 30) * 30;
    const x0 = D.every[0], x1 = D.every[D.every.length - 1];
    const X = (v) => m.l + ((v - x0) / (x1 - x0)) * (W - m.l - m.r), Y = (v) => H - m.b - (v / ymax) * (H - m.t - m.b);
    const s = el('svg', { viewBox: '0 0 ' + W + ' ' + H, 'aria-hidden': 'true' });
    s.appendChild(el('rect', { x: m.l, y: Y(90), width: W - m.l - m.r, height: Y(60) - Y(90), fill: 'var(--zone)', rx: 4 }));
    for (let v = 0; v <= ymax; v += 30) {
      s.appendChild(el('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: 'var(--line)', 'stroke-width': v === 0 ? 1.5 : 1 }));
      s.appendChild(el('text', { x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end' }, v === ymax ? v + '秒' : String(v)));
    }
    D.every.forEach((e, i) => { if (W < 420 && i % 2) return; s.appendChild(el('text', { x: X(e), y: H - m.b + 20, 'text-anchor': i === 0 ? 'start' : i === D.every.length - 1 ? 'end' : 'middle' }, e + '秒')); });
    s.appendChild(el('text', { x: (m.l + W - m.r) / 2, y: H - 4, 'text-anchor': 'middle' }, '操作の間隔'));
    s.appendChild(el('text', { x: W - m.r, y: Y(75) + 4, 'text-anchor': 'start', dx: 8, fill: 'var(--zone-ink)' }, '目標'));
    const line = (pts, col, name, tipName) => {
      s.appendChild(el('polyline', { points: pts.map((p) => X(p.e) + ',' + Y(p.t)).join(' '), fill: 'none', stroke: col, 'stroke-width': 2.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
      pts.forEach((p) => {
        const g = el('g', { tabindex: 0, 'data-tip': tipName + '：' + p.e + '秒ごと → ' + Math.round(p.t) + '秒（使った回数 ' + p.u.toFixed(1) + '回）' });
        g.appendChild(el('circle', { cx: X(p.e), cy: Y(p.t), r: 14, fill: 'transparent' }));
        g.appendChild(el('circle', { cx: X(p.e), cy: Y(p.t), r: 5, fill: col, stroke: 'var(--bg)', 'stroke-width': 2 }));
        s.appendChild(g);
      });
      const last = pts[pts.length - 1];
      s.appendChild(el('text', { x: X(last.e) + 10, y: Y(last.t) + 5, class: 'lab' }, name));
    };
    line(D.CUR, 'var(--cur)', '今', '今');
    line(D.REC, 'var(--rec)', 'おすすめ', 'おすすめ');
    box.replaceChildren(s);
  };
  const ro = new ResizeObserver(draw);
  ro.observe(box);
}
</script>
`;

fs.writeFileSync(path.join(__dirname, 'report.html'), html);
console.log('report.html を作りました（目標 ' + OKN + ' / ' + GOALS.length + '、' + BATTLES + ' 戦）');
