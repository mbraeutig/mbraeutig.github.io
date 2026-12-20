// Pattern-Bibliothek und Übungsfall-Generator.
// Ein Übungsfall entsteht aus dem gelösten Würfel durch Züge, die nur die Phase des Patterns
// und spätere Phasen durcheinanderbringen. Der Fall wird so lange neu erzeugt, bis der Löser
// als erstes Pattern genau das gewünschte zeigt.
(function (G) {
  const C = G.Cube || (typeof require !== 'undefined' ? require('./cube.js') : null);
  const { applySeq, invTok, tokN, toks, solve, SOLVED_STATE } = C;
  const inv = s => toks(s).reverse().map(invTok).join(' ');
  const A = {
    FRU: "F R U R' U' F'", SUNE: "R U R' U R U2 R' U", NIK: "U R U' L' U R' U' L",
    TW: "R' D' R D R' D' R D U R' D' R D R' D' R D R' D' R D R' D' R D U'",
    RA: "U R U' R' U' F' U F", LA: "U' L' U L U F U' F'", SEXY: "R U R' U'"
  };
  const pick = (a, r) => a[(r() * a.length) | 0];
  const UU = ['', 'U', 'U2', "U'"], YY = ['', 'y', 'y2', "y'"];
  const run = (pool, n, r) => { const o = []; for (let i = 0; i < n; i++) o.push(pick(YY, r), pick(UU, r), pick(pool, r)); o.push(pick(UU, r)); return o.join(' '); };
  const LL = (r, n = 4) => run([A.TW, A.NIK, inv(A.NIK), A.SUNE, inv(A.SUNE), A.FRU, inv(A.FRU)], n, r);
  const MID = r => LL(r, 2) + ' ' + run([A.RA, A.LA, inv(A.RA), inv(A.LA)], 3, r);
  const CORN = r => MID(r) + ' ' + run([A.SEXY, A.SEXY + ' ' + A.SEXY, inv(A.SEXY), inv(A.SEXY + ' ' + A.SEXY)], 3, r);
  const trig = r => pick(["R U R'", "R U' R'", "R U2 R'", "F' U F", "F' U' F", "F' U2 F"], r);
  const pair = r => { const o = [pick(YY, r)]; const n = 2 + ((r() * 2) | 0); for (let i = 0; i < n; i++) o.push(pick(UU, r), trig(r)); return o.join(' '); };
  const LEVEL = {
    full: r => C.scramble(22, r),
    daisy: r => CORN(r) + ' ' + ['F2', 'R2', 'B2', 'L2'].map(m => pick(UU, r) + ' ' + m).join(' ') + ' ' + pick(UU, r),
    corn: CORN, mid: MID, ll: LL,
    edges: r => run([A.TW, A.NIK, inv(A.NIK), A.SUNE, inv(A.SUNE)], 4, r),
    corners: r => run([A.TW, A.NIK, inv(A.NIK)], 3, r),
    tw: r => run([A.TW], 2, r),
    pair: r => LL(r, 2) + ' ' + pair(r),
    pair2: r => LL(r, 2) + ' ' + pair(r) + ' ' + pair(r) + ' ' + pair(r)
  };

  // Ganze-Würfel-Drehungen y in normale Züge umrechnen, damit man den Fall am echten Würfel einstellen kann
  const YMAP = { F: 'R', R: 'B', B: 'L', L: 'F', U: 'U', D: 'D' };
  function stripY(seq) {
    let ry = 0; const out = [];
    for (const t of toks(seq)) {
      if (t[0] === 'y') { ry = (ry + tokN(t)) % 4; continue; }
      let f = t[0]; for (let i = 0; i < ry; i++) f = YMAP[f];
      out.push(f + t.slice(1));
    }
    const s = [];
    for (const t of out) {
      const L = s[s.length - 1];
      if (L && L[0] === t[0]) { const n = (tokN(L) + tokN(t)) % 4; s.pop(); if (n) s.push(t[0] + ['', '', '2', "'"][n]); }
      else s.push(t);
    }
    return s.join(' ');
  }

  const LIB = [
    { id: 'petal', m: 'beginner', ph: 1, n: 'Blütenblatt hochholen', lvl: 'full', free: true },
    { id: 'drop', m: 'beginner', ph: 2, n: 'Herunterklappen', lvl: 'daisy' },
    { id: 'c1', m: 'beginner', ph: 3, n: 'Eindrehen ×1', lvl: 'corn', q: 'corner' },
    { id: 'c3', m: 'beginner', ph: 3, n: 'Eindrehen ×3', lvl: 'corn', q: 'corner' },
    { id: 'c5', m: 'beginner', ph: 3, n: 'Eindrehen ×5', lvl: 'corn', q: 'corner' },
    { id: 'cout', m: 'beginner', ph: 3, n: 'Ecke herausholen', lvl: 'corn', q: 'corner' },
    { id: 'mr', m: 'beginner', ph: 4, n: 'Rechts einsetzen', lvl: 'mid', q: 'mid' },
    { id: 'ml', m: 'beginner', ph: 4, n: 'Links einsetzen', lvl: 'mid', q: 'mid' },
    { id: 'mout', m: 'beginner', ph: 4, n: 'Kante herausholen', lvl: 'mid', q: 'mid' },
    { id: 'dot', m: 'both', ph: 5, n: 'Punkt', lvl: 'll', q: 'cross' },
    { id: 'angle', m: 'both', ph: 5, n: 'Winkel', lvl: 'll', q: 'cross' },
    { id: 'line', m: 'both', ph: 5, n: 'Linie', lvl: 'll', q: 'cross' },
    { id: 'edges', m: 'both', ph: 6, n: 'Kanten tauschen', lvl: 'edges' },
    { id: 'corners', m: 'both', ph: 7, n: 'Ecken tauschen', lvl: 'corners' },
    { id: 'tw2', m: 'both', ph: 8, n: 'Ecke drehen ×2', lvl: 'tw', q: 'tw' },
    { id: 'tw4', m: 'both', ph: 8, n: 'Ecke drehen ×4', lvl: 'tw', q: 'tw' },
    { id: 'rt', m: 'f2l', ph: 9, n: 'Rechts-Trigger', lvl: 'pair', q: 'f2l', free: true },
    { id: 'ft', m: 'f2l', ph: 9, n: 'Vorne-Trigger', lvl: 'pair', q: 'f2l', free: true },
    { id: 'rx', m: 'f2l', ph: 9, n: 'Stein herausholen', lvl: 'pair2', ok: ['rx', 'fx'], free: true }
  ];
  // Antwortmöglichkeiten im Übungsmodus
  const QUIZ = {
    corner: { q: 'Die weiße Ecke: was ist jetzt dran?', o: [['c1', '1× eindrehen'], ['c3', '3× eindrehen'], ['c5', '5× eindrehen'], ['cout', 'Erst herausholen']] },
    mid: { q: 'Die Kante: wohin geht sie?', o: [['mr', 'Rechts einsetzen'], ['ml', 'Links einsetzen'], ['mout', 'Erst herausholen']] },
    cross: { q: 'Welcher Fall liegt oben?', o: [['dot', 'Punkt'], ['angle', 'Winkel'], ['line', 'Linie']] },
    tw: { q: "Wie oft R' D' R D?", o: [['tw2', '2×'], ['tw4', '4×']] },
    f2l: { q: 'Welcher Trigger kommt jetzt?', o: [['r', 'Rechts-Trigger'], ['f', 'Vorne-Trigger']] }
  };
  // Zu welcher Quizgruppe ein Block gehört und welche Antwort richtig ist
  function quizOf(id) {
    if (!id) return null;
    if (/^[rf][tx]$/.test(id)) return { g: 'f2l', a: id[0] };
    for (const g in QUIZ) if (QUIZ[g].o.some(o => o[0] === id)) return { g, a: id };
    return null;
  }

  function generate(entry, method, r = Math.random) {
    const ok = entry.ok || [entry.id];
    for (let tries = 0; tries < 800; tries++) {
      const seq = stripY(LEVEL[entry.lvl](r));
      const s = applySeq(SOLVED_STATE, seq);
      const sol = solve(s, method);
      const first = sol.blocks.find(B => B.k === 'alg');
      if (first && ok.includes(first.id)) {
        if (entry.id === 'drop' && sol.blocks.some(B => B.id === 'petal')) continue;
        return { seq, state: s, tries };
      }
    }
    return null;
  }

  // Lernstand je Pattern. Stufen: 0 Neu, 1 Kennengelernt (einmal ganz gesehen), 2 Erkannt (2× in Folge
  // richtig im Quiz; ohne Quiz sofort), 3 Selbst gedreht (2× fehlerfrei mit sichtbaren Zügen),
  // 4 Auswendig (2× fehlerfrei ohne Anzeige). Pattern ohne feste Zugfolge (free) enden bei Stufe 3.
  // Ein Fehler setzt die Serie zurück; falsch im Quiz oder auswendig kostet die jeweilige Stufe.
  const STAGES = ['Neu', 'Kennengelernt', 'Erkannt', 'Selbst gedreht', 'Auswendig'];
  const libId = id => (id === 'fx' ? 'rx' : id);
  const entryOf = id => LIB.find(e => e.id === libId(id));
  const maxStage = e => (e && e.free ? 3 : 4);
  const blank = () => ({ seen: false, qs: 0, rk: false, hs: 0, sd: false, as: 0, aw: false, err: 0, t: 0 });
  function stage(p, e) {
    if (!p || !p.seen) return 0;
    if (!p.rk && quizOf(e.id)) return 1;
    if (!p.sd) return 2;
    if (maxStage(e) === 3 || !p.aw) return 3;
    return 4;
  }
  // Alle Änderungen liefern ein neues Objekt (der Aufrufer speichert)
  const LEARN = {
    seen: p => Object.assign(blank(), p, { seen: true, t: Date.now() }),
    quiz(p, ok) {
      const q = Object.assign(blank(), p, { t: Date.now() });
      if (ok) { q.qs++; if (q.qs >= 2) q.rk = true; } else { q.qs = 0; q.rk = false; q.err++; }
      return q;
    },
    self(p, ok, hidden) {
      const q = Object.assign(blank(), p, { seen: true, t: Date.now() });
      if (hidden) { if (ok) { q.as++; if (q.as >= 2) q.aw = true; } else { q.as = 0; q.aw = false; q.err++; } }
      else if (ok) { q.hs++; if (q.hs >= 2) q.sd = true; } else { q.hs = 0; q.err++; }
      return q;
    },
    // Unsicherstes Pattern: niedrigste Stufe (relativ zum Ziel), dann mehr Fehler, dann am längsten nicht geübt
    weakest(map, entries) {
      const key = e => { const p = map[e.id]; return [stage(p, e) >= maxStage(e) ? 1 : 0, stage(p, e), -(p ? p.err : 0), p ? p.t : 0]; };
      return entries.slice().sort((a, b) => { const x = key(a), y = key(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; })[0] || null;
    }
  };

  const api = { LIB, QUIZ, quizOf, generate, stripY, STAGES, libId, entryOf, maxStage, stage, LEARN };
  if (typeof module !== 'undefined') module.exports = api; else G.Patterns = api;
})(typeof window !== 'undefined' ? window : this);
