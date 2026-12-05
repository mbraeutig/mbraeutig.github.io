// ───────────────────────────────────────────────────────────────
// Tsuzuki 続き — Micro-Journaling (Vanilla JS, kein Build)
// localStorage · Reflect-First · Datums-Sprung · MD Import/Export
// ───────────────────────────────────────────────────────────────
'use strict';

// Kernlogik (Tokens, Datum, Markdown-Format) liegt in core.js — DOM-frei und getestet.
const {
  keyDate, todayKey, addDays, isValidDay, dayHash, reflectPicks,
  isoWeekday, periodOf, shiftPeriod, keysInPeriod, periodPicks, kouOf, seasonOf,
  tokenize, extractTokens, tokenKey, entryHasToken, countTokens, searchWords, matchesAll, matchRanges,
  esc, buildMarkdown, parseMarkdown,
  backlinkIndex, threadKeys, appendRef,
} = TsuzukiCore;

const STORE = 'tsuzuki.entries.v1';
const DRAFTS = 'tsuzuki.drafts.v1';   // ungespeicherte Entwürfe — überleben App-Neustart
const EXPORTED = 'tsuzuki.exported';  // Tag des letzten Exports (JJJJ-MM-TT) — nur für die Hilfe
const LAST_IMPORT = 'tsuzuki.lastImport';  // { at, keys } — was der letzte Import hinzugefügt hat
const INSTALL_HINT = 'tsuzuki.installHint'; // 'dismissed', sobald der iPhone-Hinweis weggetippt ist

// Der Impuls-Satz kommt aus der Mikro-Jahreszeit (kouOf(day).impulse, core.js).
// Sonntags ersetzt er den Kō-Satz — der Sonntagseintrag ist der Wochenrückblick.
const SUNDAY_GREETING = 'Was bleibt von dieser Woche?';
// Beim Weiterschreiben an einem alten Eintrag — 続き heißt „Fortsetzung“.
const CONTINUE_GREETING = 'Wie ging es weiter?';
const REFLECT_GREETINGS = [
  'Bevor du schreibst — ein Blick zurück.', 'Wo du warst.', 'Was war.',
];
const EMPTY = [
  'Noch ist der Weg jung. Schreib, wann immer dir danach ist.',
  'Mit der Zeit füllt sich dieser Raum mit Vergangenem.',
];
const TOKEN_LIMIT = 8;      // Menschen/Themen im Rückblick: so viele, dann „+ N weitere“

// ── State ─────────────────────────────────────────────────────
const prefs = new Map();    // in dieser Sitzung gesetzte Einstellungen (siehe pref)
// Zuletzt gelesener bzw. geschriebener Speicherstand — daran erkennt sync(), ob
// ein anderes Fenster inzwischen geschrieben hat (siehe „Mehrere Fenster“).
let entriesRaw = readRaw(STORE), draftsRaw = readRaw(DRAFTS);
let entries = loadEntries(entriesRaw);
let drafts = loadDrafts(draftsRaw);  // { 'JJJJ-MM-TT': text } — nur Tage, deren Text vom Eintrag abweicht
// Reflect-First: Start auf Rückblick, außer es gibt noch nichts.
let view = Object.keys(entries).length === 0 ? 'write' : 'reflect';
let filter = null;          // {kind:'@'|'#', name}
let activeDate = todayKey();// welcher Tag im Schreiben gerade offen ist
let greeting = '';          // Impuls-Satz — beim Öffnen eines Tages festgelegt; bleibt beim
                            // Tippen stehen, onResume setzt ihn am neuen Tag neu
let tokensExpanded = { '@': false, '#': false }; // „+ N weitere“ aufgeklappt?

// ── Persistence ───────────────────────────────────────────────
// Kleine Werte (Einstellungen, Merker): was in dieser Sitzung gesetzt wurde,
// gilt auch dann, wenn localStorage nicht schreibbar ist (privates Fenster).
function pref(key) {
  if (prefs.has(key)) return prefs.get(key);
  try { return localStorage.getItem(key); } catch (e) { return null; }
}
// value null = entfernen.
function setPref(key, value) {
  prefs.set(key, value);
  try { if (value == null) localStorage.removeItem(key); else localStorage.setItem(key, value); }
  catch (e) { /* gilt dann nur für diese Sitzung */ }
}
function readRaw(key) {
  try { return localStorage.getItem(key); } catch (e) { return null; }
}
function parseObject(raw) {
  try {
    const v = JSON.parse(raw);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch (e) { return {}; }
}
function load(key) { return parseObject(pref(key)); }
// Robust gegen beschädigte/fremde Daten: ein Eintrag ohne Text würde sonst
// jede Ansicht zum Absturz bringen. Reiner Text wird repariert, Unbrauchbares
// übersprungen (es enthält ohnehin keinen Text).
function loadEntries(raw) {
  const out = {};
  for (const [k, v] of Object.entries(parseObject(raw))) {
    if (typeof v === 'string') out[k] = { text: v, edited: 0 };
    else if (v && typeof v.text === 'string') out[k] = v;
  }
  return out;
}
function loadDrafts(raw) {
  const out = {};
  for (const [k, v] of Object.entries(parseObject(raw))) if (typeof v === 'string') out[k] = v;
  return out;
}
// ── Mehrere Fenster ───────────────────────────────────────────
// Zwei Tabs — oder auf Android die installierte App und ein Chrome-Tab — teilen
// denselben Speicher. save() schreibt alle Einträge auf einmal; ohne frisches
// Lesen überschriebe ein länger offenes Fenster, was ein anderes inzwischen
// festgehalten hat. Darum liest jede Änderung erst den aktuellen Stand (sync),
// und das storage-Ereignis frischt die Anzeige auf (unten bei onResume).
// true = es gab etwas Neues.
function syncEntries() {
  const raw = readRaw(STORE);
  if (raw === entriesRaw) return false;
  entriesRaw = raw;
  entries = loadEntries(raw);
  revision++;
  return true;
}
function syncDrafts() {
  const raw = readRaw(DRAFTS);
  if (raw === draftsRaw) return false;
  draftsRaw = raw;
  drafts = loadDrafts(raw);
  return true;
}
function sync() {
  const e = syncEntries(), d = syncDrafts();
  return e || d;
}
// true = gespeichert. Bei false hat der Aufrufer den alten Stand wiederherzustellen.
// Jede Änderung an entries läuft hierüber — darum verwirft save() das Abgeleitete.
// Vorher syncEntries() aufrufen, damit nichts aus einem anderen Fenster verloren geht.
let revision = 0;
function save() {
  revision++;
  const raw = JSON.stringify(entries);
  try { localStorage.setItem(STORE, raw); entriesRaw = raw; return true; }
  catch (e) { toast('Speichern fehlgeschlagen — Speicher voll? Nichts wurde verändert.'); return false; }
}
function saveDrafts() {
  const raw = JSON.stringify(drafts);
  try { localStorage.setItem(DRAFTS, raw); draftsRaw = raw; }
  catch (e) { /* Entwurf bleibt im Speicher — beim Festhalten kommt die eigentliche Meldung */ }
}
function currentText(day) {
  return drafts[day] ?? entries[day]?.text ?? '';
}
function setDraft(day, text) {
  syncDrafts();   // Entwürfe anderer Tage aus einem anderen Fenster nicht überschreiben
  // Entspricht der Text dem festgehaltenen Eintrag, ist es kein Entwurf mehr.
  if (text.trim() === (entries[day]?.text ?? '')) delete drafts[day];
  else drafts[day] = text;
  saveDrafts();
}
let persistAsked = false;
function requestPersist() {
  // Bittet den Browser, die Daten nicht bei Speicherknappheit zu räumen.
  // Erst beim ersten Festhalten — nicht schon beim Öffnen (Firefox fragt nach).
  if (persistAsked || !navigator.storage?.persist) return;
  persistAsked = true;
  navigator.storage.persisted().then(p => p || navigator.storage.persist()).catch(() => {});
}

// ── Date display ──────────────────────────────────────────────
// Ein Formatierer je Optionssatz, einmal gebaut — toLocaleDateString baut ihn
// bei jedem Aufruf neu, und eine Jahres- oder Suchliste hat Hunderte Karten.
const formatters = new Map();
function fmtDay(key, opts) {
  const d = keyDate(key);
  // Beschädigter Schlüssel (kein Datum): roh zeigen — format() würfe einen Fehler.
  if (Number.isNaN(d.getTime())) return key;
  const id = JSON.stringify(opts);
  if (!formatters.has(id)) formatters.set(id, new Intl.DateTimeFormat('de-DE', opts));
  return formatters.get(id).format(d);
}
function humanDate(key) {
  return fmtDay(key, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}
// „21. Nov.“ — mit Jahr, sobald es nicht das laufende ist („21. Nov. 2025“).
function shortDate(key, month = 'short') {
  const opts = { day: 'numeric', month };
  if (key.slice(0, 4) !== todayKey().slice(0, 4)) opts.year = 'numeric';
  return fmtDay(key, opts);
}
function relativeDay(key, fmt = humanDate) {
  if (key === todayKey()) return 'heute';
  if (key === addDays(todayKey(), -1)) return 'gestern';
  return fmt(key);
}
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
function weekdayShort(key) { return fmtDay(key, { weekday: 'short' }).replace('.', ''); }
function monthName(key) { return fmtDay(key, { month: 'long' }); }
// „16.–22. Nov. 2026“ · „30. Nov. – 6. Dez. 2026“ · „November 2026“ · „2026“
function periodLabel(p) {
  if (p.unit === 'year') return p.from.slice(0, 4);
  if (p.unit === 'month') return fmtDay(p.from, { month: 'long', year: 'numeric' });
  const end = fmtDay(p.to, { day: 'numeric', month: 'short', year: 'numeric' });
  if (p.from.slice(0, 7) === p.to.slice(0, 7)) return `${Number(p.from.slice(8))}.–${end}`;
  // Über den Jahreswechsel trägt auch der Anfang sein Jahr („28. Dez. 2026 – 3. Jan. 2027“).
  const startOpts = { day: 'numeric', month: 'short' };
  if (p.from.slice(0, 4) !== p.to.slice(0, 4)) startOpts.year = 'numeric';
  return `${fmtDay(p.from, startOpts)} – ${end}`;
}
function firstLine(text) { return (text.split('\n').find(l => l.trim()) || '').trim(); }
// Klartext für eine Zeile: Verweise lesbar („↩ 22. Nov. 2025“ statt ISO).
function plainLine(text) {
  return tokenize(text).map(p => p.type === '↩' ? `↩ ${shortDate(p.value)}` : p.type === 'text' ? p.value : p.type + p.value).join('');
}
// Leise Zeile mit der alten Jahreszeit (七十二候): Kanji + deutscher Name,
// die japanische Lesung als Tooltip.
function kouLine(key) {
  const k = kouOf(key);
  return `<div class="kou" title="${esc(k.reading)}"><span class="kou-kanji" lang="ja">${esc(k.kanji)}</span>${esc(k.de)}</div>`;
}
// Aus entries Abgeleitetes — einmal je Stand (revision, siehe save()) berechnet,
// nicht bei jedem Rendern über alle Einträge.
const memo = new Map();
function derived(name, compute) {
  const id = `${name}@${revision}`;
  if (!memo.has(id)) {
    for (const k of memo.keys()) if (k.startsWith(`${name}@`)) memo.delete(k);
    memo.set(id, compute());
  }
  return memo.get(id);
}
function texts() {
  return derived('texts', () => Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, v.text])));
}
// #bleibt als Lesezeichen (Konvention, 7.4): solche Tage bringt der Erinnerungsweg
// öfter zurück. Hier ohne Groß/Klein — #Bleibt am Satzanfang meint dasselbe.
const BOOKMARK = 'bleibt';
function bookmarked() {
  return derived('bookmarked', () =>
    Object.keys(entries).filter(k => entryHasToken(entries[k].text, '#', BOOKMARK, true)));
}
// { Tag: [Tage, die darauf verweisen] }
function backlinks() { return derived('backlinks', () => backlinkIndex(texts())); }

