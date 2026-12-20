// Visit-order optimiser: a small travelling-salesman problem with opening hours,
// fixed appointment times and a lunch break. Pure functions, no DOM.
//
// Input:
//   start  departure time (minutes since midnight)
//   end    wished end time (0 = none)
//   ret    come back to the starting point
//   lunch  add a lunch break
//   stops  [{id, dur, fix (minutes|null), win (null = no constraint, [] = closed, [[open, close], ...]), food}]
//   mat    travel minutes, (stops+1)² ; index 0 is the starting point, i+1 is stops[i]
// Cost = travel + waiting + penalties (overrunning closing time, missing a fixed time, ending late).

export const LUNCH = { from: 11 * 60 + 45, to: 14 * 60 + 15, dur: 60, quick: 20 };

export function makeCtx(inp) {
  const ok = [], closed = [];
  inp.stops.forEach((s, i) => {
    if (Array.isArray(s.win) && s.win.length === 0) closed.push(s);
    else ok.push({ ...s, k: i + 1 });
  });
  const byK = [null]; inp.stops.forEach((s, i) => (byK[i + 1] = s));
  const M = inp.mat;
  const items = ok.slice();
  // no lunch break when the day starts after lunch time (planning in the afternoon)
  if (inp.lunch && inp.start < LUNCH.to) items.push({ id: 'lunch', pseudo: true, dur: LUNCH.dur });

  /** wait and penalty when arriving at t */
  function fit(t, s) {
    if (s.fix != null) return t <= s.fix ? { w: s.fix - t, p: 0 } : { w: 0, p: (t - s.fix) * 25 };
    if (!s.win) return { w: 0, p: 0 };
    let best = null;
    for (const [a, b] of s.win) {
      const st = Math.max(t, a);
      if (st + s.dur <= b) return { w: st - t, p: 0 };
      if (t < b) { const over = st + s.dur - b; if (!best || over < best.over) best = { w: st - t, over }; }
    }
    if (best) return { w: best.w, p: best.over * 12 };
    const lastClose = s.win[s.win.length - 1][1];
    return { w: 0, p: (s.dur + Math.max(0, t - lastClose)) * 12 + 60 };
  }

  function step(t, pos, c, s) {
    if (s.pseudo) {
      const p = t < LUNCH.from ? (LUNCH.from - t) * 1.2 : t > LUNCH.to ? (t - LUNCH.to) * 1.5 : 0;
      const d = byK[pos]?.food ? LUNCH.quick : s.dur;
      return { t: t + d, pos, c: c + p, tt: 0, w: 0, p };
    }
    const tt = M[pos][s.k];
    t += tt;
    const f = fit(t, s);
    return { t: t + f.w + s.dur, pos: s.k, c: c + tt + f.w + f.p, tt, w: f.w, p: f.p };
  }

  function fin(t, pos, c) {
    const tt = inp.ret && pos ? M[pos][0] : 0;
    t += tt; c += tt;
    if (inp.end && t > inp.end) c += (t - inp.end) * 1.5;
    return { t, c, tt };
  }

  function cost(order) {
    let t = inp.start, pos = 0, c = 0;
    for (const s of order) { const r = step(t, pos, c, s); t = r.t; pos = r.pos; c = r.c; }
    return fin(t, pos, c).c;
  }

  function detail(order) {
    let t = inp.start, pos = 0, c = 0, trav = 0, wait = 0;
    const out = [];
    for (const s of order) {
      const r = step(t, pos, c, s);
      out.push({ s, from: pos, dep: t, arr: t + r.tt, at: t + r.tt + r.w, end: r.t, w: r.w, p: r.p, tt: r.tt });
      trav += r.tt; wait += r.w; t = r.t; pos = r.pos; c = r.c;
    }
    const f = fin(t, pos, c);
    return { out, end: f.t, c: f.c, trav: trav + f.tt, wait, retFrom: pos, retTT: f.tt };
  }

  return { inp, ok, closed, items, byK, step, fin, cost, detail };
}

/** best order: exhaustive search with pruning up to 9 items, simulated annealing beyond */
export function solve(x, rand = Math.random) {
  const it = x.items, N = it.length;
  if (!N) return [];
  // greedy start
  let left = it.slice(), g = [], t = x.inp.start, pos = 0, c = 0;
  while (left.length) {
    let bi = 0, br = null;
    for (let i = 0; i < left.length; i++) { const r = x.step(t, pos, c, left[i]); if (!br || r.c < br.c) { br = r; bi = i; } }
    g.push(left[bi]); left.splice(bi, 1); t = br.t; pos = br.pos; c = br.c;
  }
  let best = x.cost(g), bo = g;
  if (N <= 9) {
    const used = new Uint8Array(N), cur = [];
    const go = (t, pos, c, d) => {
      if (d === N) { const f = x.fin(t, pos, c).c; if (f < best - 1e-9) { best = f; bo = cur.slice(); } return; }
      for (let i = 0; i < N; i++) {
        if (used[i]) continue;
        const r = x.step(t, pos, c, it[i]);
        if (r.c >= best) continue; // costs only grow: prune
        used[i] = 1; cur.push(it[i]); go(r.t, r.pos, r.c, d + 1); cur.pop(); used[i] = 0;
      }
    };
    go(x.inp.start, 0, 0, 0);
    return bo;
  }
  const rnd = k => Math.floor(rand() * k);
  let cur = bo.slice(), cc = best;
  for (let r = 0; r < 5; r++) {
    if (r) { cur = bo.slice(); for (let q = 0; q < 3; q++) { const i = rnd(N), j = rnd(N); [cur[i], cur[j]] = [cur[j], cur[i]]; } cc = x.cost(cur); }
    const iters = 6000 + N * 600, k = Math.pow(0.4 / 30, 1 / iters);
    let T = 30;
    for (let s = 0; s < iters; s++, T *= k) {
      let i = rnd(N), j = rnd(N);
      if (i === j) continue;
      if (i > j) [i, j] = [j, i];
      const nx = cur.slice(), op = s % 3;
      if (op === 0) [nx[i], nx[j]] = [nx[j], nx[i]];
      else if (op === 1) { const seg = nx.slice(i, j + 1).reverse(); nx.splice(i, seg.length, ...seg); }
      else { const [e] = nx.splice(i, 1); nx.splice(j, 0, e); }
      const nc = x.cost(nx);
      if (nc < cc || rand() < Math.exp((cc - nc) / T)) { cur = nx; cc = nc; if (nc < best) { best = nc; bo = nx.slice(); } }
    }
  }
  return bo;
}

/** the order the places were added in, with lunch at its best slot: the baseline for "time saved" */
export function asEntered(x) {
  const o = x.ok.slice(), L = x.items.find(i => i.pseudo);
  if (!L) return o;
  let b = o, bc = Infinity;
  for (let i = 0; i <= o.length; i++) { const t = o.slice(); t.splice(i, 0, L); const c = x.cost(t); if (c < bc) { bc = c; b = t; } }
  return b;
}

export const conflicts = D => D.out.filter(d => !d.s.pseudo && d.p > 0).length;
