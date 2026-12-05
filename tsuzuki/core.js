// ───────────────────────────────────────────────────────────────
// Tsuzuki 続き — Kernlogik ohne DOM
// Tokens · Datum · Markdown-Format. Läuft im Browser (window.TsuzukiCore)
// und in Node (require) — damit sie ohne Browser testbar ist.
// ───────────────────────────────────────────────────────────────
(function (root) {
  'use strict';

  // ── Datum (lokale Zeit, Schlüssel JJJJ-MM-TT) ─────────────────
  // Der Tagebuch-Tag endet nicht um Mitternacht, sondern um 4 Uhr: Wer nachts
  // um eins schreibt, meint noch den Abend davor. Feste Regel, keine Einstellung.
  const DAY_START_HOUR = 4;
  const pad2 = n => String(n).padStart(2, '0');
  // Kalendertag eines Zeitpunkts — reine Formatierung, ohne Tagesgrenze.
  // Für alle Datumsrechnungen; „heute“ liefert todayKey().
  function dateKey(d) {
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }
  // Umkehrung: JJJJ-MM-TT → Date (lokale Mitternacht).
  function keyDate(key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  // Der Tag, für den man jetzt schreibt: vor 4 Uhr noch der Vortag. Über die
  // lokale Stunde statt „minus 4 Stunden“, damit Sommerzeit-Wechsel nichts verschieben.
  function todayKey(now = new Date()) {
    const key = dateKey(now);
    return now.getHours() < DAY_START_HOUR ? addDays(key, -1) : key;
  }
  function addDays(key, n) {
    const [y, m, d] = key.split('-').map(Number);
    return dateKey(new Date(y, m - 1, d + n));
  }
  function isValidDay(key) {
    // 2026-02-30 würde von Date still zu 2026-03-02 — das gilt nicht.
    return /^\d{4}-\d{2}-\d{2}$/.test(key) && addDays(key, 0) === key;
  }
  // Fortlaufende Tagesnummer (UTC, ohne Sommerzeit-Sprünge) — für Abstände.
  function dayNumber(key) {
    const [y, m, d] = key.split('-').map(Number);
    return Math.round(Date.UTC(y, m - 1, d) / 86400000);
  }
  // Derselbe Kalendertag n Jahre früher; 29.02. → 28.02. in Nicht-Schaltjahren.
  function sameDayYearsAgo(key, n) {
    const [y, m, d] = key.split('-').map(Number);
    const lastDay = new Date(y - n, m, 0).getDate();
    return dateKey(new Date(y - n, m - 1, Math.min(d, lastDay)));
  }

  // ── Zeiträume: Woche (Mo–So) · Monat · Jahr ───────────────────
  // Ein Zeitraum ist { unit: 'week'|'month'|'year', from, to } (beide inklusive).
  // Wochentag nach ISO: Mo = 1 … So = 7.
  function isoWeekday(key) {
    return keyDate(key).getDay() || 7;
  }
  function periodOf(unit, key) {
    const [y, m] = key.split('-').map(Number);
    if (unit === 'week') {
      const from = addDays(key, 1 - isoWeekday(key));       // Woche beginnt Montag
      return { unit, from, to: addDays(from, 6) };
    }
    if (unit === 'month') {
      const last = new Date(y, m, 0).getDate();
      return { unit, from: `${y}-${pad2(m)}-01`, to: `${y}-${pad2(m)}-${pad2(last)}` };
    }
    return { unit: 'year', from: `${y}-01-01`, to: `${y}-12-31` };
  }
  // Nachbarzeitraum: n = -1 davor, +1 danach.
  function shiftPeriod(p, n) {
    const [y, m] = p.from.split('-').map(Number);
    if (p.unit === 'week') return periodOf('week', addDays(p.from, 7 * n));
    if (p.unit === 'month') return periodOf('month', dateKey(new Date(y, m - 1 + n, 1)));
    return periodOf('year', `${y + n}-01-01`);
  }
  function keysInPeriod(keys, p) {
    // Erst der billige Bereichsvergleich, dann die Datumsprüfung.
    return keys.filter(k => k >= p.from && k <= p.to && isValidDay(k)).sort();
  }

  // Zeitraum-Karten im Rückblick — nur an ihren Tagen und nur mit Einträgen:
  //  · Sonntag:          „Diese Woche“ (Mo–Sa, heute nicht — darüber schreibt man gerade)
  //  · Montag:           „Letzte Woche“ (Mo–So)
  //  · 1.–3. des Monats: der Vormonat
  //  · 1.–7. Januar:     das Vorjahr
  // → [{ which, unit, from, to, keys }]
  function periodPicks(keys, today) {
    const out = [];
    const add = (which, p) => {
      const ks = keysInPeriod(keys, p).filter(k => k < today);
      if (ks.length) out.push({ which, ...p, keys: ks });
    };
    const wd = isoWeekday(today), day = Number(today.slice(8)), month = Number(today.slice(5, 7));
    if (wd === 7) add('thisWeek', periodOf('week', today));
    if (wd === 1) add('lastWeek', periodOf('week', addDays(today, -1)));
    if (day <= 3) add('lastMonth', periodOf('month', addDays(`${today.slice(0, 8)}01`, -1)));
    if (month === 1 && day <= 7) add('lastYear', periodOf('year', `${Number(today.slice(0, 4)) - 1}-01-01`));
    return out;
  }

  // ── Mikro-Jahreszeiten 七十二候 (Kō) ────────────────────────────
  // Quelle: ja.wikipedia.org — „七十二候“ (Namen, Lesungen, Bedeutungen der
  // 略本暦-Fassung) und „二十四節気“ (Anfangsdaten, japanisch 2026). Jeder der
  // 24 Sonnenstände wird in drei Kō von „約5日“ geteilt: Beginn nach 0, 5, 10
  // Tagen. Feste Näherung — die echten Grenzen schwanken je Jahr um ±1 Tag.
  // Deutsche Namen: aus den japanischen Bedeutungen übersetzt.
  // Je Kō: [Kanji, Lesung, deutscher Name, Impuls-Satz]. Der Impuls-Satz ist der
  // Prompt im Schreiben (KONZEPT 4.1): nimmt das Bild des Kō auf, ohne den Namen
  // zu wiederholen; man kann nicht an ihm scheitern; passt am Handy in eine Zeile.
  const SEKKI = [
    ['02-04', '立春', [['東風解凍', 'はるかぜこおりをとく', 'Der Ostwind löst das Eis',
        'Was taut gerade auf?'],
      ['黄鶯睍睆', 'うぐいすなく', 'Die Buschsänger beginnen zu singen',
        'Ein Klang von heute.'],
      ['魚上氷', 'うおこおりをいずる', 'Fische springen aus dem brechenden Eis',
        'Was will ans Licht?']]],
    ['02-19', '雨水', [['土脉潤起', 'つちのしょううるおいおこる', 'Regen macht die Erde feucht',
        'Woraus schöpfst du?'],
      ['霞始靆', 'かすみはじめてたなびく', 'Erste Dunstschleier ziehen auf',
        'Nicht alles muss klar sein.'],
      ['草木萌動', 'そうもくめばえいずる', 'Gräser und Bäume treiben aus',
        'Was will wachsen?']]],
    ['03-05', '啓蟄', [['蟄虫啓戸', 'すごもりむしとをひらく', 'Die Insekten verlassen ihr Winterquartier',
        'Wohin zieht es dich hinaus?'],
      ['桃始笑', 'ももはじめてさく', 'Die Pfirsiche beginnen zu blühen',
        'Was bringt dich zum Lächeln?'],
      ['菜虫化蝶', 'なむしちょうとなる', 'Raupen werden zu Schmetterlingen',
        'Wo verwandelt sich etwas?']]],
    ['03-20', '春分', [['雀始巣', 'すずめはじめてすくう', 'Die Spatzen beginnen zu nisten',
        'Wo bist du zu Hause?'],
      ['桜始開', 'さくらはじめてひらく', 'Die Kirschen beginnen zu blühen',
        'Etwas Schönes, das vergeht.'],
      ['雷乃発声', 'かみなりすなわちこえをはっす', 'In der Ferne grollt Donner',
        'Was kündigt sich an?']]],
    ['04-05', '清明', [['玄鳥至', 'つばめきたる', 'Die Schwalben kehren zurück',
        'Was kehrt zurück?'],
      ['鴻雁北', 'こうがんきたへかえる', 'Die Wildgänse ziehen nach Norden',
        'Wer ist weit weg?'],
      ['虹始見', 'にじはじめてあらわる', 'Nach dem Regen zeigen sich Regenbögen',
        'Was kam unerwartet?']]],
    ['04-20', '穀雨', [['葭始生', 'あしはじめてしょうず', 'Das Schilf beginnt zu sprießen',
        'Wo darfst du nachgeben?'],
      ['霜止出苗', 'しもやんでなえいづる', 'Der Frost endet, die Reissetzlinge wachsen',
        'Was darf jetzt nach draußen?'],
      ['牡丹華', 'ぼたんはなさく', 'Die Päonien blühen',
        'Wovon hast du reichlich?']]],
    ['05-05', '立夏', [['蛙始鳴', 'かわずはじめてなく', 'Die Frösche beginnen zu quaken',
        'Was war laut, was leise?'],
      ['蚯蚓出', 'みみずいづる', 'Die Regenwürmer kommen hervor',
        'Wer arbeitet still für dich?'],
      ['竹笋生', 'たけのこしょうず', 'Bambussprossen schießen hervor',
        'Was ging ganz schnell?']]],
    ['05-21', '小満', [['蚕起食桑', 'かいこおきてくわをはむ', 'Die Seidenraupen fressen Maulbeerblätter',
        'Was nimmst du in dich auf?'],
      ['紅花栄', 'べにばなさかう', 'Der Saflor blüht üppig',
        'Die Farbe dieses Tages.'],
      ['麦秋至', 'むぎのときいたる', 'Das Korn reift',
        'Was ist gerade golden?']]],
    ['06-06', '芒種', [['螳螂生', 'かまきりしょうず', 'Die Gottesanbeterinnen schlüpfen',
        'Worauf achtest du gerade?'],
      ['腐草為蛍', 'くされたるくさほたるとなる', 'Aus welkem Gras werden Glühwürmchen',
        'Ein Licht im Dunkeln.'],
      ['梅子黄', 'うめのみきばむ', 'Die Ume-Früchte reifen gelb',
        'Was braucht noch Zeit?']]],
    ['06-21', '夏至', [['乃東枯', 'なつかれくさかるる', 'Die Braunelle verwelkt',
        'Was ist vorbei – und gut so?'],
      ['菖蒲華', 'あやめはなさく', 'Die Schwertlilien blühen',
        'Womit gehst du sorgsam um?'],
      ['半夏生', 'はんげしょうず', 'Die Pinellie sprießt',
        'Ein halbes Jahr ist vergangen.']]],
    ['07-07', '小暑', [['温風至', 'あつかぜいたる', 'Warme Winde wehen',
        'Was wärmt dich?'],
      ['蓮始開', 'はすはじめてひらく', 'Die Lotosblüten öffnen sich',
        'Was blüht trotz allem?'],
      ['鷹乃学習', 'たかすなわちわざをなす', 'Junge Habichte lernen fliegen',
        'Was probierst du aus?']]],
    ['07-23', '大暑', [['桐始結花', 'きりはじめてはなをむすぶ', 'Der Blauglockenbaum setzt Knospen an',
        'Worauf freust du dich?'],
      ['土潤溽暑', 'つちうるおうてむしあつし', 'Feuchte Erde, schwüle Hitze',
        'Was wiegt schwer, was leicht?'],
      ['大雨時行', 'たいうときどきにふる', 'Zuweilen fällt heftiger Regen',
        'Was hat sich gelöst?']]],
    ['08-07', '立秋', [['涼風至', 'すづかぜいたる', 'Kühle Winde kommen auf',
        'Wo atmest du auf?'],
      ['寒蝉鳴', 'ひぐらしなく', 'Die Abendzikaden singen',
        'Wie klingt dieser Abend?'],
      ['蒙霧升降', 'ふかききりまとう', 'Dichter Nebel hüllt alles ein',
        'Was liegt noch im Nebel?']]],
    ['08-23', '処暑', [['綿柎開', 'わたのはなしべひらく', 'Die Baumwollkapseln öffnen sich',
        'Was öffnet sich gerade?'],
      ['天地始粛', 'てんちはじめてさむし', 'Die Hitze lässt endlich nach',
        'Was fällt dir jetzt leichter?'],
      ['禾乃登', 'こくものすなわちみのる', 'Der Reis reift',
        'Was ist dir zugefallen?']]],
    ['09-07', '白露', [['草露白', 'くさのつゆしろし', 'Weiß glänzt der Tau auf den Gräsern',
        'Ein kleines Glänzen von heute.'],
      ['鶺鴒鳴', 'せきれいなく', 'Die Bachstelzen rufen',
        'Wessen Stimme klingt nach?'],
      ['玄鳥去', 'つばめさる', 'Die Schwalben ziehen fort',
        'Was zieht weiter?']]],
    ['09-23', '秋分', [['雷乃収声', 'かみなりすなわちこえをおさむ', 'Der Donner verstummt',
        'Was ist still geworden?'],
      ['蟄虫坏戸', 'むしかくれてとをふさぐ', 'Die Insekten verschließen ihre Erdlöcher',
        'Wo findest du Ruhe?'],
      ['水始涸', 'みずはじめてかる', 'Die Felder werden trockengelegt',
        'Wovon brauchst du weniger?']]],
    ['10-08', '寒露', [['鴻雁来', 'こうがんきたる', 'Die Wildgänse kehren zurück',
        'Wer kommt immer wieder?'],
      ['菊花開', 'きくのはなひらく', 'Die Chrysanthemen blühen',
        'Was blüht spät, aber richtig?'],
      ['蟋蟀在戸', 'きりぎりすとにあり', 'Grillen zirpen an der Tür',
        'Etwas, das dir nah ist.']]],
    ['10-23', '霜降', [['霜始降', 'しもはじめてふる', 'Der erste Reif fällt',
        'Woran merkst du den Herbst?'],
      ['霎時施', 'こさめときどきふる', 'Leiser Nieselregen fällt',
        'Ein grauer Tag darf grau sein.'],
      ['楓蔦黄', 'もみじつたきばむ', 'Ahorn und Efeu färben sich',
        'Was zeigt seine wahre Farbe?']]],
    ['11-07', '立冬', [['山茶始開', 'つばきはじめてひらく', 'Die Kamelien beginnen zu blühen',
        'Was blüht im Kalten?'],
      ['地始凍', 'ちはじめてこおる', 'Die Erde beginnt zu frieren',
        'Was steht still?'],
      ['金盞香', 'きんせんかさく', 'Die Narzissen blühen',
        'Wonach duftet dieser Tag?']]],
    ['11-22', '小雪', [['虹蔵不見', 'にじかくれてみえず', 'Die Regenbögen verbergen sich',
        'Was zeigt sich nicht?'],
      ['朔風払葉', 'きたかぜこのはをはらう', 'Der Nordwind fegt die Blätter fort',
        'Was darf gehen?'],
      ['橘始黄', 'たちばなはじめてきばむ', 'Die Tachibana-Früchte werden gelb',
        'Was reift langsam?']]],
    ['12-07', '大雪', [['閉塞成冬', 'そらさむくふゆとなる', 'Himmel und Erde verschließen sich, es wird Winter',
        'Was darf jetzt ruhen?'],
      ['熊蟄穴', 'くまあなにこもる', 'Die Bären ziehen sich in ihre Höhlen zurück',
        'Wo bist du ganz bei dir?'],
      ['鱖魚群', 'さけのうおむらがる', 'Die Lachse ziehen in Schwärmen flussauf',
        'Mit wem bist du unterwegs?']]],
    ['12-22', '冬至', [['乃東生', 'なつかれくさしょうず', 'Die Braunelle keimt',
        'Das Licht kehrt zurück.'],
      ['麋角解', 'おおしかのつのおつる', 'Die Hirsche werfen ihr Geweih ab',
        'Was lässt du im alten Jahr?'],
      ['雪下出麦', 'ゆきわたりてむぎいづる', 'Unter dem Schnee keimt der Weizen',
        'Neues Jahr. Was keimt schon?']]],
    ['01-05', '小寒', [['芹乃栄', 'せりすなわちさかう', 'Der Wasserfenchel gedeiht',
        'Was tut dir gut?'],
      ['水泉動', 'しみずあたたかをふくむ', 'Die gefrorenen Quellen regen sich',
        'Was kommt wieder in Fluss?'],
      ['雉始雊', 'きじはじめてなく', 'Die Fasanen beginnen zu rufen',
        'Was möchtest du laut sagen?']]],
    ['01-20', '大寒', [['款冬華', 'ふきのはなさく', 'Die Pestwurz treibt Knospen',
        'Was trägt dich?'],
      ['水沢腹堅', 'さわみずこおりつめる', 'Dickes Eis bedeckt die Bäche',
        'Worauf ist Verlass?'],
      ['鶏始乳', 'にわとりはじめてとやにつく', 'Die Hühner beginnen zu legen',
        'Was beginnt, ganz klein?']]],
  ];
  // → [{ start: 'MM-TT', n: 1–72, sekki, kanji, reading, de, impulse }] nach Datum sortiert.
  // Rechenjahr 2026 (kein Schaltjahr); der 29.02. fällt per Textvergleich richtig.
  const KOU = SEKKI.flatMap(([md, sekki, kous], s) => kous.map(([kanji, reading, de, impulse], i) => ({
    start: dateKey(new Date(2026, Number(md.slice(0, 2)) - 1, Number(md.slice(3)) + 5 * i)).slice(5),
    n: s * 3 + i + 1, sekki, kanji, reading, de, impulse,
  }))).sort((a, b) => a.start.localeCompare(b.start));
  // Index des Kō, in dem ein Tag (MM-TT) liegt; vor dem ersten: das letzte des Vorjahres.
  function kouIndex(md) {
    let i = KOU.length - 1;
    for (let j = 0; j < KOU.length; j++) if (KOU[j].start <= md) i = j;
    return i;
  }
  // Das Kō, in dem ein Tag liegt.
  function kouOf(key) {
    return KOU[kouIndex(key.slice(5))];
  }
  // Die Tage des Kō, in dem key liegt, als echte Daten { from, to } (inklusive).
  // Schalttag: Kō 5 reicht dann bis zum 29.02. Ein Kō über den Jahreswechsel
  // gibt es in der Tabelle nicht (Kō 66 beginnt am 01.01.), wird aber richtig gerechnet.
  function kouRange(key) {
    const md = key.slice(5), y = Number(key.slice(0, 4));
    const i = kouIndex(md);
    const startYear = KOU[i].start <= md ? y : y - 1;
    const next = KOU[(i + 1) % KOU.length];
    const nextYear = next.start > KOU[i].start ? startYear : startYear + 1;
    return { from: `${startYear}-${KOU[i].start}`, to: addDays(`${nextYear}-${next.start}`, -1) };
  }
  // Japanische Jahreszeit nach dem alten Kalender: sie beginnt mit 立春 (Kō 1),
  // 立夏 (19), 立秋 (37), 立冬 (55).
  function seasonOf(key) {
    const n = kouOf(key).n;
    return n <= 18 ? 'spring' : n <= 36 ? 'summer' : n <= 54 ? 'autumn' : 'winter';
  }

  // ── Rückblick: welche Einträge heute zurückkommen ─────────────
  const MEMORY_MIN = 3;    // Erinnerungsweg erst ab so vielen früheren Einträgen
  const FAVOR_WEIGHT = 5;  // #bleibt: so viel öfter im Erinnerungsweg (nicht immer — sonst jeden Tag derselbe)

  // FNV-1a — gleichmäßig verteilter, aber stabiler Zufall pro Tag.
  function dayHash(s) {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return h >>> 0;
  }

  // keys: alle Eintragstage · today: JJJJ-MM-TT
  // → { last, years: [{key, yearsAgo, exact}], memory } — nie ein Tag doppelt.
  // favored: Tage mit #bleibt — der Erinnerungsweg bringt sie öfter zurück.
  function reflectPicks(keys, today, favored = []) {
    // Nur gültige Tage — ein kaputter Schlüssel ergäbe NaN und die Jahres-Schleife liefe endlos.
    const past = keys.filter(k => k < today && isValidDay(k)).sort();
    const out = { last: null, years: [], memory: null };
    if (!past.length) return out;
    const shown = new Set();

    // 1 · Jahrestage: pro früherem Jahr der nächstgelegene Eintrag im selben Kō —
    //     „um diese Zeit“ heißt: in derselben Mikro-Jahreszeit (etwa fünf Tage).
    for (let n = 1; ; n++) {
      const anniversary = sameDayYearsAgo(today, n);
      const { from, to } = kouRange(anniversary);
      if (to < past[0]) break;
      const target = dayNumber(anniversary);
      let best = null, bestDist = Infinity;
      for (const k of past) {
        if (k < from || k > to || shown.has(k)) continue;
        const dist = Math.abs(dayNumber(k) - target);
        if (dist < bestDist) { best = k; bestDist = dist; }
      }
      if (best) { out.years.push({ key: best, yearsAgo: n, exact: bestDist === 0 }); shown.add(best); }
    }

    // 2 · Zuletzt: der jüngste frühere Eintrag — außer er ist schon ein Jahrestag.
    const latest = past[past.length - 1];
    if (!shown.has(latest)) { out.last = latest; shown.add(latest); }

    // 3 · Erinnerungsweg: tagesstabil zufällig aus dem Rest; #bleibt zählt FAVOR_WEIGHT-fach.
    const fav = new Set(favored);
    const pool = past.filter(k => !shown.has(k)).flatMap(k => fav.has(k) ? Array(FAVOR_WEIGHT).fill(k) : [k]);
    if (past.length >= MEMORY_MIN && pool.length) out.memory = pool[dayHash(today) % pool.length];
    return out;
  }

  // ── @Personen / #Themen ───────────────────────────────────────
  // · Unicode-Buchstaben aller Schriften (@Łucja, @田中, #café, auch NFD-Umlaute)
  // · Bindestrich im Namen (@Eva-Maria, #self-care), nicht am Ende
  // · Nicht direkt nach Buchstabe/Ziffer, „/“ oder „&“ → keine E-Mails,
  //   keine URL-Anker (…/#top, …seite#abschnitt), kein C#, keine &#123;
  // · Mindestens ein Buchstabe → #1, #2024 sind keine Themen (wie in Obsidian)
  // ↩ JJJJ-MM-TT — Verweis auf einen früheren Tag („Weiterschreiben“, 続き).
  // Leerzeichen nach dem Pfeil optional; nur gültige Tage zählen. ️: die
  // Emoji-Tastatur (iOS) hängt an ↩ oft ein unsichtbares Variations-Zeichen an.
  // Der Lookbehind (?<!…) setzt die Mindestversion für Safari und damit für
  // jedes iPhone: 16.4 (KONZEPT 6.1, README „Welche Geräte“).
  const TOKEN_RE = new RegExp(
    '(↩)\\uFE0F?[ \\t]?(\\d{4}-\\d{2}-\\d{2})(?!\\d)' + '|' +
    '(?<![\\p{L}\\p{M}\\p{N}_\\/&])([@#])([\\p{L}\\p{M}\\p{N}_]+(?:-[\\p{L}\\p{M}\\p{N}_]+)*)', 'gu');
  const HAS_LETTER = /\p{L}/u;
  const REF = '↩';

  // Zerlegt Text in [{type:'text'|'@'|'#'|'↩', value}] — einzige Stelle der Token-Regel.
  function tokenize(text) {
    const parts = [];
    let last = 0;
    for (const m of text.matchAll(TOKEN_RE)) {
      const tok = m[1] ? { type: REF, value: m[2] } : { type: m[3], value: m[4] };
      if (tok.type === REF ? !isValidDay(tok.value) : !HAS_LETTER.test(tok.value)) continue;
      if (m.index > last) parts.push({ type: 'text', value: text.slice(last, m.index) });
      parts.push(tok);
      last = m.index + m[0].length;
    }
    if (last < text.length) parts.push({ type: 'text', value: text.slice(last) });
    return parts;
  }
  function extractTokens(text) {
    const people = new Set(), tags = new Set(), refs = new Set();
    for (const p of tokenize(text)) {
      if (p.type === '@') people.add(p.value);
      else if (p.type === '#') tags.add(p.value);
      else if (p.type === REF) refs.add(p.value);
    }
    return { people: [...people], tags: [...tags], refs: [...refs] };
  }

  // ── Fäden: Einträge, die über ↩-Verweise zusammenhängen ───────
  // texts: { key: text }. → { key: [Tage, die auf key verweisen] } (aufsteigend)
  function backlinkIndex(texts) {
    const idx = {};
    for (const k of Object.keys(texts).sort()) {
      for (const r of extractTokens(texts[k]).refs) {
        if (r !== k) (idx[r] = idx[r] || []).push(k);
      }
    }
    return idx;
  }
  // Der Faden um key: woher es kommt (nur Verweise, nach oben) und wie es
  // weiterging (nur Rückverweise, nach unten) — getrennt gesucht, damit ein Tag,
  // der zwei Fäden fortsetzt, sie nicht verschmilzt (Job ↩ und Oma ↩ am selben
  // Tag bleiben zwei Fäden). Nur vorhandene Einträge, chronologisch.
  // back: ein schon gebauter backlinkIndex(texts), sonst wird er hier gebaut.
  function threadKeys(texts, key, back = backlinkIndex(texts)) {
    const up = k => (texts[k] !== undefined ? extractTokens(texts[k]).refs : []);
    const down = k => back[k] || [];
    const seen = new Set([key]);
    for (const step of [up, down]) {
      const queue = [key];
      while (queue.length) {
        for (const n of step(queue.shift())) if (!seen.has(n)) { seen.add(n); queue.push(n); }
      }
    }
    return [...seen].filter(k => texts[k] !== undefined).sort();
  }
  // Text für „weiterschreiben“: Verweis-Zeile ans Ende — nie doppelt.
  function appendRef(text, key) {
    if (extractTokens(text).refs.includes(key)) return text;
    const sep = !text.trim() ? '' : text.endsWith('\n\n') ? '' : text.endsWith('\n') ? '\n' : '\n\n';
    return `${text.trim() ? text : ''}${sep}${REF} ${key} `;
  }
  // Vergleichsschlüssel eines Namens. Immer NFC: der zerlegte Umlaut (macOS)
  // und der zusammengesetzte sind für Unicode derselbe Text, kein Unterschied
  // der Schreibweise. Standard sonst exakt (@Nico ≠ @nico); mit ignoreCase
  // (Option in der Hilfe, 7.1) auch ohne Groß/Klein.
  function tokenKey(name, ignoreCase = false) {
    const nfc = name.normalize('NFC');
    return ignoreCase ? nfc.toLowerCase() : nfc;
  }
  // Treffer passend zur Zählung in der Übersicht (countTokens).
  function entryHasToken(text, kind, name, ignoreCase = false) {
    const key = tokenKey(name, ignoreCase);
    return tokenize(text).some(p => p.type === kind && tokenKey(p.value, ignoreCase) === key);
  }
  // Menschen & Themen über mehrere Texte: je Eintrag einmal gezählt, häufigste
  // zuerst, bei Gleichstand alphabetisch. → { people: [[Name, Zahl]], tags: […] }
  // Zusammengefasste Schreibweisen zeigen die häufigste — wie die Zahl je
  // Eintrag gezählt, in NFC; bei Gleichstand groß zuerst.
  function countTokens(texts, ignoreCase = false) {
    const groups = { '@': new Map(), '#': new Map() };
    texts.forEach(text => {
      const seen = new Set();
      tokenize(text).forEach(p => {
        if (p.type !== '@' && p.type !== '#') return;
        const key = tokenKey(p.value, ignoreCase), spelling = p.value.normalize('NFC');
        const g = groups[p.type].get(key) || { count: 0, spellings: new Map() };
        groups[p.type].set(key, g);
        if (!seen.has(`${p.type}${key}`)) { seen.add(`${p.type}${key}`); g.count++; }
        if (!seen.has(`${p.type}=${spelling}`)) {
          seen.add(`${p.type}=${spelling}`);
          g.spellings.set(spelling, (g.spellings.get(spelling) || 0) + 1);
        }
      });
    });
    const list = kind => [...groups[kind].values()].map(g => {
      const name = [...g.spellings].sort((a, b) =>
        b[1] - a[1] || a[0].localeCompare(b[0], 'de', { caseFirst: 'upper' }))[0][0];
      return [name, g.count];
    }).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'de'));
    return { people: list('@'), tags: list('#') };
  }

  // ── Volltextsuche ─────────────────────────────────────────────
  // Nachsichtig statt exakt (anders als der Token-Filter): ohne Groß/Klein,
  // ohne Akzente („cafe“ findet „Café“), ß = ss. Alle Wörter müssen vorkommen,
  // in beliebiger Reihenfolge.
  // Zeichenweise gefaltet, damit die Markierung zurück ins Original findet.
  // ASCII direkt, alles andere einmal berechnet und gemerkt — die Suche faltet
  // bei jedem Tastendruck alle Einträge.
  const FOLDED = new Map();
  function foldChar(c) {
    const code = c.charCodeAt(0);
    if (code < 128) return code >= 65 && code <= 90 ? String.fromCharCode(code + 32) : c;
    let f = FOLDED.get(c);
    if (f === undefined) {
      f = c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ß/g, 'ss');
      FOLDED.set(c, f);
    }
    return f;
  }
  function foldText(text) {
    let s = '';
    for (let i = 0; i < text.length; i++) s += foldChar(text[i]);
    return s;
  }
  // Gefalteter Text plus Rückweg: map[i] = Stelle im Original — für die Markierung.
  function fold(text) {
    let s = '';
    const map = [];
    for (let i = 0; i < text.length; i++) {
      const f = foldChar(text[i]);
      for (let j = 0; j < f.length; j++) map.push(i);
      s += f;
    }
    map.push(text.length);
    return { s, map };
  }
  function searchWords(query) {
    return foldText(String(query || '')).split(/\s+/).filter(Boolean);
  }
  function matchesAll(text, words) {
    if (!words.length) return false;
    const s = foldText(text);
    return words.every(w => s.includes(w));
  }
  // Fundstellen im Original als [von, bis), sortiert und zusammengelegt.
  function matchRanges(text, words) {
    const { s, map } = fold(text);
    const out = [];
    words.forEach(w => {
      for (let i = s.indexOf(w); i !== -1; i = s.indexOf(w, i + 1)) {
        let end = map[i + w.length - 1] + 1;
        // Folgende Akzentzeichen gehören zum Buchstaben — nicht zwischen e und Akzent trennen.
        while (end < text.length && /[\u0300-\u036f]/.test(text[end])) end++;
        out.push([map[i], end]);
      }
    });
    out.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    return out.reduce((acc, r) => {
      const last = acc[acc.length - 1];
      if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
      else acc.push([r[0], r[1]]);
      return acc;
    }, []);
  }

  function esc(s) {
    return s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  // ── Markdown-Format (Export/Import) ───────────────────────────
  // Format v2 (seit 2026-11-22):  ## JJJJ-MM-TT · Text · Trennlinie ---
  // Bewusst ohne Metadaten je Tag: Obsidian liest Frontmatter nur am
  // Dateianfang, mitten in der Datei wurde der Block zur Überschrift. Personen
  // und Themen stehen ohnehin im Text.
  // Eine Textzeile, die selbst wie eine Tages-Überschrift aussieht, wird mit
  // „\“ maskiert (und beim Import wieder demaskiert) — sonst würde sie den
  // Eintrag beim Import zerteilen.
  // Formatkennung in der Kopfzeile — lesbar in jedem Viewer (ein HTML-Kommentar
  // erschiene dort, wo HTML abgeschaltet ist, als sichtbarer Text).
  const V2_MARK_RE = /^>.*·\s*Format 2[ \t]*$/m;
  const HEADING_RE = /^##[ \t]+(\d{4}-\d{2}-\d{2})[ \t]*$/gm;
  const ESCAPE_RE = /^(\\*##[ \t]+\d{4}-\d{2}-\d{2}[ \t]*)$/gm;
  const UNESCAPE_RE = /^\\(\\*##[ \t]+\d{4}-\d{2}-\d{2}[ \t]*)$/gm;
  // Format v1: Tsuzuki schrieb direkt nach der Überschrift einen Block, dessen
  // erste Zeile „date: <derselbe Tag>“ ist. Nur genau so ein Block wird entfernt —
  // ein eigener Text, der bloß ähnlich beginnt („---\nort: Berlin\n---“), bleibt.
  const v1FrontmatterRe = key =>
    new RegExp(`^\\s*---\\ndate:[ \\t]*${key}[ \\t]*\\n(?:[^\\n]*\\n)*?---[ \\t]*(?:\\n|$)`);
  // Genau eine Trennlinie am Abschnittsende (eine eigene --- im Text bleibt).
  const TRAILING_SEP_RE = /\n[ \t]*---[ \t]*\n*$/;

  function buildMarkdown(entries, today) {
    const keys = Object.keys(entries).sort();
    const blocks = keys.map(k => `## ${k}\n\n${entries[k].text.replace(ESCAPE_RE, '\\$1')}\n\n---\n`);
    const count = `${keys.length} ${keys.length === 1 ? 'Eintrag' : 'Einträge'}`;
    // „Format 2“ sagt dem Import: hier gibt es kein Frontmatter — auch ein Text,
    // der mit „---\ndate: <Tag>“ beginnt, bleibt Text.
    return `# Tsuzuki 続き — Journal-Export\n\n> ${count} · exportiert ${today} · Format 2\n\n---\n\n` +
      blocks.join('\n');
  }

  // Liest Tsuzuki-Exporte (v2 und v1) und schlichtes „## JJJJ-MM-TT“-Markdown.
  // Liefert die Einträge in Dateireihenfolge; doppelte Tage: der erste gilt.
  function parseMarkdown(md) {
    const text = md.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const heads = [...text.matchAll(HEADING_RE)];
    // Nur im Kopf (vor dem ersten Tag) suchen — ein Eintrag könnte den Text enthalten.
    const v2 = V2_MARK_RE.test(text.slice(0, heads.length ? heads[0].index : text.length));
    const found = [], seen = new Set();
    let invalid = 0, duplicate = 0;
    heads.forEach((h, i) => {
      const key = h[1];
      const end = i + 1 < heads.length ? heads[i + 1].index : text.length;
      let body = text.slice(h.index + h[0].length, end);
      if (!v2) body = body.replace(v1FrontmatterRe(key), '');
      body = body
        .replace(TRAILING_SEP_RE, '')
        .replace(UNESCAPE_RE, '$1')
        .trim();
      if (!body) return;
      if (!isValidDay(key)) { invalid++; return; }
      if (seen.has(key)) { duplicate++; return; }
      seen.add(key);
      found.push({ key, text: body });
    });
    return { entries: found, invalid, duplicate };
  }

  const Core = {
    DAY_START_HOUR, dateKey, keyDate, todayKey, addDays, isValidDay, dayNumber, sameDayYearsAgo, dayHash, reflectPicks,
    isoWeekday, periodOf, shiftPeriod, keysInPeriod, periodPicks, KOU, kouOf, kouRange, seasonOf,
    tokenize, extractTokens, tokenKey, entryHasToken, countTokens, searchWords, matchesAll, matchRanges,
    esc, backlinkIndex, threadKeys, appendRef,
    buildMarkdown, parseMarkdown,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Core;
  else root.TsuzukiCore = Core;
})(typeof globalThis !== 'undefined' ? globalThis : this);