// ── Tokens im Text ────────────────────────────────────────────
// words (Suche): Fundstellen im Fließtext als <mark>, getroffene Tokens als „hit“.
function richText(text, words = null) {
  return tokenize(text).map(p => {
    if (p.type === 'text') return words ? marked(p.value, words) : esc(p.value);
    if (p.type === '↩') {
      return `<span class="tok ref" role="button" tabindex="0" data-thread="${esc(p.value)}" aria-label="Faden zum ${esc(humanDate(p.value))}"><span class="ref-arrow">↩</span> ${esc(shortDate(p.value))}</span>`;
    }
    const cls = p.type === '@' ? 'person' : 'tag';
    const hit = words && words.some(w => matchesAll(p.type + p.value, [w])) ? ' hit' : '';
    // role/tabindex: per Tastatur erreichbar (Enter/Leertaste → siehe keydown unten)
    return `<span class="tok ${cls}${hit}" role="button" tabindex="0" data-kind="${p.type}" data-name="${esc(p.value)}">${esc(p.type + p.value)}</span>`;
  }).join('');
}
function marked(text, words) {
  let out = '', at = 0;
  matchRanges(text, words).forEach(([a, b]) => {
    out += `${esc(text.slice(at, a))}<mark>${esc(text.slice(a, b))}</mark>`;
    at = b;
  });
  return out + esc(text.slice(at));
}

// ── Derived ───────────────────────────────────────────────────
// Häufigste zuerst; bei Gleichstand alphabetisch — stabile Reihenfolge (core.js).
function allTokens() {
  const ignoreCase = mergeCase();
  return derived(`tokens-${ignoreCase}`, () => countTokens(Object.values(entries).map(e => e.text), ignoreCase));
}
// Groß/Klein bei @ und #: Standard „unterscheiden“; „zusammenfassen“ ist eine
// Option in der Hilfe (7.1). Nur die Zählung und der Filter — der Text bleibt.
const TOKEN_CASE = 'tsuzuki.tokenCase';
function mergeCase() { return pref(TOKEN_CASE) === 'merge'; }
function setMergeCase(on) { setPref(TOKEN_CASE, on ? 'merge' : null); }
function yearLabel({ yearsAgo, exact }) {
  const span = yearsAgo === 1 ? 'einem Jahr' : `${yearsAgo} Jahren`;
  return exact ? `Vor ${span}` : `Um diese Zeit vor ${span}`;
}
function filteredEntries() {
  if (!filter) return [];
  return filteredKeys().map(k => Object.assign({ key: k }, entries[k]));
}
function filteredKeys() {
  // Zeitraum: chronologisch, damit sich Woche/Monat/Jahr wie eine Erzählung liest.
  if (filter.kind === 'period') return keysInPeriod(Object.keys(entries), filter);
  // Faden: alles, was über ↩-Verweise zusammenhängt — chronologisch.
  if (filter.kind === 'thread') return threadKeys(texts(), filter.key, backlinks());
  // Suche: alle Wörter, nachsichtig (siehe core.js). @/#: exakt wie in der
  // Übersicht gezählt — @Nic trifft nicht @Nico. Beide neueste zuerst.
  let hit;
  if (filter.kind === 'search') {
    const words = searchWords(filter.q);
    hit = text => matchesAll(text, words);
  } else {
    const ignoreCase = mergeCase();   // einmal lesen, nicht je Eintrag
    hit = text => entryHasToken(text, filter.kind, filter.name, ignoreCase);
  }
  return Object.keys(entries).filter(k => hit(entries[k].text)).sort().reverse();
}

// ── Actions ───────────────────────────────────────────────────
function holdFast() {
  const day = activeDate;
  // Erst den aktuellen Stand lesen (ein anderes Fenster kann geschrieben haben),
  // dann zählt, was hier im Textfeld steht — es wird dabei wieder Entwurf.
  syncEntries();
  const ta = document.getElementById('ta');
  if (ta) setDraft(day, ta.value);
  const text = currentText(day).trim();
  const prev = entries[day];
  if (!text && !prev) { toast('Noch leer — nichts festzuhalten'); return; }

  if (text) entries[day] = { text, edited: Date.now() };
  else delete entries[day];             // leeres Festhalten entfernt — mit Rückweg (unten)
  if (!save()) {
    // Nichts verloren: alter Stand zurück, der Entwurf bleibt gespeichert.
    if (prev) entries[day] = prev; else delete entries[day];
    return;
  }
  // Erst nach erfolgreichem Speichern ist der Entwurf überflüssig.
  delete drafts[day];
  saveDrafts();

  if (text) {
    requestPersist();
    toast('Festgehalten');
  } else {
    toast('Eintrag entfernt', 'Rückgängig', () => {
      // In den 5 s neu Festgehaltenes nicht überschreiben — auch nicht aus einem anderen Fenster.
      syncEntries();
      if (entries[day]) { toast('Inzwischen neu festgehalten — nichts geändert'); return; }
      entries[day] = prev;
      if (!save()) { delete entries[day]; return; }
      renderQuiet();
      toast('Wiederhergestellt');
    });
  }
  renderQuiet();
  // Das Siegel wird aufgedrückt — erst nach dem Neuzeichnen, am neuen Knopf.
  if (text) main.querySelector('.seal')?.classList.add('stamp');
}
// Neu zeichnen, ohne das Textfeld zu fokussieren — nach dem Festhalten soll
// am Handy nicht die Tastatur wieder aufspringen.
let focusOnRender = true;
function renderQuiet() { focusOnRender = false; try { render(); } finally { focusOnRender = true; } }
function writeGreeting(day) {
  if (day !== todayKey()) return 'Ein Tag, den du nachträgst.';
  return isoWeekday(day) === 7 ? SUNDAY_GREETING : kouOf(day).impulse;
}
// step: aus der jetzigen Ansicht heraus — „zurück“ führt wieder hierher.
// Ohne step (Tage blättern, neuer Tag) bleibt der Weg zurück, wie er ist.
function openWrite(day, greet, step = false) {
  if (step) pushStep();
  activeDate = day;
  greeting = greet || writeGreeting(day);
  view = 'write';
  render();
}
// „weiterschreiben“: heute öffnen, Verweis-Zeile ans Ende, Cursor dahinter.
// Der Text wird sofort Entwurf — geht also auch ohne Festhalten nicht verloren.
function continueFrom(key) {
  sync();
  const tk = todayKey();
  setDraft(tk, appendRef(currentText(tk), key));
  openWrite(tk, CONTINUE_GREETING, true);
}

