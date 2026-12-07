// V-6：対戦の結果（bench.js の run が返す行）を、まとめて数字にする
'use strict';

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
function quantile(a, q) {
  if (!a.length) return null;
  const s = a.slice().sort((x, y) => x - y);
  const i = (s.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
}
const r1 = (v) => (v === null || v === undefined ? null : Math.round(v * 10) / 10);
const r2 = (v) => (v === null || v === undefined ? null : Math.round(v * 100) / 100);
const pct = (k, n) => (n ? Math.round((1000 * k) / n) / 10 : null);

// rows：同じ条件の対戦の結果。返す値：
//   clear / over / time：クリア・負け・時間切れの割合（%）
//   tClear：クリアまでの時間（クリアした対戦だけ。平均、中央、10% と 90% の点）
//   loss：受けたダメージ（平均）。lossPct：チームの HP の何%か。hpLeftPct：残りの HP（%）
//   firstReady：最初にスキルが使えるようになった時間（使えるようになった対戦だけの平均）と、決着までに使えるようにならなかった割合（noReady）
//   firstUse：最初にスキルを使った時間。uses：1回の戦闘でスキルを使った回数。cps：1秒あたりの衝突カウント
function summarize(rows) {
  const n = rows.length;
  const clears = rows.filter((r) => r.res === 'clear');
  const tc = clears.map((r) => r.t);
  const ready = rows.filter((r) => r.firstReady !== null).map((r) => r.firstReady);
  const used = rows.filter((r) => r.firstUse !== null).map((r) => r.firstUse);
  const per = {};
  for (const r of rows) for (const [k, v] of Object.entries(r.per || {})) per[k] = (per[k] || 0) + v;
  for (const k of Object.keys(per)) per[k] = r2(per[k] / n);
  return {
    n,
    clear: pct(clears.length, n), over: pct(rows.filter((r) => r.res === 'over').length, n), time: pct(rows.filter((r) => r.res === 'time').length, n),
    tClear: { mean: r1(mean(tc)), med: r1(quantile(tc, 0.5)), p10: r1(quantile(tc, 0.1)), p90: r1(quantile(tc, 0.9)) },
    tAll: r1(mean(rows.map((r) => r.t))),
    loss: r1(mean(rows.map((r) => r.loss))), lossPct: r1(mean(rows.map((r) => (100 * r.loss) / r.teamMax))), hpLeftPct: r1(mean(rows.map((r) => (100 * r.hpLeft) / r.teamMax))),
    // 負けない設定（noDefeat）で回したときの、受けたダメージの合計（HP を超えることがある）と、HP が0になった対戦の割合
    lossRaw: r1(mean(rows.map((r) => (r.lossRaw === undefined ? r.loss : r.lossRaw)))), lossRawPct: r1(mean(rows.map((r) => (100 * (r.lossRaw === undefined ? r.loss : r.lossRaw)) / r.teamMax))),
    down: pct(rows.filter((r) => r.downAt !== null && r.downAt !== undefined).length, n),
    // 受けたダメージの合計（回復を引く前。結果の画面の「受けたダメージ」と同じ。第7版の bench から）
    takenPct: rows.every((r) => r.taken !== null && r.taken !== undefined) ? r1(mean(rows.map((r) => (100 * r.taken) / r.teamMax))) : null,
    teamMax: r1(mean(rows.map((r) => r.teamMax))),
    attacks: r1(mean(rows.map((r) => r.attacks))),
    firstReady: r1(mean(ready)), noReady: pct(n - ready.length, n),
    firstUse: r1(mean(used)), noUse: pct(n - used.length, n),
    uses: r2(mean(rows.map((r) => r.uses))),
    cps: r2(mean(rows.map((r) => r.count / Math.max(1, r.t)))),
    moveTurns: r1(mean(rows.map((r) => r.moveTurns))),
    healed: r1(mean(rows.map((r) => r.healed))), blocked: r1(mean(rows.map((r) => r.blocked))),
    per,
  };
}

// specs と rows を、key(spec) ごとにまとめる
function groupBy(specs, rows, key) {
  const g = new Map();
  specs.forEach((s, i) => { const k = key(s); if (!g.has(k)) g.set(k, []); g.get(k).push(rows[i]); });
  return Object.fromEntries([...g].map(([k, v]) => [k, summarize(v)]));
}

module.exports = { mean, quantile, summarize, groupBy, r1, r2, pct };
