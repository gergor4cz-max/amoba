// Amőba engine (Web Worker). Másolat az engine.html <script id="engineSrc"> blokkjából — ha ott változik, ezt is frissíteni kell.
// Eltérés: a végén a 'win' parancs (puzzle-ellenőrzés) csak itt van.
// ===== Amőba engine (Web Worker) — szabad amőba: 5 vagy több egy sorban nyer =====
// Állapot: minden 5 hosszú "ablak" X/O számlálója lépésenként frissül; ebből jön az értékelés,
// a lépés-rendezés (CS), a négyes/hármas-készítő mezők (TC/TW) és a nyerő mezők (FW).
const WIN = 1e7, INF = 1e9, MARGIN = 16, MAXPLY = 60, TO = {};
const W  = [0, 1, 12, 120, 1500, 0];        // ablak-érték kövek száma szerint (értékeléshez)
const WO = [0, 1, 12, 120, 1500, 100000];   // ugyanez lépés-rendezéshez
const DX = [1, 0, 1, 1], DY = [0, 1, 1, -1];
const VAL = new Float64Array(36), CT = new Float64Array(36);   // index: X-szám*6 + O-szám
for (let a = 0; a <= 5; a++) for (let b = 0; a + b <= 5; b++) {
  VAL[a * 6 + b] = b === 0 ? W[a] : a === 0 ? -W[b] : 0;
  CT[a * 6 + b] = (b === 0 && a < 5 ? WO[a + 1] - WO[a] : 0) + (a === 0 && b < 5 ? WO[b + 1] - WO[b] : 0);
}
let N, NN, STEP, G, NB, WV, WA, WB, CS, TC, TW, FW, CAND, CPOS, ncand, ZT, ox, oy, hHi, hLo, score, winner;
let bx0, bx1, by0, by1, stack, nodes, deadline, vn, vlimit, TT = new Map(), ttSig = '';

function rng(seed) {
  return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return (t ^ t >>> 14) | 0; };
}