// ── Zurück: Android-Taste, Zurück-Geste, „‹ zurück“ ───────────
// Geht man aus einer Ansicht in eine andere hinein, kommt die alte auf den Weg
// zurück (trail) — und je ein eigener Eintrag in den Browser-Verlauf, mit der
// Tiefe im state. So führt die System-Zurück-Taste Schritt für Schritt zurück,
// statt die App zu verlassen; erst im Rückblick ganz vorn verlässt sie sie.
// Blättern (Tage, Zeiträume) ist kein Schritt. Die Leiste fängt von vorn an.
const trail = [];
const reflectStart = () => ({ view: 'reflect', filter: null, activeDate, greeting });
function snapshot() { return { view, filter, activeDate, greeting }; }
function restore(s) { ({ view, filter, activeDate, greeting } = s); }
// Der Verlauf folgt dem Weg: so viele eigene Einträge, wie der Weg Schritte hat.
// Zurück geht er asynchron und immer nur eine Bewegung auf einmal (mehrere
// history.back() kurz hinter­einander führt nicht jeder Browser alle aus);
// popstate gleicht danach erneut ab. Beim Neuladen mitten in einer Ansicht
// gehören die alten Einträge zu keinem Weg mehr — auch sie räumt reconcile().
let historyDepth = Number(history.state?.tsuzuki) || 0;
let settling = false;
function reconcile() {
  try {
    if (settling) return;
    if (historyDepth > trail.length) { settling = true; history.go(trail.length - historyDepth); return; }
    while (historyDepth < trail.length) history.pushState({ tsuzuki: ++historyDepth }, '');
  } catch (e) { settling = false; historyDepth = trail.length; /* ohne Verlauf hilft „‹ zurück“ */ }
}
function pushStep(s = snapshot()) { trail.push(s); reconcile(); }
// Den Weg auf n Schritte kürzen (Leiste); der Verlauf folgt.
function trimTrail(n) {
  if (trail.length <= n) return;
  trail.length = n;
  reconcile();
}
// „‹ zurück“ und der zweite Tipp auf „?“ — sofort, ohne auf den Verlauf zu warten.
function goBack() {
  const prev = trail.pop();
  restore(prev || reflectStart());
  renderQuiet();                              // zurück öffnet keine Tastatur
  reconcile();
}
window.addEventListener('popstate', e => {
  const d = Number(e.state?.tsuzuki) || 0;
  const ours = settling;                      // diese Bewegung kam von reconcile()
  settling = false;
  historyDepth = d;
  if (!ours && d < trail.length) {            // System-Zurück: so viele Schritte zurück
    let prev;
    while (trail.length > d) prev = trail.pop();
    restore(prev);
    renderQuiet();
  }
  reconcile();                                // vorwärts (Rechner) oder inzwischen getippt: abgleichen
});
// Leiste: von vorn. Aus dem Schreiben führt „zurück“ dann in den Rückblick, die
// Start-Ansicht — solange es Einträge gibt; ohne Einträge ist Schreiben der Start.
function openReflectTab() {
  trimTrail(0);
  view = 'reflect';
  render();
}
function openWriteTab() {
  if (!Object.keys(entries).length) trimTrail(0);
  else if (trail.length) { trimTrail(1); trail[0] = reflectStart(); }
  else pushStep(reflectStart());
  openWrite(todayKey());
}

function openFilter(f, step = true) {
  if (step) pushStep();
  filter = f;
  view = 'filter';
  render();
}
function openThread(key) { openFilter({ kind: 'thread', key }); }
function openToken(kind, name) { openFilter({ kind, name: overviewName(kind, name) }); }
// Kopfzeile in der Schreibweise der Übersicht, egal welche angetippt wurde
// (zusammengefasst: die häufigste; immer: NFC statt zerlegtem Umlaut).
function overviewName(kind, name) {
  const ignoreCase = mergeCase();
  const tok = allTokens(), list = kind === '@' ? tok.people : tok.tags;
  const key = tokenKey(name, ignoreCase);
  return (list.find(([n]) => tokenKey(n, ignoreCase) === key) || [name])[0];
}
function openPeriod(p, step = true) { openFilter({ kind: 'period', unit: p.unit, from: p.from, to: p.to }, step); }
function openSearch(q) { openFilter({ kind: 'search', q }); }

// ── Export / Import ───────────────────────────────────────────
async function exportMarkdown() {
  if (!Object.keys(entries).length) { toast('Noch nichts zu exportieren'); return; }
  const md = buildMarkdown(entries, todayKey());
  const name = `tsuzuki-${todayKey()}.md`;
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });

  // Mobil: Teilen-Dialog (iOS: „In Dateien sichern“, Mail, Cloud …).
  // Downloads per <a download> sind in installierten iOS-PWAs unzuverlässig.
  // Android-Chrome lässt .md nicht teilen → canShare false → Download (klappt dort).
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare) {
    const file = new File([blob], name, { type: 'text/markdown' });
    if (navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'Tsuzuki-Export' }); markExported(); return; }
      catch (e) { if (e.name === 'AbortError') return; /* sonst: Download als Rückfall */ }
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  // Nicht sofort freigeben — manche Browser brechen den Download sonst ab.
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  markExported();
  toast('Export erstellt');
}
// Merkt sich nur den Tag — für „Zuletzt exportiert“ in der Hilfe, sonst nirgends.
function markExported() {
  setPref(EXPORTED, todayKey());
  renderBackupStatus();
}
function importMarkdown(md) {
  const { entries: found, invalid, duplicate } = parseMarkdown(md);
  if (!found.length) { toast('Keine Einträge in der Datei gefunden'); return; }
  syncEntries();                  // „nie überschreiben“ gilt auch für Tage aus einem anderen Fenster
  const addedKeys = [];
  const at = Date.now();          // ein Zeitpunkt für alle — daran erkennt „rückgängig“ Unverändertes
  let existing = 0, differing = 0;
  found.forEach(({ key, text }) => {
    if (entries[key]) {                                      // bestehende nie überschreiben
      existing++;
      if (entries[key].text !== text) differing++;           // … aber sagen, wenn sie abweichen
      return;
    }
    entries[key] = { text, edited: at };
    addedKeys.push(key);
  });
  if (addedKeys.length && !save()) {                         // alles oder nichts
    addedKeys.forEach(k => delete entries[k]);
    return;
  }
  const added = addedKeys.length;
  if (added) rememberImport({ at, keys: addedKeys });
  const parts = [`${added} importiert`];
  if (existing) parts.push(`${existing} schon vorhanden` +
    (differing ? ` (${differing} abweichend — deine Fassung bleibt)` : ''));
  if (duplicate) parts.push(`${duplicate} doppelt`);
  if (invalid) parts.push(`${invalid} mit ungültigem Datum`);
  if (added) toast(parts.join(' · '), 'Rückgängig', undoImport);
  else toast(parts.join(' · '));
  openReflectTab();
}

// ── Import rückgängig (Backlog 7.5 A8) ────────────────────────
// Der Import fügt nur hinzu. Darum genügt als Sicherung die Liste der Tage, die
// er hinzugefügt hat — statt einer Kopie des alten Stands, die beim Zurückspielen
// alles löschen würde, was man seither geschrieben hat. Rückgängig entfernt nur
// Tage, die seit dem Import unverändert sind (edited === at). Gilt bis zum
// nächsten Import, der etwas hinzufügt.
function rememberImport(rec) { setPref(LAST_IMPORT, JSON.stringify(rec)); }
function lastImport() {
  const r = load(LAST_IMPORT);   // unbrauchbar = {} = keiner
  return typeof r.at === 'number' && Array.isArray(r.keys) ? r : null;
}
function undoableKeys(rec) {
  return rec.keys.filter(k => typeof k === 'string' && entries[k] && entries[k].edited === rec.at);
}
function undoImport() {
  const rec = lastImport();
  if (!rec) return;
  syncEntries();
  const keys = undoableKeys(rec);
  const kept = rec.keys.filter(k => entries[k] && !keys.includes(k)).length;
  const removed = {};
  keys.forEach(k => { removed[k] = entries[k]; delete entries[k]; });
  if (keys.length && !save()) { Object.assign(entries, removed); return; }   // alles oder nichts
  setPref(LAST_IMPORT, null);
  const n = keys.length;
  const parts = [n ? `Import rückgängig · ${plural(n, 'Tag', 'Tage')} entfernt` : 'Nichts mehr zu entfernen'];
  if (kept) parts.push(`${kept} seither geändert — ${kept === 1 ? 'bleibt' : 'bleiben'}`);
  toast(parts.join(' · '));
  render();
}

// ── Rendering ─────────────────────────────────────────────────
const main = document.getElementById('main');
const nav = document.getElementById('nav');
const headMeta = document.getElementById('head-meta');
const toastEl = document.getElementById('toast');
const importInput = document.getElementById('import-input');
const helpBtn = document.getElementById('help-btn');

// ── Darstellung: Automatisch (System) · Hell · Dunkel ─────────
// Gespeichert nur auf diesem Gerät, nicht im Export. Das Skript im <head>
// setzt dieselbe Regel schon vor dem ersten Zeichnen (kein Aufblitzen).
const THEME = 'tsuzuki.theme';
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
function themeChoice() {
  const t = pref(THEME);
  return t === 'light' || t === 'dark' ? t : 'auto';
}
function applyTheme() {
  const c = themeChoice();
  const theme = c === 'auto' ? (darkQuery.matches ? 'dark' : 'light') : c;
  document.documentElement.dataset.theme = theme;
  // Statusleiste/Browserrahmen im Papierton — Farbe aus dem CSS, nicht doppelt hier.
  const meta = document.querySelector('meta[name="theme-color"]');
  const paper = getComputedStyle(document.documentElement).getPropertyValue('--paper').trim();
  if (meta && paper) meta.setAttribute('content', paper);
}
function setTheme(choice) {
  setPref(THEME, choice === 'auto' ? null : choice);
  applyTheme();
}
applyTheme();
if (darkQuery.addEventListener) darkQuery.addEventListener('change', applyTheme);

