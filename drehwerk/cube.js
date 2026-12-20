// Würfel-Logik: Modell, Züge, Prüfung und Löser nach der Anfängermethode.
// Facelet-Reihenfolge: U R F D L B, je 9 Felder (Kociemba-Format).
(function (G) {
  const FACES = 'URFDLB';
  const NAMES = { W: 'Weiß', Y: 'Gelb', G: 'Grün', B: 'Blau', R: 'Rot', O: 'Orange' };

  function geo(i) {
    const f = FACES[(i / 9) | 0], k = i % 9, r = (k / 3) | 0, c = k % 3;
    switch (f) {
      case 'U': return { p: [c - 1, 1, r - 1], n: [0, 1, 0] };
      case 'R': return { p: [1, 1 - r, 1 - c], n: [1, 0, 0] };
      case 'F': return { p: [c - 1, 1 - r, 1], n: [0, 0, 1] };
      case 'D': return { p: [c - 1, -1, 1 - r], n: [0, -1, 0] };
      case 'L': return { p: [-1, 1 - r, c - 1], n: [-1, 0, 0] };
      case 'B': return { p: [1 - c, 1 - r, -1], n: [0, 0, -1] };
    }
  }
  const GEO = [...Array(54)].map((_, i) => geo(i));
  const key = (p, n) => p.join() + '|' + n.join();
  const IDX = {};
  GEO.forEach((g, i) => (IDX[key(g.p, g.n)] = i));
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  // Drehung um -90° um die Achse n (im Uhrzeigersinn, von n aus gesehen)
  const rot = (v, n) => { const c = cross(n, v), d = dot(n, v); return [n[0] * d - c[0], n[1] * d - c[1], n[2] * d - c[2]]; };

  const AX = { U: [0, 1, 0], D: [0, -1, 0], R: [1, 0, 0], L: [-1, 0, 0], F: [0, 0, 1], B: [0, 0, -1], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
  const BASE = {};
  for (const m in AX) {
    const n = AX[m], whole = m === m.toLowerCase();
    BASE[m] = GEO.map((g, i) => (whole || dot(g.p, n) === 1 ? IDX[key(rot(g.p, n), rot(g.n, n))] : i));
  }
  const tokN = t => (t[1] === "'" ? 3 : t[1] === '2' ? 2 : 1);
  const PERM = {};
  for (const m in BASE) {
    let P = [...Array(54).keys()];
    for (let q = 1; q <= 3; q++) {
      P = P.map(j => BASE[m][j]);
      PERM[m + ['', '', '2', "'"][q]] = P.slice();
    }
  }
  const toks = seq => (seq || '').split(' ').filter(Boolean);
  function applyTok(s, t) { const P = PERM[t], o = new Array(54); for (let i = 0; i < 54; i++) o[P[i]] = s[i]; return o; }
  const applySeq = (s, seq) => toks(seq).reduce(applyTok, s);
  const invTok = t => t[0] + (tokN(t) === 2 ? '2' : tokN(t) === 3 ? '' : "'");
  const mkTok = (f, n) => f + ['', '', '2', "'"][n];

  const EDGES = [[5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25], [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14]];
  const CORNERS = [[8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11], [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51]];
  const ctr = (s, i) => s[((i / 9) | 0) * 9 + 4];
  const SOLVED = FACES.split('').map(f => 'X'.repeat(9)).join('');
  const isSolved = s => s.every((c, i) => c === ctr(s, i));
  const setKey = a => a.slice().sort().join('');
  const findPiece = (s, list, cols) => { const k = setKey(cols); return list.findIndex(p => setKey(p.map(i => s[i])) === k); };
  const pieceOk = (s, p) => p.every(i => s[i] === ctr(s, i));
  const pieceName = cols => cols.map(c => NAMES[c] || c).join('-');

  function validate(s) {
    const msgs = [];
    const cnt = {};
    s.forEach(c => (cnt[c] = (cnt[c] || 0) + 1));
    for (const c in NAMES) if ((cnt[c] || 0) !== 9) msgs.push(`${NAMES[c]}: ${cnt[c] || 0} statt 9 Felder`);
    if (msgs.length) return { ok: false, msgs };
    const cen = FACES.split('').map((f, k) => s[k * 9 + 4]);
    if (new Set(cen).size !== 6) return { ok: false, msgs: ['Zwei Seiten haben dieselbe Mittelfarbe'] };
    const opp = { U: 'D', D: 'U', R: 'L', L: 'R', F: 'B', B: 'F' };
    const solvedCol = i => cen[(i / 9) | 0];
    const cp = [], co = [], ep = [], eo = [];
    const cKeys = CORNERS.map(p => setKey(p.map(solvedCol)));
    const eKeys = EDGES.map(p => setKey(p.map(solvedCol)));
    CORNERS.forEach((p, pos) => {
      const cols = p.map(i => s[i]), j = cKeys.indexOf(setKey(cols));
      if (j < 0) msgs.push(`Ecke ${pieceName(cols)} gibt es nicht`);
      cp.push(j); co.push(cols.findIndex(c => c === cen[0] || c === cen[3]));
    });
    EDGES.forEach((p, pos) => {
      const cols = p.map(i => s[i]), j = eKeys.indexOf(setKey(cols));
      if (j < 0) msgs.push(`Kante ${pieceName(cols)} gibt es nicht`);
      ep.push(j); if (j >= 0) eo.push(cols[0] === solvedCol(EDGES[j][0]) ? 0 : 1);
    });
    if (msgs.length) return { ok: false, msgs };
    if (new Set(cp).size < 8) msgs.push('Eine Ecke kommt doppelt vor');
    if (new Set(ep).size < 12) msgs.push('Eine Kante kommt doppelt vor');
    if (msgs.length) return { ok: false, msgs };
    if (co.reduce((a, b) => a + b, 0) % 3) msgs.push('Eine Ecke ist verdreht (so nicht lösbar – oft ein Scanfehler oder eine herausgedrehte Ecke)');
    if (eo.reduce((a, b) => a + b, 0) % 2) msgs.push('Eine Kante ist gekippt (so nicht lösbar – oft ein Scanfehler)');
    const par = p => { let n = 0; const seen = []; p.forEach((_, i) => { if (seen[i]) return; let j = i, l = 0; while (!seen[j]) { seen[j] = 1; j = p[j]; l++; } n += l - 1; }); return n % 2; };
    if (!msgs.length && par(cp) !== par(ep)) msgs.push('Zwei Steine sind vertauscht (so nicht lösbar – oft ein Scanfehler)');
    return { ok: !msgs.length, msgs };
  }

  const M18 = [];
  for (const f of 'FRLBUD') M18.push(f, f + "'", f + '2');
  function search(s0, moves, goal, maxD) {
    const path = [];
    const dfs = (st, d, last) => {
      if (d === 0) return goal(st);
      for (const m of moves) {
        if (m[0] === last) continue;
        path.push(m);
        if (dfs(applyTok(st, m), d - 1, m[0])) return true;
        path.pop();
      }
      return false;
    };
    for (let d = 0; d <= maxD; d++) if (dfs(s0, d, null)) return path.join(' ');
    return null;
  }

  const PHASES = [
    { n: 'Würfel halten', d: 'Weiß nach unten, Gelb nach oben. Diese Haltung bleibt bis zum Schluss.' },
    { n: 'Gänseblümchen', d: 'Die vier weißen Kanten kommen nach oben rund um die gelbe Mitte, wie Blütenblätter um eine gelbe Blüte.' },
    { n: 'Weißes Kreuz', d: 'Jedes Blütenblatt wird über seine passende Seitenmitte gedreht und mit einer Doppeldrehung nach unten geklappt.' },
    { n: 'Weiße Ecken', d: "Jede weiße Ecke kommt oben über ihren Platz (vorne rechts) und wird mit R U R' U' eingedreht, bis sie sitzt." },
    { n: 'Mittlere Ebene', d: 'Kanten ohne Gelb wandern von oben in die mittlere Ebene, mit dem Rechts- oder dem Links-Algorithmus.' },
    { n: 'Gelbes Kreuz', d: "F R U R' U' F' macht aus Punkt, Winkel und Linie ein gelbes Kreuz." },
    { n: 'Gelbe Kanten', d: "R U R' U R U2 R' U tauscht die oberen Kanten, bis jede zu ihrer Seitenmitte passt." },
    { n: 'Gelbe Ecken platzieren', d: "U R U' L' U R' U' L tauscht drei Ecken, bis jede an ihrem Platz steht. Verdreht sein dürfen sie noch." },
    { n: 'Gelbe Ecken drehen', d: "R' D' R D dreht die Ecke vorne rechts oben, bis Gelb oben ist. Unten wird es dabei kurz chaotisch, das löst sich am Ende von selbst." },
    { n: 'F2L-Paare', d: "Weiße Ecke und passende Mittelkante werden oben zu einem Paar zusammengebaut und gemeinsam ins Fach vorne rechts gesetzt. Grundbausteine: R U R' und F' U F, mit U-Drehungen dazwischen." }
  ];
  const METHODS = {
    beginner: { n: 'Anfängermethode', ph: [0, 1, 2, 3, 4, 5, 6, 7, 8] },
    f2l: { n: 'F2L', ph: [0, 1, 2, 9, 5, 6, 7, 8] }
  };

  // F2L: Bausteine, die nur die obere Ebene und das Fach vorne rechts verändern
  const MAC = ['U', 'U2', "U'", "R U R'", "R U2 R'", "R U' R'", "F' U F", "F' U2 F", "F' U' F"];
  const MACP = MAC.map(m => toks(m).reduce((P, t) => P.map(j => PERM[t][j]), [...Array(54).keys()]));
  const applyP = (s, P) => { const o = new Array(54); for (let i = 0; i < 54; i++) o[P[i]] = s[i]; return o; };
  function pairSearch(s0, maxD) {
    const C4 = CORNERS[4], E8 = EDGES[8], path = [];
    const ok = st => pieceOk(st, C4) && pieceOk(st, E8);
    const dfs = (st, d, last) => {
      if (d === 0) return ok(st);
      for (let k = 0; k < MAC.length; k++) {
        if (k < 3 && last >= 0 && last < 3) continue; // keine zwei U-Drehungen hintereinander
        if (k >= 3 && last >= 3 && ((k / 3) | 0) === ((last / 3) | 0)) continue;
        path.push(k);
        if (dfs(applyP(st, MACP[k]), d - 1, k)) return true;
        path.pop();
      }
      return false;
    };
    for (let d = 0; d <= maxD; d++) if (dfs(s0, d, -1)) return path.map(k => MAC[k]);
    return null;
  }
  function simplify(list) {
    const out = [];
    for (const t of list) {
      const L = out[out.length - 1];
      if (L && L[0] === t[0]) { const n = (tokN(L) + tokN(t)) % 4; out.pop(); if (n) out.push(mkTok(t[0], n)); }
      else out.push(t);
    }
    return out.join(' ');
  }

  const UK = ['', 'U', 'U2', "U'"], YK = ['', 'y', 'y2', "y'"];

  const MEM = {
    sexy: "R U R' U': rechte Seite hoch, oben nach links, rechte Seite runter, oben zurück. Weiß zeigt nach rechts: 1×, nach oben: 3×, nach vorne: 5×.",
    out: "R U R' U' einmal: die Ecke kommt aus dem Fach nach oben, danach wird sie normal eingedreht.",
    right: "U R U' R' U' F' U F. Erst weg vom Ziel (U), dann holt R U' R' die Ecke hoch, U' F' U F setzt Ecke und Kante gemeinsam ein.",
    left: "U' L' U L U F U' F'. Das Spiegelbild vom Rechts-Pattern: erst weg vom Ziel (U'), dann L' U L, dann U F U' F'.",
    fru: "F, dann R U R' U', dann F' zurück. Danach neu hinschauen und wiederholen, bis das Kreuz steht.",
    sune: "R U R' U R U2 R' U: rechts hoch, oben, rechts runter, oben, rechts hoch, oben doppelt, rechts runter, oben.",
    nik: "U R U' L' U R' U' L: rechte und linke Seite wechseln sich ab, dazwischen immer oben hin und zurück. Die Ecke vorne rechts oben bleibt stehen.",
    rdrd: "R' D' R D: rechte Seite runter, unten, rechte Seite hoch, unten zurück. Gelb zeigt nach rechts: 2×, nach vorne: 4×. Danach nur oben mit U weiterdrehen, nie den ganzen Würfel.",
    rtrig: "R U R' (oder R U' R', R U2 R'): rechte Seite hoch öffnet das Fach vorne rechts, oben drehen, rechte Seite runter schließt es wieder.",
    ftrig: "F' U F (oder F' U' F, F' U2 F): derselbe Trick von vorne. Fach öffnen, oben drehen, Fach schließen."
  };
  const DIRW = (t, w) => (t[8] === w ? 'nach oben' : t[9] === w ? 'nach rechts' : 'nach vorne');

  function solve(start, method) {
    let s = start.slice();
    const out = [], blocks = [];
    let ph = 0, txt = '', sn = 0, foc = { p: [], tgt: false };
    // Ein Aufruf = ein Block. Ohne Angabe ist es ein Ausricht-Block (U, y); direkt aufeinanderfolgende verschmelzen.
    const mv = (seq, B) => {
      const tk = toks(seq); if (!tk.length) return;
      B = B || { n: 'Ausrichten', k: 'setup' };
      const L = blocks[blocks.length - 1];
      let b;
      if (B.k === 'setup' && L && L.k === 'setup' && L.sn === sn && L.ph === ph && out.length && out[out.length - 1].b === blocks.length - 1) b = blocks.length - 1;
      else { b = blocks.length; blocks.push({ id: B.id || '', n: B.n, k: B.k, rec: B.rec || '', mem: B.mem || '', foc, ph, txt, sn }); }
      for (const t of tk) { s = applyTok(s, t); out.push({ t, ph, txt, b, sn }); }
    };
    const first = (arr, fn) => { for (let k = 0; k < arr.length; k++) { const t = applySeq(s, arr[k]); if (fn(t)) return k; } return -1; };
    const N = c => NAMES[c] || c;

    // 0 Haltung
    let best = null;
    for (const a of ['', 'x', 'x2', "x'", 'z', "z'"]) for (const b of YK) {
      const seq = (a + ' ' + b).trim(), t = applySeq(s, seq);
      const sc = (t[31] === 'W' ? 2 : 0) + (t[22] === 'G' ? 1 : 0) - toks(seq).length * 0.01;
      if (!best || sc > best.sc) best = { seq, sc };
    }
    if (best.seq) { sn++; txt = 'Würfel drehen: Weiß nach unten, Gelb nach oben'; mv(best.seq, { n: 'Würfel halten', k: 'setup' }); }
    const wh = s[31], ye = s[4];

    // 1 Gänseblümchen
    ph = 1;
    const crossOk = st => [4, 5, 6, 7].every(e => pieceOk(st, EDGES[e]));
    const petals = st => [1, 3, 5, 7].filter(i => st[i] === wh);
    const partner = i => { for (const e of EDGES) { if (e[0] === i) return e[1]; if (e[1] === i) return e[0]; } };
    if (!crossOk(s)) {
      let g = 0;
      while (petals(s).length < 4 && g++ < 8) {
        const p0 = petals(s).length;
        const seq = search(s, M18, st => petals(st).length > p0, 6);
        const t = applySeq(s, seq);
        const before = petals(s).map(i => s[partner(i)]);
        const nc = petals(t).map(i => t[partner(i)]).find(c => !before.includes(c));
        sn++; txt = `Weiß-${N(nc)} nach oben ans Gänseblümchen`;
        foc = { p: [[wh, nc]], tgt: false };
        mv(seq, { id: 'petal', n: 'Blütenblatt hochholen', k: 'alg', rec: `Die Kante Weiß-${N(nc)} kommt nach oben neben die gelbe Mitte, mit Weiß nach oben.`, mem: 'Ist der Platz oben schon belegt, zuerst mit U einen freien Platz darüber drehen. Die Blätter oben dürfen sich mitdrehen.' });
      }
      // 2 Weißes Kreuz
      ph = 2;
      const UE = { F: [7, 19], R: [5, 10], B: [1, 46], L: [3, 37] };
      for (const f of 'FRBL') {
        const c = s[FACES.indexOf(f) * 9 + 4], [u, sd] = UE[f];
        const k = first(UK, t => t[u] === wh && t[sd] === c);
        if (k < 0) continue;
        sn++; txt = `Weiß-${N(c)}: mit U über die ${N(c)}e Mitte drehen, dann ${f}2`;
        foc = { p: [[wh, c]], tgt: true };
        mv(UK[k]);
        mv(f + '2', { id: 'drop', n: 'Herunterklappen', k: 'alg', rec: `Das Blatt zeigt an der Seite ${N(c)} und steht genau über der ${N(c)}en Mitte. Diese Seite zweimal drehen, dann sitzt die Kante unten im weißen Kreuz.`, mem: 'Erst Farbe an Mitte, dann die Seite zweimal drehen.' });
      }
    }

    let g = 0;
    if (method === 'f2l') {
      // 9 F2L-Paare
      ph = 9;
      const slots = [[4, 8], [5, 9], [6, 10], [7, 11]];
      const slotOk = st => slots.filter(([c, e]) => pieceOk(st, CORNERS[c]) && pieceOk(st, EDGES[e])).length;
      const macBlock = (k, B) => k < 3 ? undefined : { id: (k < 6 ? 'r' : 'f') + (B ? 'x' : 't'), n: B + (k < 6 ? 'Rechts-Trigger' : 'Vorne-Trigger'), k: 'alg', rec: '', mem: k < 6 ? MEM.rtrig : MEM.ftrig };
      while (slotOk(s) < 4 && g++ < 12) {
        let best = null;
        for (let m = 0; m < 4; m++) {
          const t = applySeq(s, YK[m]);
          if (pieceOk(t, CORNERS[4]) && pieceOk(t, EDGES[8])) continue;
          const cc = CORNERS[4].map(i => ctr(t, i)), ec = EDGES[8].map(i => ctr(t, i));
          const cp = findPiece(t, CORNERS, cc), ep = findPiece(t, EDGES, ec);
          if (!(cp < 4 || cp === 4) || !(ep < 4 || ep === 8)) continue;
          const seq = pairSearch(t, 7);
          if (!seq) continue;
          const len = toks(seq.join(' ')).length + (m ? 1 : 0);
          if (!best || len < best.len) best = { m, seq, len, cc, ec };
        }
        if (best) {
          const cn = pieceName([wh, ...best.cc.filter(x => x !== wh)]), en = pieceName(best.ec);
          sn++; txt = `Paar ${cn}: Fach nach vorne rechts, Ecke und Kante oben zusammenbauen und gemeinsam einsetzen`;
          foc = { p: [best.cc, best.ec], tgt: true };
          const rec = `Ecke ${cn} und Kante ${en} gehören ins Fach vorne rechts. Mit U und den Triggern werden sie oben zu einem Paar verbunden und dann gemeinsam eingesetzt.`;
          mv(YK[best.m]);
          for (const mac of best.seq) { const k = MAC.indexOf(mac), B = macBlock(k, ''); if (B) B.rec = rec; mv(mac, B); }
          continue;
        }
        const stuck = st => [4, 5, 6, 7].filter(c => !pieceOk(st, CORNERS[c]) && CORNERS[c].some(i => st[i] === wh)).length
          + [8, 9, 10, 11].filter(e => !pieceOk(st, EDGES[e]) && !EDGES[e].some(i => st[i] === ye)).length;
        let ex = null;
        for (let m = 0; m < 4; m++) {
          const t = applySeq(s, YK[m]), n0 = stuck(t);
          if (pieceOk(t, CORNERS[4]) && pieceOk(t, EDGES[8])) continue;
          const path = [];
          const dfs = (st, d) => { if (!d) return stuck(st) < n0 && slotOk(st) >= slotOk(t); for (let k = 0; k < MAC.length; k++) { path.push(k); if (dfs(applyP(st, MACP[k]), d - 1)) return true; path.pop(); } return false; };
          let found = false;
          for (let d = 1; d <= 3 && !found; d++) found = dfs(t, d);
          if (found) { const len = toks(path.map(k => MAC[k]).join(' ')).length + (m ? 1 : 0); if (!ex || len < ex.len) ex = { m, path: path.slice(), len, t }; }
        }
        if (!ex) break;
        sn++; txt = 'Ein Stein steckt im falschen Fach: Fach nach vorne rechts drehen und den Stein nach oben holen';
        foc = { p: [CORNERS[4].map(i => ex.t[i]), EDGES[8].map(i => ex.t[i])].filter(p => !p.includes(ye)), tgt: false };
        mv(YK[ex.m]);
        for (const k of ex.path) { const B = macBlock(k, 'Herausholen: '); if (B) B.rec = 'Ein F2L-Stein steckt im falschen Fach vorne rechts. Der Trigger holt ihn nach oben, ohne fertige Fächer zu stören.'; mv(MAC[k], B); }
      }
    } else {
      // 3 Weiße Ecken
      ph = 3;
      while (![4, 5, 6, 7].every(c => pieceOk(s, CORNERS[c])) && g++ < 12) {
        const locs = [...Array(8).keys()].filter(c => CORNERS[c].some(i => s[i] === wh) && !(c >= 4 && pieceOk(s, CORNERS[c])));
        let c = locs.find(c => c < 4);
        if (c === undefined) {
          c = locs[0];
          const cols = CORNERS[c].map(i => s[i]);
          const m = first(YK, t => findPiece(t, CORNERS, cols) === 4);
          sn++; txt = `Ecke ${pieceName(cols)} sitzt unten falsch: nach vorne rechts drehen, mit R U R' U' herausholen`;
          foc = { p: [cols], tgt: false };
          mv(YK[m]);
          mv("R U R' U'", { id: 'cout', n: 'Herausholen', k: 'alg', rec: `Die Ecke ${pieceName(cols)} sitzt unten vorne rechts, aber falsch. Sie muss erst nach oben.`, mem: MEM.out });
          continue;
        }
        const cols = CORNERS[c].map(i => s[i]), oth = setKey(cols.filter(x => x !== wh));
        const m = first(YK, t => setKey([t[22], t[13]]) === oth);
        let t = applySeq(s, YK[m]);
        const k = UK.findIndex(u => findPiece(applySeq(t, u), CORNERS, cols) === 0);
        t = applySeq(t, UK[k]);
        const dir = DIRW(t, wh);
        let r = 0;
        while (!pieceOk(t, CORNERS[4]) && r < 6) { t = applySeq(t, "R U R' U'"); r++; }
        const nm = pieceName([wh, ...cols.filter(x => x !== wh)]);
        sn++; txt = `Ecke ${nm}: Platz nach vorne rechts, Ecke mit U darüber, dann (R U R' U') ×${r}`;
        foc = { p: [cols], tgt: true };
        mv(YK[m]); mv(UK[k]);
        mv(Array(r).fill("R U R' U'").join(' '), { id: 'c' + r, n: `Eindrehen ×${r}`, k: 'alg', rec: `Die Ecke ${nm} steht oben vorne rechts, direkt über ihrem Platz. Weiß zeigt ${dir}, also ${r}× R U R' U'.`, mem: MEM.sexy });
      }

      // 4 Mittlere Ebene
      ph = 4;
      const RA = "U R U' R' U' F' U F", LA = "U' L' U L U F U' F'";
      g = 0;
      while (![8, 9, 10, 11].every(e => pieceOk(s, EDGES[e])) && g++ < 16) {
        const cand = [...Array(12).keys()].filter(e => { const cl = EDGES[e].map(i => s[i]); return !cl.includes(ye) && !cl.includes(wh) && !(e >= 8 && pieceOk(s, EDGES[e])); });
        let e = cand.find(e => e < 4);
        if (e === undefined) {
          e = cand[0];
          const cols = EDGES[e].map(i => s[i]);
          const m = first(YK, t => findPiece(t, EDGES, cols) === 8);
          sn++; txt = `Kante ${pieceName(cols)} steckt falsch: nach vorne rechts drehen, mit dem Rechts-Pattern herausholen`;
          foc = { p: [cols], tgt: false };
          mv(YK[m]);
          mv(RA, { id: 'mout', n: 'Herausholen (Rechts einsetzen)', k: 'alg', rec: `Die Kante ${pieceName(cols)} steckt vorne rechts in der mittleren Ebene, aber falsch oder gekippt. Das Rechts-Pattern setzt eine beliebige Kante von oben ein und schiebt sie dabei heraus.`, mem: MEM.right });
          continue;
        }
        const d = s[EDGES[e][0]], c = s[EDGES[e][1]];
        const m = first(YK, t => t[22] === c);
        const t = applySeq(s, YK[m]);
        const k = UK.findIndex(u => { const q = applySeq(t, u); return q[7] === d && q[19] === c; });
        const right = t[13] === d;
        sn++; txt = `Kante ${pieceName([c, d])}: ${N(c)} nach vorne, Kante mit U darüber, dann nach ${right ? 'rechts' : 'links'} einsetzen`;
        foc = { p: [[c, d]], tgt: true };
        mv(YK[m]); mv(UK[k]);
        mv(right ? RA : LA, { id: right ? 'mr' : 'ml', n: right ? 'Rechts einsetzen' : 'Links einsetzen', k: 'alg', rec: `Die Kante oben vorne zeigt vorne ${N(c)}, passend zur Mitte vorne. Oben zeigt sie ${N(d)}: Das ist die ${right ? 'rechte' : 'linke'} Mitte, also nach ${right ? 'rechts' : 'links'} einsetzen.`, mem: right ? MEM.right : MEM.left });
      }
    }

    const yEdges = () => EDGES.slice(0, 4).map(p => p.map(i => s[i]));
    const yCorners = () => CORNERS.slice(0, 4).map(p => p.map(i => s[i]));

    // 5 Gelbes Kreuz
    ph = 5;
    const FRU = "F R U R' U' F'";
    g = 0;
    while (g++ < 8) {
      const [b, l, r, f] = [1, 3, 5, 7].map(i => s[i] === ye), n = [b, l, r, f].filter(Boolean).length;
      if (n === 4) break;
      foc = { p: yEdges(), tgt: false };
      if (n === 2 && l && r) { sn++; txt = "Waagerechte Linie: F R U R' U' F'"; mv(FRU, { id: 'line', n: 'Linie', k: 'alg', rec: 'Zwei gegenüberliegende gelbe Kanten bilden eine Linie. Sie liegt waagerecht, von links nach rechts.', mem: MEM.fru }); }
      else if (n === 2 && b && f) { sn++; txt = "Senkrechte Linie: mit U waagerecht drehen, dann F R U R' U' F'"; mv('U'); mv(FRU, { id: 'line', n: 'Linie', k: 'alg', rec: 'Zwei gegenüberliegende gelbe Kanten bilden eine Linie. Sie liegt jetzt waagerecht, von links nach rechts.', mem: MEM.fru }); }
      else if (n === 2) {
        const k = first(UK, t => t[1] === ye && t[3] === ye);
        sn++; txt = "Winkel: mit U nach hinten links drehen (9 und 12 Uhr), dann F R U R' U' F'";
        mv(UK[k]); mv(FRU, { id: 'angle', n: 'Winkel', k: 'alg', rec: 'Zwei benachbarte gelbe Kanten bilden einen Winkel. Er steht hinten links, wie die Uhrzeiger auf 9 und 12.', mem: MEM.fru });
      } else { sn++; txt = "Nur der gelbe Punkt: F R U R' U' F' ergibt einen Winkel"; mv(FRU, { id: 'dot', n: 'Punkt', k: 'alg', rec: 'Oben ist nur die gelbe Mitte gelb, keine gelbe Kante. Das ist der Punkt.', mem: MEM.fru }); }
    }

    // 6 Gelbe Kanten
    ph = 6;
    const SUNE = "R U R' U R U2 R' U";
    const match = st => [[19, 22], [10, 13], [46, 49], [37, 40]].map(([a, b]) => st[a] === st[b]);
    g = 0;
    while (g++ < 8) {
      foc = { p: yEdges(), tgt: true };
      const k4 = first(UK, t => match(t).every(Boolean));
      if (k4 >= 0) { if (k4) { sn++; txt = 'Mit U drehen, bis alle vier Kanten passen'; mv(UK[k4]); } break; }
      let fnd = null;
      for (let k = 0; k < 4 && !fnd; k++) for (let m = 0; m < 4 && !fnd; m++) { const mm = match(applySeq(s, UK[k] + ' ' + YK[m])); if (mm[1] && mm[2]) fnd = [k, m]; }
      if (fnd) { sn++; txt = "Mit U zwei passende Kanten herstellen, diese nach hinten und rechts halten, dann R U R' U R U2 R' U"; mv(UK[fnd[0]]); mv(YK[fnd[1]]); mv(SUNE, { id: 'edges', n: 'Kanten tauschen', k: 'alg', rec: 'Die gelben Kanten hinten und rechts passen schon zu ihren Seitenmitten. Halte sie genau dort, dann tauscht das Pattern die beiden anderen.', mem: MEM.sune }); }
      else { sn++; txt = "Nur gegenüberliegende Kanten passen: R U R' U R U2 R' U einmal ausführen"; mv(SUNE, { id: 'edges', n: 'Kanten tauschen', k: 'alg', rec: 'Es passen nur zwei gegenüberliegende Kanten, oder keine. Einmal ausführen, danach passen zwei benachbarte.', mem: MEM.sune }); }
    }

    // 7 Gelbe Ecken platzieren
    ph = 7;
    const NIK = "U R U' L' U R' U' L";
    const placed = (st, c) => setKey(CORNERS[c].map(i => st[i])) === setKey(CORNERS[c].map(i => ctr(st, i)));
    g = 0;
    while (g++ < 8) {
      if ([0, 1, 2, 3].every(c => placed(s, c))) break;
      foc = { p: yCorners(), tgt: true };
      const m = first(YK, t => placed(t, 0));
      if (m >= 0) { sn++; txt = "Ecke am richtigen Platz nach vorne rechts oben halten, dann U R U' L' U R' U' L"; mv(YK[m]); mv(NIK, { id: 'corners', n: 'Ecken tauschen', k: 'alg', rec: 'Die Ecke vorne rechts oben hat schon ihre drei richtigen Farben, gedreht sein darf sie. Sie bleibt stehen, die anderen drei Ecken wandern im Kreis.', mem: MEM.nik }); }
      else { sn++; txt = "Noch keine Ecke am richtigen Platz: U R U' L' U R' U' L einmal ausführen"; mv(NIK, { id: 'corners', n: 'Ecken tauschen', k: 'alg', rec: 'Noch keine Ecke hat ihre drei richtigen Farben. Einmal ausführen, danach steht mindestens eine richtig.', mem: MEM.nik }); }
    }

    // 8 Gelbe Ecken drehen
    ph = 8;
    const SX = "R' D' R D";
    g = 0;
    while (g++ < 8) {
      if ([0, 2, 6, 8].every(i => s[i] === ye)) break;
      const k = first(UK, t => t[8] !== ye);
      let t = applySeq(s, UK[k]), r = 0;
      const dir = t[9] === ye ? 'nach rechts' : 'nach vorne';
      while (t[8] !== ye && r < 6) { t = applySeq(t, SX); r++; }
      sn++; txt = (k ? 'Mit U die nächste Ecke ohne Gelb oben nach vorne rechts drehen, dann ' : 'Ecke vorne rechts oben: ') + `(R' D' R D) ×${r}`;
      foc = { p: [CORNERS[0].map(i => t[i])], tgt: false };
      mv(UK[k]);
      mv(Array(r).fill(SX).join(' '), { id: 'tw' + r, n: `Ecke drehen ×${r}`, k: 'alg', rec: `Die Ecke vorne rechts oben zeigt Gelb ${dir}, also ${r}× R' D' R D, bis Gelb oben ist.`, mem: MEM.rdrd });
    }
    const kf = first(UK, isSolved);
    foc = { p: [], tgt: false };
    if (kf > 0) { sn++; txt = 'Obere Ebene ausrichten: fertig!'; mv(UK[kf]); }
    if (!isSolved(s)) throw new Error('Lösung fehlgeschlagen');
    out.blocks = blocks;
    return out;
  }

  function scramble(n = 25, rnd = Math.random) {
    const out = []; let last = '';
    while (out.length < n) { const f = 'URFDLB'[(rnd() * 6) | 0]; if (f === last) continue; last = f; out.push(f + ['', "'", '2'][(rnd() * 3) | 0]); }
    return out.join(' ');
  }
  const SOLVED_STATE = 'YYYYYYYYYOOOOOOOOOGGGGGGGGGWWWWWWWWWRRRRRRRRRBBBBBBBBB'.split('');

  const api = { FACES, NAMES, GEO, AX, PHASES, METHODS, MEM, applyTok, applySeq, invTok, tokN, toks, validate, solve, scramble, isSolved, SOLVED_STATE };
  if (typeof module !== 'undefined') module.exports = api; else G.Cube = api;
})(this);