function setup(moves) {
  let x0 = 0, x1 = 0, y0 = 0, y1 = 0;
  if (moves.length) {
    x0 = y0 = Infinity; x1 = y1 = -Infinity;
    for (const [x, y] of moves) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  // shortcut: a tábla a kövek köré szabott rács (+16 margó); a szélén túl falnak számít — csak extrém hosszú kényszer-soroknál számítana
  N = Math.max(40, Math.max(x1 - x0, y1 - y0) + 1 + 2 * MARGIN); NN = N * N;
  STEP = DX.map((dx, d) => DY[d] * N + dx);
  ox = Math.floor((x0 + x1) / 2) - (N >> 1); oy = Math.floor((y0 + y1) / 2) - (N >> 1);
  G = new Int8Array(NN); NB = new Int16Array(NN); CS = new Float64Array(NN);
  WV = new Uint8Array(4 * NN); WA = new Int8Array(4 * NN); WB = new Int8Array(4 * NN);
  for (let d = 0; d < 4; d++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const ex = x + 4 * DX[d], ey = y + 4 * DY[d];
    if (ex >= 0 && ey >= 0 && ex < N && ey < N) WV[d * NN + y * N + x] = 1;
  }
  TC = [null, new Int16Array(NN), new Int16Array(NN)];
  TW = [null, new Int16Array(NN), new Int16Array(NN)];
  FW = [null, new Set(), new Set()];
  CAND = new Int32Array(NN); CPOS = new Int32Array(NN).fill(-1); ncand = 0;
  const R = rng(12345);                          // determinisztikus Zobrist: ugyanaz az állás = ugyanaz a kulcs a szálak és hívások közt
  ZT = new Int32Array(NN * 4); for (let i = 0; i < ZT.length; i++) ZT[i] = R();
  hHi = hLo = 0; score = 0; winner = 0; stack = [];
  bx0 = by0 = N; bx1 = by1 = -1;
  moves.forEach(([x, y], k) => place((y - oy) * N + (x - ox), k % 2 === 0 ? 1 : 2));
  stack = [];
}

function addCand(i) { CPOS[i] = ncand; CAND[ncand++] = i; }
function remCand(i) { const p = CPOS[i]; if (p < 0) return; const last = CAND[--ncand]; CAND[p] = last; CPOS[last] = p; CPOS[i] = -1; }

// a c színű kő hozzáadása (sg=1) vagy elvétele (sg=-1) az i mezőn: a 20 érintett ablak frissítése
function upd(i, c, sg) {
  const x = i % N, y = (i / N) | 0;
  for (let d = 0; d < 4; d++) {
    const dx = DX[d], dy = DY[d], st = STEP[d], base = d * NN;
    for (let k = 0; k < 5; k++) {
      const sx = x - k * dx, sy = y - k * dy;
      if (sx < 0 || sy < 0 || sx >= N || sy >= N) continue;
      const s = sy * N + sx, w = base + s;
      if (!WV[w]) continue;
      let a = WA[w], b = WB[w];
      const o = a * 6 + b;
      if (c === 1) a += sg; else b += sg;
      WA[w] = a; WB[w] = b;
      const n = a * 6 + b;
      score += VAL[n] - VAL[o];
      const dct = CT[n] - CT[o];
      const t0 = o === 18 ? 1 : o === 3 ? 2 : 0, t1 = n === 18 ? 1 : n === 3 ? 2 : 0;   // 3 saját, 0 ellenfél
      const u0 = o === 12 ? 1 : o === 2 ? 2 : 0, u1 = n === 12 ? 1 : n === 2 ? 2 : 0;   // 2 saját, 0 ellenfél
      let p = s;
      if (t0 === t1 && u0 === u1) for (let j = 0; j < 5; j++, p += st) CS[p] += dct;
      else for (let j = 0; j < 5; j++, p += st) {
        CS[p] += dct;
        if (t0) TC[t0][p]--; if (t1) TC[t1][p]++;
        if (u0) TW[u0][p]--; if (u1) TW[u1][p]++;
      }
      const f0 = o === 24 ? 1 : o === 4 ? 2 : 0, f1 = n === 24 ? 1 : n === 4 ? 2 : 0;    // négyes: 4 saját, 0 ellenfél
      if (f0 !== f1) { if (f0) FW[f0].delete(w); if (f1) FW[f1].add(w); }
      if (n === 30 || n === 5) winner = c;
    }
  }
}

function place(i, c) {
  stack.push(bx0, bx1, by0, by1, winner);
  upd(i, c, 1);
  G[i] = c;
  hHi ^= ZT[i * 2 + c - 1]; hLo ^= ZT[NN * 2 + i * 2 + c - 1];
  remCand(i);
  const x = i % N, y = (i / N) | 0;
  if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const xx = x + dx, yy = y + dy;
    if (xx < 0 || yy < 0 || xx >= N || yy >= N) continue;
    const j = yy * N + xx;
    if (NB[j]++ === 0 && !G[j]) addCand(j);
  }
}
function undo(i) {
  const c = G[i];
  upd(i, c, -1);
  G[i] = 0;
  hHi ^= ZT[i * 2 + c - 1]; hLo ^= ZT[NN * 2 + i * 2 + c - 1];
  const x = i % N, y = (i / N) | 0;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const xx = x + dx, yy = y + dy;
    if (xx < 0 || yy < 0 || xx >= N || yy >= N) continue;
    const j = yy * N + xx;
    if (--NB[j] === 0 && CPOS[j] >= 0) remCand(j);
  }
  if (NB[i] > 0) addCand(i);
  winner = stack.pop(); by1 = stack.pop(); by0 = stack.pop(); bx1 = stack.pop(); bx0 = stack.pop();
}

// mezők, ahová c lépve ötöt kap
function winCells(c) {
  const r = [];
  for (const w of FW[c]) {
    const d = (w / NN) | 0, st = STEP[d];
    let p = w - d * NN;
    for (let j = 0; j < 5; j++, p += st) if (!G[p]) { if (!r.includes(p)) r.push(p); break; }
  }
  return r;
}
// a legjobb K jelölt CS szerint (opcionális szűrővel)
function topMoves(K, filter) {
  const ms = [], ss = [];
  for (let t = 0; t < ncand; t++) {
    const i = CAND[t];
    if (filter && !filter(i)) continue;
    const s = CS[i];
    if (ms.length === K && s <= ss[K - 1]) continue;
    let p = ms.length < K ? ms.length : K - 1;
    while (p > 0 && ss[p - 1] < s) { ms[p] = ms[p - 1]; ss[p] = ss[p - 1]; p--; }
    ms[p] = i; ss[p] = s;
  }
  return ms;
}
const genMoves = K => topMoves(K);
const fourMoves = c => topMoves(99, i => TC[c][i] > 0);
const threeMoves = (c, K) => topMoves(K, i => TW[c][i] > 0 && !TC[c][i]);