// Hinweise mit Knopf („Rückgängig“, „Details“) bleiben 10 s — und solange der
// Zeiger oder der Fokus darauf liegt, danach noch 3 s. So reicht die Zeit auch
// per Tastatur oder Screenreader (WCAG 2.2.1). Hinweise ohne Knopf gehen wie bisher.
const ACTION_MS = 10000, RELEASE_MS = 3000;
let toastTimer, toastHover = false;
function hideToast() { toastEl.classList.remove('show', 'has-action'); toastHover = false; }
const toastHeld = () => toastHover || toastEl.contains(document.activeElement);
function toast(msg, actionLabel, action) {
  toastEl.textContent = msg;
  if (actionLabel) {
    const b = document.createElement('button');
    b.className = 'toast-action';
    b.textContent = actionLabel;
    b.onclick = () => {
      const fromKeyboard = toastEl.contains(document.activeElement);
      clearTimeout(toastTimer); hideToast(); action();
      // Der Knopf ist jetzt unsichtbar (oder schon ersetzt, „Wiederhergestellt“) —
      // der Fokus gehört zurück in die Ansicht, nicht an den Seitenanfang.
      const a = document.activeElement;
      if (fromKeyboard && (!a || a === document.body || toastEl.contains(a))) focusView();
    };
    toastEl.appendChild(b);
  }
  toastEl.classList.toggle('has-action', !!actionLabel);
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  if (actionLabel && toastHeld()) return;
  // Längere Meldungen (z. B. Import-Bilanz) bleiben etwas länger stehen.
  toastTimer = setTimeout(hideToast, actionLabel ? ACTION_MS : Math.max(1600, msg.length * 70));
}
function holdToast() { if (toastEl.classList.contains('has-action')) clearTimeout(toastTimer); }
function releaseToast() {
  if (!toastEl.classList.contains('has-action') || toastHeld()) return;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, RELEASE_MS);
}
toastEl.addEventListener('pointerenter', () => { toastHover = true; holdToast(); });
toastEl.addEventListener('pointerleave', () => { toastHover = false; releaseToast(); });
toastEl.addEventListener('focusin', holdToast);
// Erst wenn der Fokus angekommen ist, steht fest, ob er den Hinweis verlassen hat.
toastEl.addEventListener('focusout', () => setTimeout(releaseToast, 0));

let renderedDay = todayKey();   // für welchen Tag die Ansicht zuletzt gebaut wurde
function render() {
  // Fokus vor dem Neuzeichnen merken — innerHTML nimmt ihn sonst mit (siehe settleFocus).
  // Felder (Textfeld, Suche) zählen nicht: Sie fokussiert nur das Zeichnen selbst —
  // nach dem Festhalten soll am Handy die Tastatur zu bleiben.
  const active = document.activeElement;
  const hadFocus = !!active && (main.contains(active) || nav.contains(active)) && !active.matches('textarea, input');
  const prevKey = shownKey;
  // Bricht eine Ansicht ab, kommt statt einer halben Seite die ruhige
  // Fehlermeldung; die Leiste bleibt bedienbar.
  try {
    sync();                     // jede Ansicht zeigt den aktuellen Stand, auch aus anderen Fenstern
    renderedDay = todayKey();
    renderHeadMeta();
    if (view === 'write') renderWrite();
    else if (view === 'reflect') renderReflect();
    else if (view === 'filter') renderFilter();
    else if (view === 'help') renderHelp();
    helpBtn.setAttribute('aria-pressed', String(view === 'help'));
  } catch (e) {
    console.error('[tsuzuki]', e);
    showFailure(e);
  }
  try { renderNav(); } catch (e) { console.error('[tsuzuki]', e); }
  shownKey = viewKey();
  settleFocus(hadFocus ? active.id : '', hadFocus || (prevKey !== undefined && prevKey !== shownKey));
}

// ── Fokus beim Neuzeichnen ────────────────────────────────────
// innerHTML ersetzt main und die Leiste; ein Fokus darin ginge verloren, und
// wer mit Tastatur oder Screenreader unterwegs ist, stünde wieder am
// Seitenanfang. Darum: Hat das Zeichnen selbst fokussiert (Textfeld, Suchfeld)
// oder liegt der Fokus außerhalb (Kopfzeile), bleibt er. Gibt es den Knopf von
// vorher (per id) wieder, kommt er dorthin zurück — Festhalten, Blättern,
// „+ N weitere“, Leiste. Sonst, nach einem Ansichtswechsel, an den Anfang der
// neuen Ansicht ([data-landing], tabindex=-1). preventScroll: am Bildschirm
// ändert sich nichts; beim Start setzt die App keinen Fokus.
const LANDING = 'data-landing tabindex="-1"';   // Anfang einer Ansicht — fokussierbar, nicht per Tab
let shownKey;   // welche Ansicht zuletzt gezeichnet wurde; undefined = noch keine
const viewKey = () => (view === 'filter' ? filter : view === 'write' ? `write ${activeDate}` : view);
function settleFocus(keepId, land) {
  try {
    const a = document.activeElement;
    if (a && a !== document.body && a.isConnected) return;
    const el = (keepId && document.getElementById(keepId)) || (land && main.querySelector('[data-landing]'));
    if (el) el.focus({ preventScroll: true });
  } catch (e) { /* Fokus ist Komfort — nie ein Grund für eine Fehlermeldung */ }
}
function focusView() {
  main.querySelector('[data-landing]')?.focus({ preventScroll: true });
}
function renderHeadMeta() {
  const n = Object.keys(entries).length;
  headMeta.textContent = n ? plural(n, 'Eintrag', 'Einträge') : '—';
}
// Ein anderes Fenster hat geschrieben: neu lesen und auffrischen. Beim Schreiben,
// in der Suche und in der Hilfe nicht neu aufbauen (Cursor, Tastatur, Fokus) —
// dort nur die Eintragszahl und der Zähler unter dem Textfeld.
function refreshFromStorage() {
  if (!sync()) return;
  const typing = view === 'write' || view === 'help' || (view === 'filter' && filter.kind === 'search');
  if (!typing) { renderQuiet(); return; }
  renderHeadMeta();
  const ta = view === 'write' && document.getElementById('ta');
  if (ta) updateWriteMeta(ta.value);
}
window.addEventListener('storage', e => {
  if (e.key === null || e.key === STORE || e.key === DRAFTS) refreshFromStorage();   // null: clear()
});

// ── Wenn etwas schiefgeht (継) ────────────────────────────────
// Kein weißer Bildschirm, kein Rot: ein ruhiger Satz, dass die Einträge
// unberührt sind, „App neu laden“ und „Details kopieren“. 継 (tsugi) wie in
// Kintsugi — Zerbrochenes wird sichtbar geflickt, nicht versteckt.
// Startet app.js gar nicht erst, übernimmt das Skript am Ende von index.html.
const VERSION = document.querySelector('meta[name="tsuzuki-version"]')?.content || 'dev';
// Vor den Fehler-Listenern unten: showFailure() braucht es, auch wenn der Start
// später abbricht (sonst TDZ-Fehler beim Tipp auf „Details“).
const RELOAD_LABEL = '再 Neu laden';
function errorDetails(err) {
  const e = err instanceof Error ? err
    : { name: 'Fehler', message: String(err?.message ?? err), stack: '' };
  const head = `${e.name}: ${e.message}`;
  const stack = String(e.stack || '').split('\n').map(l => l.trim())
    .filter(l => l && l !== head).slice(0, 8);
  return [`Tsuzuki ${VERSION}`, navigator.userAgent, new Date().toISOString(), head, ...stack].join('\n');
}
function showFailure(err) {
  const details = errorDetails(err);
  main.className = 'fade-in';
  main.innerHTML = `<div class="stack failure">
    <div class="empty"><div class="empty-mark">継</div>
      <p class="empty-text">Hier ist etwas schiefgegangen. Deine Einträge sind unberührt — sie liegen weiter auf diesem Gerät.</p></div>
    <p class="failure-hint">„App neu laden“ hilft meistens. Hilft es nicht, kopier die Details für eine Nachricht.</p>
    <div class="data-pick"><button id="fail-reload">${RELOAD_LABEL}</button><button id="fail-copy">Details kopieren</button></div>
    <pre class="failure-details" id="fail-details">${esc(details)}</pre>
  </div>`;
  document.getElementById('fail-reload').onclick = e => reloadApp(e.currentTarget);
  document.getElementById('fail-copy').onclick = () => copyDetails(details);
}
async function copyDetails(details) {
  try { await navigator.clipboard.writeText(details); toast('Details kopiert'); return; }
  catch (e) { /* ohne Zwischenablage-API: markieren, dann kann man selbst kopieren */ }
  const range = document.createRange();
  range.selectNodeContents(document.getElementById('fail-details'));
  const sel = getSelection();
  sel.removeAllRanges(); sel.addRange(range);
  let copied = false;
  try { copied = document.execCommand('copy'); } catch (e) { /* bleibt markiert */ }
  toast(copied ? 'Details kopiert' : 'Details markiert · jetzt kopieren');
}
// Fehler außerhalb des Aufbaus (Klick, Zeitgeber, Promise): Der Bildschirm ist
// meist noch heil — darum nur ein leiser Hinweis; „Details“ öffnet die Meldung.
function quietFailure(err) {
  console.error('[tsuzuki]', err);
  toast('Etwas ist schiefgegangen · deine Einträge sind unberührt', 'Details', () => showFailure(err));
}
// Ohne e.error ist es ein fremdes Skript (Erweiterung, anderer Origin: nur
// „Script error.“) — kein Grund, Tsuzuki-Nutzer zu beunruhigen.
window.addEventListener('error', e => { if (e.error) quietFailure(e.error); });
window.addEventListener('unhandledrejection', e => quietFailure(e.reason));

function renderWrite() {
  const isToday = activeDate === todayKey();
  if (!greeting) greeting = writeGreeting(activeDate);

  // Das Gerüst wird einmal pro Tag/Ansicht gebaut — beim Tippen nie neu
  // (sonst springt der Cursor, die Tastatur-Komposition bricht ab, Undo geht verloren).
  main.className = 'fade-in write';
  main.innerHTML = `
    <div class="date-line">
      <button class="date-nav" id="day-prev" aria-label="Tag davor">‹</button>
      <span ${LANDING}>${esc(relativeDay(activeDate))}</span>
      <button class="date-nav" id="day-next" aria-label="Tag danach" ${isToday ? 'disabled' : ''}>›</button>
    </div>
    ${kouLine(activeDate)}
    <div class="prompt">${esc(greeting)}</div>
    <textarea id="ta" aria-label="Eintrag" placeholder="Kaffee mit @Nico #chillen …" spellcheck="true"></textarea>
    <div class="chip-row" id="chips"></div>
    <div class="write-foot">
      <span class="word-count" id="word-count"></span>
      <button class="save-btn" id="save"><span class="seal" aria-hidden="true">留</span>Festhalten</button>
    </div>
    <p class="wabi">Schreib einfach. <span class="c-person">@Namen</span> und <span class="c-tag">#Themen</span> erkennt Tsuzuki von selbst.</p>
  `;
  const ta = document.getElementById('ta');
  ta.value = currentText(activeDate);   // per value, nicht per HTML — führende Zeilenumbrüche bleiben erhalten
  updateWriteMeta(ta.value);
  ta.addEventListener('input', () => { setDraft(activeDate, ta.value); updateWriteMeta(ta.value); });
  // Cursor ans Ende — nur beim Öffnen, nicht beim Tippen (und nicht nach dem Festhalten)
  if (focusOnRender) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
  document.getElementById('save').onclick = holdFast;
  document.getElementById('day-prev').onclick = () => openWrite(addDays(activeDate, -1));
  const next = document.getElementById('day-next');
  if (!next.disabled) next.onclick = () => openWrite(addDays(activeDate, 1));
}
function updateWriteMeta(text) {
  // Nur Chips und Wortzähler aktualisieren — das Textfeld bleibt unberührt.
  const tokens = extractTokens(text);
  document.getElementById('chips').innerHTML =
    tokens.people.map(p => `<span class="chip person">@${esc(p)}</span>`).join('') +
    tokens.tags.map(t => `<span class="chip tag">#${esc(t)}</span>`).join('') +
    tokens.refs.map(r => `<span class="chip ref">↩ ${esc(shortDate(r))}</span>`).join('');
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const count = words === 0 ? 'noch leer' : words + (words === 1 ? ' Wort' : ' Wörter');
  document.getElementById('word-count').textContent = count + (activeDate in drafts ? ' · Entwurf' : '');
}

function renderReflect() {
  const tk = todayKey();
  const r = reflectPicks(Object.keys(entries), tk, bookmarked());
  const tok = allTokens();
  const anyMemory = r.last || r.years.length || r.memory;
  const hasTokens = tok.people.length || tok.tags.length;
  const openDrafts = Object.keys(drafts).filter(k => k !== tk).sort().reverse();

  let html = '<div class="stack fade-in">';
  // Tagesstabil statt zufällig je Render — sonst wechselt der Satz beim Aufklappen.
  html += `<div><div class="reflect-greeting" ${LANDING}>${REFLECT_GREETINGS[dayHash(tk) % REFLECT_GREETINGS.length]}</div>` +
    `${kouLine(tk)}</div>`;

  // Einmalig oben, obwohl sonst nichts die Erinnerungen verdrängt: Hier geht es
  // um Datenverlust (iOS räumt Safari-Tabs nach 7 Tagen ohne Besuch).
  if (showInstallHint()) html += installHintCard();

  // Zeitraum-Karten an ihren Tagen: Woche (So/Mo), Vormonat (1.–3.), Vorjahr (1.–7.1.).
  periodPicks(Object.keys(entries), tk).forEach(pp => { html += periodCard(pp); });

  // Erst die Erinnerungen — das Wiederlesen ist der Kern.
  // Kein „vor N Tagen“ bei „Zuletzt“: Abstände klingen nach Streak-Vorwurf.
  // „weiterschreiben ›“ nur unter Zuletzt und den Jahres-Karten.
  if (r.last) html += card(r.last === addDays(tk, -1) ? 'Gestern' : 'Zuletzt', r.last, shortDate(r.last), false, true);
  r.years.forEach(y => { html += card(yearLabel(y), y.key, shortDate(y.key), true, true); });
  if (r.memory) html += card('Erinnerungsweg', r.memory, humanDate(r.memory));

  // Dann Menschen & Themen — gekürzt, damit sie die Erinnerungen nie verdrängen.
  html += tokenGroup('Menschen', '@', tok.people) + tokenGroup('Themen', '#', tok.tags);

  // Suche: unten, damit sie die Erinnerungen nie nach unten schiebt (4.6).
  if (Object.keys(entries).length) html += searchField('search-q', '');

  if (!anyMemory && !hasTokens) {
    html += `<div class="empty"><div class="empty-mark">空</div><p class="empty-text">${Object.keys(entries).length === 0 ? EMPTY[0] : EMPTY[1]}</p></div>`;
  }

  // Nichts geht verloren: angefangene, nicht festgehaltene Tage bleiben sichtbar.
  if (openDrafts.length) {
    html += `<div><div class="token-group-label">Offene Entwürfe</div><div class="token-wrap">` +
      openDrafts.map(k => `<button class="tok-btn draft" data-draft="${esc(k)}">${esc(shortDate(k))}</button>`).join('') +
      `</div></div>`;
  }

  // Reflect-First: sanfte Einladung zum Schreiben, kein Zwang
  const cta = tk in drafts ? 'Entwurf von heute fortsetzen'
    : entries[tk] ? 'Heutigen Eintrag öffnen' : 'Heute etwas festhalten';
  html += `<button class="cta-write" id="go-write">${cta}</button>`;
  html += '</div>';
  main.className = '';
  main.innerHTML = html;

  document.getElementById('go-write').onclick = openWriteTab;
  const hint = document.getElementById('install-hint');
  if (hint) {
    document.getElementById('hint-export').onclick = exportMarkdown;
    document.getElementById('hint-dismiss').onclick = () => { setPref(INSTALL_HINT, 'dismissed'); hint.remove(); };
  }
  const form = document.getElementById('search-form');
  if (form) form.onsubmit = e => {
    e.preventDefault();
    const q = document.getElementById('search-q').value.trim();
    if (q) openSearch(q);
  };
}

// ── Install-Hinweis für iPhone und iPad (Backlog 7.5 A4) ──────
// Im Browser-Tab löscht iOS Website-Daten nach 7 Tagen ohne Besuch; als App
// auf dem Home-Bildschirm nicht. Alle iOS-Browser nutzen WebKit — darum nicht
// nur Safari. iPadOS meldet sich als Mac, verrät sich aber durch Touch.
function isIOSBrowserTab() {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  return ios && !installed;
}
function showInstallHint() {
  return pref(INSTALL_HINT) !== 'dismissed' && Object.keys(entries).length > 0 && isIOSBrowserTab();
}
const INSTALL_HOW = 'Teilen (das Quadrat mit dem Pfeil) → „Zum Home-Bildschirm“';
function installHintCard() {
  return `<div class="card install-hint" id="install-hint" role="note">
    <div class="card-head"><span class="card-label">Auf den Home-Bildschirm</span></div>
    <p class="install-text">Auf iPhone und iPad gehört Tsuzuki auf den Home-Bildschirm: ${INSTALL_HOW}.
      Im Browser-Tab löscht iOS die Einträge nach sieben Tagen ohne Besuch.</p>
    <p class="install-note">Tab und App haben getrennte Speicher: erst hier exportieren, dann in der App importieren.</p>
    <div class="data-pick"><button id="hint-export">出 Export</button><button id="hint-dismiss">Verstanden</button></div>
  </div>`;
}

function searchField(id, value) {
  return `<form class="search" id="search-form" role="search" action="">` +
    `<input type="search" class="search-input" id="${id}" value="${esc(value)}" ` +
    `placeholder="In allen Einträgen suchen" aria-label="In allen Einträgen suchen" ` +
    `enterkeyhint="search" autocomplete="off" spellcheck="false"></form>`;
}