// VCF: kényszerített nyerés folyamatos négyesekkel. A nyerő első lépés vagy -1.
function vcf(att, depth) {
  if ((++vn & 1023) === 0 && Date.now() > deadline) throw TO;
  if (vn > vlimit) return -1;
  const def = 3 - att;
  if (FW[att].size) return winCells(att)[0];
  if (depth <= 0) return -1;
  let cands;
  if (FW[def].size) {
    const wc = winCells(def);
    if (wc.length !== 1 || !TC[att][wc[0]]) return -1;
    cands = wc;
  } else cands = fourMoves(att);
  for (const c of cands) {
    place(c, att);
    const w = winCells(att);
    let ok = false;
    if (w.length >= 2) ok = true;                 // dupla vagy nyitott négyes
    else if (w.length === 1) {
      place(w[0], def);
      if (!winner) ok = vcf(att, depth - 1) >= 0;
      undo(w[0]);
    }
    undo(c);
    if (ok) return c;
  }
  return -1;
}

// üres mezők c 4 vonalán (±4), ahová att lépve négyest kap — ezek védik a c-vel épült hármast
function lineCells(c, att) {
  const r = [], x = c % N, y = (c / N) | 0, tc = TC[att];
  for (let d = 0; d < 4; d++) for (let k = -4; k <= 4; k++) {
    if (!k) continue;
    const xx = x + k * DX[d], yy = y + k * DY[d];
    if (xx < 0 || yy < 0 || xx >= N || yy >= N) continue;
    const j = yy * N + xx;
    if (!G[j] && tc[j] && !r.includes(j)) r.push(j);
  }
  return r;
}
// gyors előszűrő: része-e az i-n álló c kő egy (3 saját, 0 ellenfél) ablaknak — fenyegetés csak így születhet
function inThree(i, c) {
  const x = i % N, y = (i / N) | 0, st = c === 1 ? 18 : 3;
  for (let d = 0; d < 4; d++) for (let k = 0; k < 5; k++) {
    const sx = x - k * DX[d], sy = y - k * DY[d];
    if (sx < 0 || sy < 0 || sx >= N || sy >= N) continue;
    const w = d * NN + sy * N + sx;
    if (WV[w] && WA[w] * 6 + WB[w] === st) return true;
  }
  return false;
}
// hány különböző nyerő mezőt kapna att, ha j-re lépne (próbalépés nélkül; feltétel: att-nak most nincs négyese)
function fourCount(j, att) {
  const x = j % N, y = (j / N) | 0, st = att === 1 ? 18 : 3;
  let w1 = -1;
  for (let d = 0; d < 4; d++) {
    const s = STEP[d];
    for (let k = 0; k < 5; k++) {
      const sx = x - k * DX[d], sy = y - k * DY[d];
      if (sx < 0 || sy < 0 || sx >= N || sy >= N) continue;
      const w = d * NN + sy * N + sx;
      if (!WV[w] || WA[w] * 6 + WB[w] !== st) continue;
      let p = sy * N + sx;
      for (let q = 0; q < 5; q++, p += s) if (!G[p] && p !== j) {
        if (w1 < 0) w1 = p; else if (p !== w1) return 2;
        break;
      }
    }
  }
  return w1 < 0 ? 0 : 1;
}
// a cells közül azok, ahová att lépve nyitott vagy dupla négyest kap (≥2 nyerő mező) — ezek a fenyegetés folytatásai
function threatJ(cells, att) {
  return cells.filter(j => fourCount(j, att) >= 2);
}
// a védő (3-att) lépései, amelyek után egyik J-folytatás sem ad már ≥2 nyerő mezőt
function killSet(J, att) {
  const def = 3 - att, pool = [];
  for (const j of J) { if (!pool.includes(j)) pool.push(j); for (const c of lineCells(j, att)) if (!pool.includes(c)) pool.push(c); }
  const r = [];
  for (const d of pool) {
    place(d, def);
    let ok = !winner;
    for (const j of J) if (!G[j] && fourCount(j, att) >= 2) { ok = false; break; }
    undo(d);
    if (ok) r.push(d);
  }
  return r;
}
// védő válaszok egy fenyegetésre: megszüntető lépések + saját négyesek (ellentámadás)
function defenses(J, att) {
  const r = killSet(J, att);
  for (const f of fourMoves(3 - att)) if (!r.includes(f)) r.push(f);
  return r;
}
// VCT: kényszerített nyerés négyesekkel ÉS nyitott hármasokkal. depth = támadó lépések max. száma.
function vct(att, depth) {
  if ((++vn & 1023) === 0 && Date.now() > deadline) throw TO;
  if (vn > vlimit) return -1;
  const def = 3 - att;
  if (FW[att].size) return winCells(att)[0];
  let cands;
  if (FW[def].size) {
    const wc = winCells(def);
    if (wc.length !== 1) return -1;
    cands = wc;                                   // kötelező védés — csak akkor jó, ha maga is fenyegetés
  } else {
    const r = vcf(att, 12);
    if (r >= 0) return r;
    cands = fourMoves(att).concat(threeMoves(att, 12));
  }
  if (depth <= 0) return -1;
  for (const c of cands) {
    place(c, att);
    let ok = false;
    if (FW[att].size) {
      const w = winCells(att);
      if (w.length >= 2) ok = true;
      else { place(w[0], def); ok = !winner && vct(att, depth - 1) >= 0; undo(w[0]); }
    } else {
      const J = inThree(c, att) ? threatJ(lineCells(c, att), att) : [];
      if (J.length) {
        // a védő minden válaszára (fenyegetést megszüntető lépés vagy saját négyes) kell, hogy legyen folytatás
        ok = true;
        for (const f of defenses(J, att)) {
          place(f, def);
          const r = winner ? -1 : vct(att, depth - 1);
          undo(f);
          if (r < 0) { ok = false; break; }
        }
      }
    }
    undo(c);
    if (ok) return c;
  }
  return -1;
}