// ── Tipps in der Ansicht: ein Handler für alles, was neu gezeichnet wird ──
// @/# → Filter, ↩-Verweis / „fortgesetzt am …“ → Faden, „weiterschreiben“ →
// heute, Kartendatum → Monat, „… wiederlesen“ → Zeitraum („unit|from“).
const TAPS = {
  kind: el => openToken(el.dataset.kind, el.dataset.name),
  thread: el => openThread(el.dataset.thread),
  continue: el => continueFrom(el.dataset.continue),
  month: el => openPeriod(periodOf('month', el.dataset.month)),
  openPeriod: el => { const [unit, from] = el.dataset.openPeriod.split('|'); openPeriod(periodOf(unit, from)); },
  draft: el => openWrite(el.dataset.draft, null, true),
  edit: el => openWrite(el.dataset.edit, null, true),
  more: el => { tokensExpanded[el.dataset.more] = !tokensExpanded[el.dataset.more]; renderQuiet(); },
};
const TAP_SELECTOR = '[data-kind], [data-thread], [data-continue], [data-month], [data-open-period], [data-draft], [data-edit], [data-more]';
main.addEventListener('click', e => {
  const el = e.target.closest(TAP_SELECTOR);
  if (el) { TAPS[Object.keys(TAPS).find(k => k in el.dataset)](el); return; }
  // Ein Tipp auf den Text einer Karte öffnet diesen Tag im Schreiben — dort
  // lässt er sich ändern oder (leer festgehalten) entfernen. Markierter Text
  // (Kopieren) öffnet nichts.
  const body = e.target.closest('.card[data-day] .card-body');
  if (!body || e.target.closest('[role="button"], button')) return;
  if (String(window.getSelection?.() || '')) return;
  openWrite(body.closest('.card').dataset.day, null, true);
});

// Ein @/#-Knopf; mit Zahl in der Übersicht, ohne in den Zeitraum-Karten.
const tokClass = kind => (kind === '@' ? 'person' : 'tag');
function tokBtn(kind, name, count) {
  const n = count == null ? '' : `<span class="tok-count">${count}</span>`;
  return `<button class="tok-btn ${tokClass(kind)}" data-kind="${kind}" data-name="${esc(name)}">${kind}${esc(name)}${n}</button>`;
}
// Menschen & Themen eines Zeitraums — als Namen, ohne Zahlen.
function periodTokens(keys) {
  const tok = countTokens(keys.map(k => entries[k].text), mergeCase());
  const chips = (kind, list) => list.slice(0, TOKEN_LIMIT).map(([name]) => tokBtn(kind, name));
  return [...chips('@', tok.people), ...chips('#', tok.tags)].join('');
}

function periodCard(pp) {
  const link = `data-open-period="${pp.unit}|${pp.from}"`;
  if (pp.unit === 'week') {
    // Nur beschriebene Tage, je eine Zeile — kein „4 von 7“, keine leeren Kästchen.
    const lines = pp.keys.map(k =>
      `<li><span class="wk-day">${weekdayShort(k)}</span><span class="wk-line">${esc(plainLine(firstLine(entries[k].text)))}</span></li>`).join('');
    const chips = periodTokens(pp.keys);
    return `<div class="card period">
      <div class="card-head">
        <span class="card-label">${pp.which === 'thisWeek' ? 'Diese Woche' : 'Letzte Woche'}</span>
        <span class="card-sub">${esc(periodLabel(pp))}</span>
      </div>
      <ul class="wk-lines">${lines}</ul>
      ${chips ? `<div class="token-wrap wk-tokens">${chips}</div>` : ''}
      <button class="period-open" ${link}>Die ganze Woche lesen ›</button>
    </div>`;
  }
  const isMonth = pp.unit === 'month';
  const name = isMonth ? monthName(pp.from) : pp.from.slice(0, 4);
  return `<div class="card period">
    <div class="card-head">
      <span class="card-label">${isMonth ? `Der ${esc(name)}` : `Dein ${name}`}</span>
      <span class="card-sub">${esc(periodLabel(pp))}</span>
    </div>
    <button class="period-open" ${link}>${isMonth ? `Den ${esc(name)} wiederlesen ›` : 'Das Jahr wiederlesen ›'}</button>
  </div>`;
}

function tokenGroup(label, kind, list) {
  if (!list.length) return '';
  const open = tokensExpanded[kind];
  const visible = open ? list : list.slice(0, TOKEN_LIMIT);
  const hidden = list.length - visible.length;
  const toggle = list.length > TOKEN_LIMIT
    ? `<button class="tok-more" id="more-${kind === '@' ? 'people' : 'tags'}" data-more="${kind}">${open ? 'weniger' : `+ ${hidden} weitere`}</button>` : '';
  return `<div class="token-group"><div class="token-group-label">${label}</div><div class="token-wrap">` +
    visible.map(([name, c]) => tokBtn(kind, name, c)).join('') +
    toggle + `</div></div>`;
}

// Der Tipp auf den Kartentext für Tastatur und Screenreader: ein eigener Knopf,
// unsichtbar, bis er Fokus hat (.card-edit in index.html) — am Handy ändert
// sich nichts. Der Text darin steht vorn im Namen (WCAG 2.5.3).
function editButton(key) {
  return `<button class="card-edit" data-edit="${esc(key)}" aria-label="Tag öffnen – ${esc(humanDate(key))}">Tag öffnen ›</button>`;
}

// Das Datum einer Karte öffnet ihren Monat (Zeitraum-Liste).
function dateLink(key, text) {
  return `<button class="card-sub card-date" data-month="${esc(key)}" aria-label="${esc(monthName(key))} wiederlesen">${esc(text)}</button>`;
}

// Fuß einer früheren Karte: „fortgesetzt am …“ (abgeleitet) und — nur wo
// gewünscht (Zuletzt, Jahres-Karten) — „weiterschreiben ›“. Unter jeder Karte
// wiederholt, wirkte es gleichförmig.
function cardFoot(key, { showContinued = true, offerWrite = false } = {}) {
  const conts = showContinued ? (backlinks()[key] || []) : [];
  const recent = conts.slice(-2).map(k => shortDate(k)).join(' und ');
  const cont = conts.length
    ? `<button class="card-link cont" data-thread="${esc(key)}">fortgesetzt am ${esc(recent)}${conts.length > 2 ? ' u. a.' : ''}</button>`
    : '';
  const write = offerWrite && key < todayKey()
    ? `<button class="card-link write-on" data-continue="${esc(key)}">weiterschreiben ›</button>` : '';
  return cont || write ? `<div class="card-foot">${cont}${write}</div>` : '';
}

// Jahres-Karten (accent) tragen leise die Kō-Glyphe neben dem Datum: Seit „Um
// diese Zeit“ nach Kō geht (4.2) ist es dieselbe Mikro-Jahreszeit wie heute —
// darum nur die Kanji, der deutsche Name steht schon oben unter der Begrüßung.
function card(label, key, sub, accent, offerWrite) {
  const k = accent ? kouOf(key) : null;
  const kou = k ? `<span class="card-kou" lang="ja" title="${esc(`${k.de} · ${k.reading}`)}">${esc(k.kanji)}</span>` : '';
  return `<div class="card${accent ? ' accent' : ''}" data-day="${esc(key)}">
    <div class="card-head">
      <span class="card-label${accent ? ' accent' : ''}">${label}</span>
      <span class="card-head-end">${kou}${dateLink(key, sub)}</span>
    </div>
    <p class="card-body">${richText(entries[key].text)}</p>${editButton(key)}
    ${cardFoot(key, { offerWrite })}
  </div>`;
}

function renderFilter() {
  const list = filteredEntries();
  const isPeriod = filter.kind === 'period', isThread = filter.kind === 'thread';
  const isSearch = filter.kind === 'search';
  let html = '<div class="stack fade-in">';
  html += `<button class="back-btn" id="back">‹ zurück</button>`;
  if (isSearch) {
    // Das Feld bleibt oben stehen; Tippen verfeinert die Treffer darunter.
    html += `<div ${LANDING} class="filter-head search-head">${searchField('search-input', filter.q)}` +
      `<span class="card-sub" id="search-count"></span></div><div class="stack" id="search-results"></div>`;
  } else if (isThread) {
    // Ein Faden: wie ein Gespräch mit dem eigenen früheren Ich.
    const span = list.length > 1 ? `${shortDate(list[0].key)} – ${shortDate(list[list.length - 1].key)}` : '';
    html += `<div ${LANDING} class="filter-head"><span class="filter-period">↩ Faden</span>` +
      `<span class="card-sub">${esc(span)}</span></div>`;
  } else if (isPeriod) {
    // Blättern statt Kalender-Raster; nicht über heute hinaus. Ohne Zählung —
    // eine Woche ist kein „3 von 7“.
    const next = shiftPeriod(filter, 1);
    html += `<div ${LANDING} class="filter-head"><div class="period-nav">` +
      `<button class="date-nav" id="period-prev" data-shift="-1" aria-label="Zeitraum davor">‹</button>` +
      `<span class="filter-period">${esc(periodLabel(filter))}</span>` +
      `<button class="date-nav" id="period-next" data-shift="1" aria-label="Zeitraum danach" ${next.from > todayKey() ? 'disabled' : ''}>›</button>` +
      `</div></div>`;
  } else {
    html += `<div ${LANDING} class="filter-head"><span class="filter-token c-${tokClass(filter.kind)}">${esc(filter.kind + filter.name)}</span>` +
      `<span class="card-sub">${plural(list.length, 'Eintrag', 'Einträge')}</span></div>`;
  }
  if ((isThread || isPeriod) && !list.length) html += `<p class="empty-text">Hier ist es still.</p>`;
  if (!isSearch) html += filterCards(list);
  html += '</div>';
  main.className = '';
  main.innerHTML = html;
  document.getElementById('back').onclick = goBack;
  main.querySelectorAll('[data-shift]').forEach(el => {
    // Blättern ersetzt den Zeitraum — kein eigener Schritt zurück.
    if (!el.disabled) el.onclick = () => openPeriod(shiftPeriod(filter, Number(el.dataset.shift)), false);
  });
  if (isSearch) {
    const input = document.getElementById('search-input');
    document.getElementById('search-form').onsubmit = e => { e.preventDefault(); input.blur(); };
    input.oninput = () => { filter.q = input.value; renderSearchResults(); };
    renderSearchResults();
    // Am Rechner gleich weitertippen; am Handy bleibt die Tastatur zu, damit man die Treffer sieht.
    if (focusOnRender && !matchMedia('(pointer: coarse)').matches) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  }
}
function filterCards(list, words = null) {
  const isThread = filter.kind === 'thread';
  // Im Monat selbst führt das Datum nirgendwohin Neues — dort bleibt es Text.
  const linkDates = !(filter.kind === 'period' && filter.unit === 'month');
  return list.map((e, i) => {
    const date = linkDates ? dateLink(e.key, humanDate(e.key)) : `<span class="card-sub">${humanDate(e.key)}</span>`;
    // Im Faden führt „fortgesetzt am …“ nur in denselben Faden — dort weglassen.
    // „weiterschreiben ›“ einmal, unter dem jüngsten Eintrag: dort endet das
    // Gespräch, und der neue Eintrag verweist auf den letzten Stand (Kette statt Stern).
    const opts = { showContinued: !isThread, offerWrite: isThread && i === list.length - 1 };
    return `<div class="card" data-day="${esc(e.key)}"><div class="card-head">${date}</div>` +
      `<p class="card-body">${richText(e.text, words)}</p>${editButton(e.key)}${cardFoot(e.key, opts)}</div>`;
  }).join('');
}
// Nur die Treffer neu — das Feld bleibt, mit Fokus und Cursor.
function renderSearchResults() {
  const words = searchWords(filter.q), list = filteredEntries();
  document.getElementById('search-count').textContent = list.length ? plural(list.length, 'Eintrag', 'Einträge') : '';
  document.getElementById('search-results').innerHTML = !words.length ? ''
    : list.length ? filterCards(list, words) : `<p class="empty-text">Dazu steht hier nichts.</p>`;
}