const key = () => hHi * 2097152 + (hLo >>> 11);

// last: az ellenfél előző lépése (-1, ha nincs) — ha az fenyegetés volt, csak a valódi védekezések jönnek szóba
function search(depth, alpha, beta, ply, me, last) {
  if ((++nodes & 1023) === 0 && Date.now() > deadline) throw TO;
  if (winner) return -(WIN - ply);
  const op = 3 - me;
  if (FW[me].size) return WIN - ply - 1;
  let moves, forced = false, threat = false;
  if (FW[op].size) {
    moves = winCells(op);
    if (moves.length > 1) return -(WIN - ply - 2);
    forced = true;                                // kényszer-védés: nem fogyaszt mélységet
  } else {
    const J = last >= 0 && inThree(last, op) ? threatJ(lineCells(last, op), op) : [];
    if (J.length) {
      moves = defenses(J, op);
      if (!moves.length) return -(WIN - ply - 3);   // nyitott négyes jön, nincs védés
      threat = true;                                // a horizonton túl is megnézi a védést
    } else if (depth <= 0) return me === 1 ? score : -score;
  }
  if (ply >= MAXPLY) return me === 1 ? score : -score;
  const k = key(), e = TT.get(k);
  let ttm = -1;
  if (e) {
    ttm = e.m;
    if (e.d >= depth) {
      if (e.f === 0) return e.v;
      if (e.f === 1 && e.v >= beta) return e.v;
      if (e.f === 2 && e.v <= alpha) return e.v;
    }
  }
  if (!forced) {
    if (!threat) moves = genMoves(ply < 2 ? 14 : ply < 4 ? 10 : 8);
    else if (moves.length > 1) moves.sort((a, b) => CS[b] - CS[a]);
    if (ttm >= 0 && !G[ttm]) { const j = moves.indexOf(ttm); if (j > 0 || (j < 0 && !threat)) { if (j > 0) moves.splice(j, 1); moves.unshift(ttm); } }
  }
  if (!moves.length) return 0;
  const a0 = alpha, nd = forced ? depth : depth - 1;
  let best = -INF, bm = moves[0];
  for (const m of moves) {
    place(m, me);
    const v = -search(nd, -beta, -alpha, ply + 1, op, m);
    undo(m);
    if (v > best) { best = v; bm = m; if (v > alpha) { alpha = v; if (alpha >= beta) break; } }
  }
  if (Math.abs(best) < WIN - 1000) TT.set(k, { d: depth, v: best, f: best <= a0 ? 2 : best >= beta ? 1 : 0, m: bm });
  else TT.set(k, { d: -1, v: 0, f: 0, m: bm });
  return best;
}