// ── Hilfe (?) — kurz, ruhig; oben Darstellung und Export/Import ──
// Der Hauch der Jahreszeit (Tipp auf „Tsuzuki“) bleibt bewusst ungenannt (4.9).
// Ein zweiter Tipp auf „?“ führt zurück, dorthin, wo man war.
function openHelp() {
  if (view === 'help') { goBack(); return; }
  pushStep();
  view = 'help';
  render();
}
const HELP = [
  ['筆', 'Schreiben', 'Schreib einfach, was war — für heute, mit ‹ › auch für vergangene Tage. ' +
    'Jeder Tastendruck ist sofort als Entwurf gesichert; „Festhalten“ macht ihn zum Eintrag. ' +
    'Ein Tipp auf den Text einer Karte öffnet diesen Tag zum Ändern. ' +
    'Ein leer festgehaltener Tag wird entfernt (mit „Rückgängig“).'],
  ['@', 'Menschen und Themen', '<span class="c-person">@Namen</span> und <span class="c-tag">#Themen</span> ' +
    'erkennt Tsuzuki von selbst, ganz ohne Verwaltung. Ein Tipp darauf zeigt alle Einträge dazu. ' +
    'Ein Eintrag mit <span class="c-tag">#bleibt</span> kommt im Erinnerungsweg öfter wieder.', () => caseSetting()],
  ['省', 'Zurückblicken', 'Hier kommt Vergangenes zurück: der letzte Eintrag, was vor einem Jahr ' +
    '(oder um diese Zeit, in derselben Mikro-Jahreszeit) war, und ein zufälliger Erinnerungsweg. Sonntags und montags die Woche, ' +
    'zu Monats- und Jahresbeginn der vergangene Monat und das Jahr. ' +
    'Ganz unten sucht ein Feld in allen Einträgen — ohne auf Groß- und Kleinschreibung oder Akzente zu achten.'],
  ['続', 'Weiterschreiben', '„weiterschreiben ›“ unter „Zuletzt“ oder einer Jahres-Karte öffnet den heutigen Eintrag ' +
    'mit einem Verweis ↩ auf damals. So wachsen Fäden über die Zeit; ein Tipp auf ↩ zeigt den ganzen Faden.'],
  ['候', 'Mikro-Jahreszeiten', 'Unter dem Datum steht leise eine der 72 alten japanischen ' +
    'Jahreszeiten, jede etwa fünf Tage lang.'],
];
// Sicherungsstatus unter Export/Import: ob der Browser die Daten dauerhaft
// bewahrt, und wann zuletzt exportiert wurde — ein Datum, keine Zählung, kein Mahnen.
const exportedLabel = key => relativeDay(key, k => shortDate(k, 'long'));
// „Import vom 29. November rückgängig · 12 Tage“ — nur solange es etwas zu entfernen gibt.
function undoImportButton() {
  const rec = lastImport();
  const n = rec ? undoableKeys(rec).length : 0;
  if (!n) return '';
  const label = plural(n, 'Tag', 'Tage');
  const day = todayKey(new Date(rec.at));
  const recent = day === todayKey() || day === addDays(todayKey(), -1);   // „von heute“, aber „vom 3. Mai“
  const when = `${recent ? 'von' : 'vom'} ${exportedLabel(day)}`;
  return `<button class="card-link undo-import" id="undo-import" data-label="${label}">` +
    `Import ${esc(when)} rückgängig · ${label}</button>`;
}
function renderBackupStatus() {
  const exp = document.getElementById('export-line');
  if (!exp) return;                                         // Hilfe gerade nicht offen
  const last = pref(EXPORTED);
  const text = last && isValidDay(last) ? `Zuletzt exportiert: ${exportedLabel(last)}.`
    : Object.keys(entries).length ? 'Noch nicht exportiert.' : '';
  exp.textContent = text;
  exp.hidden = !text;
  if (!navigator.storage?.persisted) return;                // Browser ohne Auskunft: lieber nichts sagen
  navigator.storage.persisted().then(p => {
    const el = document.getElementById('persist-line');
    if (!el) return;
    el.textContent = p ? 'Dein Browser bewahrt die Einträge dauerhaft.'
      : 'Dein Browser darf die Einträge bei Platzmangel räumen. Ein Export sichert sie immer.';
    el.hidden = false;
  }).catch(() => {});
}
// Not-Knopf für eine festhängende installierte App: Service-Worker abmelden,
// eigene Caches leeren, frisch laden. localStorage (Einträge, Entwürfe,
// Darstellung) bleibt unberührt. Der Origin mbraeutig.github.io beherbergt auch
// andere Apps — deshalb nur die eigene Registrierung und nur „tsuzuki-“-Caches.
async function reloadApp(btn) {
  btn.disabled = true;
  btn.textContent = 'Lädt …';
  // Erst prüfen, ob das Netz da ist: Ohne Netz und ohne Cache ließe sich die
  // App gar nicht mehr öffnen. Der Zusatz umgeht den Cache des Service-Workers.
  try {
    const r = await fetch(`index.html?frisch=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) throw new Error(String(r.status));
  } catch (e) {
    btn.disabled = false;
    btn.textContent = RELOAD_LABEL;
    toast('Gerade keine Verbindung · die App bleibt, wie sie ist');
    return;
  }
  try {
    const scope = new URL('./', location.href).href;
    const regs = (await navigator.serviceWorker?.getRegistrations?.()) || [];
    await Promise.all(regs.filter(r => r.scope === scope).map(r => r.unregister()));
    if (window.caches) {
      const keys = await caches.keys();
      await Promise.all(keys.filter(k => k.startsWith('tsuzuki-')).map(k => caches.delete(k)));
    }
    // Auch den HTTP-Cache auffrischen (GitHub Pages: max-age=600) — sonst käme
    // nach dem Neuladen womöglich noch der alte Stand.
    await Promise.all(['index.html', 'core.js', 'app.js']
      .map(f => fetch(f, { cache: 'reload' }).catch(() => {})));
  } catch (e) { /* Neuladen hilft trotzdem */ }
  location.reload();
}
// Der Deploy-Stempel 20261129-171854 lesbar als „2026-11-29 17:18" — so sieht
// man in der Hilfe auf einen Blick, ob ein Update angekommen ist. Sonst roh („dev").
function versionLabel(v = VERSION) {
  const m = /^(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)\d\d$/.exec(v);
  return m ? `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}` : v;
}
// Umschalter aus aria-pressed-Knöpfen (Darstellung, Groß/Klein).
function pickButtons(attr, current, options) {
  return options.map(([val, label]) =>
    `<button data-${attr}="${val}" aria-pressed="${current === val}">${label}</button>`).join('');
}
function bindPick(attr, onPick) {
  const buttons = main.querySelectorAll(`[data-${attr}]`);
  buttons.forEach(b => b.onclick = () => {
    buttons.forEach(o => o.setAttribute('aria-pressed', String(o === b)));
    onPick(b.getAttribute(`data-${attr}`));
  });
}
function renderHelp() {
  main.className = 'fade-in';
  main.innerHTML = `<div class="stack help">
    <button class="back-btn" id="back">‹ zurück</button>
    <h2 ${LANDING}>Hilfe</h2>
    <div class="help-sec"><span class="help-glyph" aria-hidden="true">墨</span><div>
      <h3 id="theme-label">Darstellung</h3>
      <p>Hell wie Washi-Papier oder dunkel wie Tusche. „Automatisch“ folgt der Einstellung des Geräts.</p>
      <div class="theme-pick" role="group" aria-labelledby="theme-label">
        ${pickButtons('theme-pick', themeChoice(), [['auto', 'Automatisch'], ['light', 'Hell'], ['dark', 'Dunkel']])}
      </div>
    </div></div>
    <div class="help-sec"><span class="help-glyph" aria-hidden="true">出</span><div>
      <h3>Export und Import</h3>
      <p>Deine Einträge bleiben nur auf diesem Gerät, in diesem Browser. Export sichert alles als eine
        Markdown-Datei; Import liest sie wieder ein und überschreibt nie einen vorhandenen Tag.
        Der letzte Import lässt sich rückgängig machen. Ab und zu exportieren schützt vor Verlust.</p>
      <div class="data-pick">
        <button id="do-export">出 Export</button><button id="do-import">入 Import</button>
      </div>
      <div class="help-status" id="backup-status"><p id="persist-line" hidden></p><p id="export-line" hidden></p>${isIOSBrowserTab()
        ? `<p id="install-line">Auf iPhone und iPad: ${INSTALL_HOW}. Im Browser-Tab löscht iOS die Einträge nach sieben Tagen ohne Besuch.</p>` : ''}</div>
      ${undoImportButton()}
    </div></div>
    ${HELP.map(([g, h, p, extra]) => `<div class="help-sec"><span class="help-glyph" aria-hidden="true">${g}</span>` +
      `<div><h3>${h}</h3><p>${p}</p>${extra ? extra() : ''}</div></div>`).join('')}
    <div class="help-sec"><span class="help-glyph" aria-hidden="true">再</span><div>
      <h3>App neu laden</h3>
      <p>Falls Tsuzuki hängt oder eine neue Version nicht ankommt: lädt die App frisch aus dem Netz.
        Deine Einträge und Entwürfe bleiben, wo sie sind.</p>
      <div class="data-pick"><button id="do-reload">${RELOAD_LABEL}</button></div>
    </div></div>
    <p class="help-note">Kein Streak, kein Zwang. Manches zeigt sich erst, wenn man es antippt.</p>
    <p class="help-version">Version ${esc(versionLabel())}</p>
  </div>`;
  document.getElementById('back').onclick = goBack;
  document.getElementById('do-export').onclick = exportMarkdown;
  document.getElementById('do-import').onclick = () => importInput.click();
  document.getElementById('do-reload').onclick = e => reloadApp(e.currentTarget);
  const undo = document.getElementById('undo-import');
  // Entfernt Tage — darum ein zweiter Tipp statt eines Dialogs.
  if (undo) undo.onclick = () => {
    if (undo.dataset.armed) { undoImport(); return; }
    undo.dataset.armed = '1';
    undo.textContent = `Wirklich ${undo.dataset.label} entfernen? Nochmal tippen`;
  };
  renderBackupStatus();
  bindPick('theme-pick', setTheme);
  bindPick('case-pick', val => {
    setMergeCase(val === 'merge');
    // Ein offener @/#-Filter (Hilfe von dort geöffnet) folgt der neuen Zählung.
    if (filter && (filter.kind === '@' || filter.kind === '#')) filter.name = overviewName(filter.kind, filter.name);
    document.getElementById('case-note').textContent = caseNote();
  });
}
// Groß/Klein bei @ und # — Standard unterscheiden, auf Wunsch zusammenfassen (7.1).
function caseNote() {
  return mergeCase()
    ? '@Nico und @nico sind eine Person; angezeigt wird die häufigste Schreibweise.'
    : 'Groß- und Kleinschreibung zählt: @Nico und @nico sind zwei.';
}
function caseSetting() {
  return `<p class="case-note" id="case-note">${caseNote()}</p>` +
    `<div class="theme-pick" role="group" aria-label="Groß- und Kleinschreibung bei @ und #">` +
    pickButtons('case-pick', mergeCase() ? 'merge' : 'exact', [['exact', 'Unterscheiden'], ['merge', 'Zusammenfassen']]) +
    `</div>`;
}

helpBtn.addEventListener('click', openHelp);

// Screenreader hören, wo man ist; die Hilfe gehört zu keinem der beiden.
const current = on => (on ? ' aria-current="page"' : '');
function renderNav() {
  const w = view === 'write', r = view === 'reflect' || view === 'filter';
  nav.innerHTML = `
    <button class="nav-btn ${w ? 'active' : ''}" id="nav-write"${current(w)}><span class="nav-glyph" aria-hidden="true">筆</span><span class="nav-label">Schreiben</span></button>
    <button class="nav-btn ${r ? 'active' : ''}" id="nav-reflect"${current(r)}><span class="nav-glyph" aria-hidden="true">省</span><span class="nav-label">Zurückblicken</span></button>
  `;
  document.getElementById('nav-write').onclick = openWriteTab;
  document.getElementById('nav-reflect').onclick = openReflectTab;
}

// ── Ein Hauch der Jahreszeit (Tipp auf „Tsuzuki“) ─────────────
// Ensō um 続, ein Dutzend Elemente der aktuellen Jahreszeit (七十二候) und
// „Tsuzuki“ blendet kurz zu „Fortsetzung“. Nach ~6 s ist alles fort. Kein
// Zähler, nichts zu sammeln — nur ein Augenblick. Bewegung reduziert → nur
// Überblendungen, keine fliegenden Elemente.
const BREATH_MS = 6500;
const brandEl = document.getElementById('brand');
let breathing = false;
function seasonBreath(season = seasonOf(todayKey())) {
  if (breathing) return;
  breathing = true;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const layer = document.createElement('div');
  layer.className = `breath ${season}`;
  layer.setAttribute('aria-hidden', 'true');
  if (!still) {
    const rnd = (a, b) => a + Math.random() * (b - a);
    for (let i = 0; i < 14; i++) {
      const p = document.createElement('i');
      const s = season === 'summer' ? rnd(4, 6) : season === 'winter' ? rnd(4, 8) : rnd(8, 13);
      p.style.setProperty('--x', `${rnd(2, 96).toFixed(1)}%`);
      p.style.setProperty('--s', `${s.toFixed(1)}px`);
      p.style.setProperty('--d', `${rnd(0, 1.6).toFixed(2)}s`);
      p.style.setProperty('--dur', `${rnd(3.6, 4.8).toFixed(2)}s`);
      p.style.setProperty('--drift', `${rnd(-60, 60).toFixed(0)}px`);
      p.style.setProperty('--rot', `${rnd(-300, 300).toFixed(0)}deg`);
      layer.appendChild(p);
    }
  }
  document.body.appendChild(layer);
  brandEl.classList.add('breathing', 'meaning');
  setTimeout(() => brandEl.classList.remove('meaning'), 3200);
  setTimeout(() => { layer.remove(); brandEl.classList.remove('breathing'); breathing = false; }, BREATH_MS);
}
// Langes Drücken (oder Shift+Tipp/Enter): Kirschblüten 桜 zu jeder Jahreszeit.
const HOLD_MS = 600;
let holdTimer = null, held = false;
brandEl.addEventListener('pointerdown', e => {
  if (e.button > 0) return;
  held = false;
  clearTimeout(holdTimer);
  holdTimer = setTimeout(() => { held = true; seasonBreath('spring'); }, HOLD_MS);
});
for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) {
  brandEl.addEventListener(ev, () => clearTimeout(holdTimer));
}
brandEl.addEventListener('contextmenu', e => e.preventDefault());   // kein Kontextmenü beim Halten
brandEl.addEventListener('click', e => {
  if (held) { held = false; if (e.detail) return; }   // das Loslassen nach dem Halten ist kein Tipp
  seasonBreath(e.shiftKey ? 'spring' : undefined);
});

// Tokens im Text sind <span role="button"> — Enter/Leertaste wie ein Klick.
main.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('span[role="button"]')) {
    e.preventDefault();
    e.target.click();
  }
});

// ── Neuer Tag beim Zurückkehren ───────────────────────────────
// Eine installierte App bleibt oft tagelang im Hintergrund offen. Kommt sie
// nach der Tagesgrenze (4 Uhr, siehe todayKey) zurück, soll „heute“ auch heute
// sein — sonst landet der Morgen-Eintrag auf dem Vortag. Beim aktiven Schreiben
// über die Grenze passiert nichts (es gibt kein Ereignis): man schreibt für den
// Tag, den man begann.
function onResume() {
  if (document.visibilityState === 'hidden') return;
  const prevDay = renderedDay;
  // Derselbe Tag: nur auffrischen, falls ein anderes Fenster inzwischen geschrieben
  // hat — im Hintergrund kann das storage-Ereignis ausbleiben.
  if (todayKey() === prevDay) { refreshFromStorage(); return; }
  if (view === 'write' && activeDate === prevDay) {
    const hadDraft = prevDay in drafts;     // bleibt gespeichert → „Offene Entwürfe“
    openWrite(todayKey());
    if (hadDraft) toast('Ein neuer Tag · dein Entwurf wartet unter „Offene Entwürfe“');
  } else {
    render();                               // Rückblick, Datums-Beschriftungen auffrischen
  }
}
document.addEventListener('visibilitychange', onResume);
window.addEventListener('pageshow', onResume);

importInput.addEventListener('change', e => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => importMarkdown(String(reader.result));
  reader.onerror = () => toast('Datei konnte nicht gelesen werden');
  reader.readAsText(file);
  importInput.value = '';
});

// ── Service Worker ────────────────────────────────────────────
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  // Neue Version aktiv → sanft anbieten. Neu laden ist sicher, Entwürfe sind gespeichert.
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) toast('Neue Version bereit', 'Neu laden', () => location.reload());
  });
}

reconcile();   // neu geladen mitten in einer Ansicht: alte Verlaufseinträge räumen
if (view === 'write') openWrite(todayKey()); else render();
window.__tsuzukiReady = true;   // für die Startmeldung in index.html: app.js ist angelaufen