// 1. fázis: azonnali/kényszerített nyerés keresése, ellenfél-fenyegetés szűrése → gyökér-jelöltek
function pre(moves, timeMs, t0) {
  setup(moves);
  const me = moves.length % 2 === 0 ? 1 : 2, op = 3 - me;
  const xy = i => [i % N + ox, ((i / N) | 0) + oy];
  if (winner) return { final: true, over: true };
  if (!moves.length) return { final: true, move: [0, 0], kind: 'open', score: 0 };
  if (FW[me].size) return { final: true, move: xy(winCells(me)[0]), kind: 'win', score: WIN - 1 };
  let roots = null, kind = 'search';
  if (FW[op].size) {
    roots = winCells(op);
    if (roots.length > 1) return { final: true, move: xy(roots[0]), kind: 'lost', score: -(WIN - 2) };
    kind = 'block';
  }
  const guard = (budget, fn) => { deadline = t0 + timeMs * budget; vn = 0; vlimit = 2e6; try { return fn(); } catch (e) { if (e !== TO) throw e; setup(moves); return null; } };
  const deepVct = (c, maxD) => { for (let d = 1; d <= maxD; d++) { vn = 0; if (vct(c, d) >= 0) return d; } return -1; };

  // saját kényszerített nyerés: előbb négyesekkel (VCF), aztán hármasokkal is (VCT)
  let r = guard(0.08, () => vcf(me, 24));
  if (r != null && r >= 0) return { final: true, move: xy(r), kind: 'vcf', score: WIN - 500 };
  r = guard(0.22, () => { for (let d = 1; d <= 12; d++) { vn = 0; const m = vct(me, d); if (m >= 0) return m; } return -1; });
  if (r != null && r >= 0) return { final: true, move: xy(r), kind: 'vct', score: WIN - 500 };

  // ellenfél fenyegetése: ha "passzolnék", nyerne-e? akkor csak a védő lépések maradnak
  if (!roots) roots = genMoves(24);
  if (kind !== 'block') {
    const td = guard(0.28, () => vcf(op, 24) >= 0 ? 0 : deepVct(op, 8));
    if (td != null && td >= 0) {
      kind = 'defend';
      for (const f of fourMoves(me)) if (!roots.includes(f)) roots.push(f);   // ellen-négyes is védekezés
      deadline = t0 + timeMs * 0.4;
      const safe = [];
      let i = 0;
      try {
        for (; i < roots.length; i++) {
          const c = roots[i];
          place(c, me); vn = 0; vlimit = 1e5;
          const bad = vcf(op, 24) >= 0 || (td > 0 && vct(op, td + 1) >= 0);
          undo(c);
          if (!bad) safe.push(c);
        }
      } catch (e) { if (e !== TO) throw e; setup(moves); }
      const nr = safe.concat(roots.slice(i));   // időtúllépésnél az ellenőrizetlenek is maradnak
      if (nr.length) roots = nr;
    }
  }
  return { final: false, roots: roots.map(xy), kind };
}

// 2. fázis: adott gyökér-lépések alfa-béta keresése adott mélységre (több szál esetén szeletenként)
function searchRoots(moves, depth, roots, dl, alpha0) {
  const sig = moves.join(';');
  if (sig !== ttSig || TT.size > 3e6) { TT = new Map(); ttSig = sig; }
  setup(moves);
  const me = moves.length % 2 === 0 ? 1 : 2, op = 3 - me;
  deadline = dl; nodes = 0;
  const res = [];
  let alpha = alpha0 == null ? -INF : alpha0;   // ismert alsó korlát (a legjobb lépés értéke) → több vágás
  try {
    for (const [x, y] of roots) {
      const m = (y - oy) * N + (x - ox);
      place(m, me);
      const v = -search(depth - 1, -INF, -alpha, 1, op, m);
      undo(m);
      res.push([x, y, v]);
      if (v > alpha) alpha = v;
    }
  } catch (e) { if (e !== TO) throw e; return { timeout: true, nodes }; }
  return { res, nodes };
}

// puzzle: van-e a lépésre következőnek kikényszerített nyerése (VCF, aztán VCT)? csomópont-limittel, hogy gyenge gépen is ugyanazt adja
function winCheck(moves, vctMax = 6) {
  setup(moves);
  if (winner) return { win: false, over: true };
  const me = moves.length % 2 === 0 ? 1 : 2, xy = i => [i % N + ox, ((i / N) | 0) + oy];
  deadline = Date.now() + 8000; vn = 0; vlimit = 1e6;
  try {
    let r = vcf(me, 24);
    if (r >= 0) return { win: true, move: xy(r), kind: 'vcf' };
    for (let d = 1; d <= vctMax; d++) { vn = 0; r = vct(me, d); if (r >= 0) return { win: true, move: xy(r), kind: 'vct', depth: d }; }
  } catch (e) { if (e !== TO) throw e; }
  return { win: false };
}
function handle(m) { if (m.cmd === 'win') return winCheck(m.moves); return m.cmd === 'pre' ? pre(m.moves, m.time, m.t0) : searchRoots(m.moves, m.depth, m.roots, m.deadline, m.alpha); }
onmessage = e => postMessage(Object.assign({ rid: e.data.rid }, handle(e.data)));
