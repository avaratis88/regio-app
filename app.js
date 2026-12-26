'use strict';
const $ = s => document.querySelector(s);
const app = $('#app'), tabs = $('#tabs');
let daten = null, block = null, tab = 'block', wahl = null, sono = 0;
// eigene Einträge, getrennt vom Inhalt gespeichert: bleiben beim Laden einer neuen Datei und bei App-Updates erhalten
let notizen = {}, favoriten = [];

/* ---------- Speicher (nur auf diesem Gerät) ---------- */
const db = () => new Promise((ok, no) => {
  const r = indexedDB.open('regio', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function kv(mode, fn) {
  const d = await db();
  return new Promise((ok, no) => {
    const t = d.transaction('kv', mode), q = fn(t.objectStore('kv'));
    t.oncomplete = () => { d.close(); ok(q.result); }; t.onerror = t.onabort = () => { d.close(); no(t.error); };
  });
}

/* ---------- Eigene Notizen und Favoriten ---------- */
function notizFeld() {
  const id = block.id, stand = h('small', { role: 'status' }, 'Nur auf diesem Gerät. Keine Patientendaten.');
  const feld = h('textarea', { rows: 1, 'aria-label': 'Eigene Notiz', placeholder: 'z. B. Hausstandard' });
  feld.value = notizen[id] || '';
  const hoch = () => { feld.style.height = 'auto'; feld.style.height = feld.scrollHeight + 2 + 'px'; };
  feld.addEventListener('input', () => {
    if (feld.value.trim()) notizen[id] = feld.value; else delete notizen[id];
    hoch();
    // bei jeder Eingabe sofort speichern: iOS beendet die App ohne Vorwarnung
    kv('readwrite', s => s.put(notizen, 'notizen')).then(() => { stand.textContent = 'Gespeichert'; }, () => { stand.textContent = 'Nicht gespeichert, Speicher prüfen'; });
  });
  requestAnimationFrame(hoch);
  return h('section', { class: 'notiz' }, h('h2', {}, 'Eigene Notiz'), feld, stand);
}
function stern() {
  const b = $('#fav'); b.hidden = !block; if (!block) return;
  const an = favoriten.includes(block.id);
  b.textContent = an ? '★' : '☆'; b.setAttribute('aria-pressed', String(an));
}
function merke() {
  const id = block.id; favoriten = favoriten.includes(id) ? favoriten.filter(x => x !== id) : [...favoriten, id];
  kv('readwrite', s => s.put(favoriten, 'favoriten')).catch(() => {}); stern();
}

/* ---------- DOM-Helfer ---------- */
// Zahlenbereiche und Grenzwerte nicht über zwei Zeilen trennen: „24–30 h“, „≥ 12 h“
const zusammen = t => t.replace(/(\d)–(?=\d)/g, '$1\u2060–\u2060').replace(/([≥≤<>±]) (?=\d)/g, '$1\u00a0').replace(/ (?=\*+$)/, '\u00a0');
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'on') e.addEventListener('click', v); else if (k === 'c') e.style.setProperty('--c', v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter(x => x != null).map(x => typeof x === 'string' ? zusammen(x) : x)); return e;
}
const NS = 'http://www.w3.org/2000/svg';
// SVG aus der Inhaltsdatei: nur zeichnende Elemente, keine Skripte oder Verweise
const OK = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan']);
function svg(text) {
  const root = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
  if (root.nodeName !== 'svg') return h('p', {}, 'Zeichnung nicht lesbar.');
  for (const e of [...root.querySelectorAll('*')]) {
    if (!OK.has(e.localName)) { e.remove(); continue; }
    for (const a of [...e.attributes]) if (/^on|href|^style$/i.test(a.name)) e.removeAttribute(a.name);
  }
  return document.importNode(root, true);
}
const bild = s => /^data:image\/(jpeg|png|webp);base64,/.test(s) ? s : '';
const liste = (tag, a) => h(tag, {}, a.map(t => h('li', {}, t)));

/* ---------- Ansichten ---------- */
function start() {
  block = null; stern(); tabs.hidden = true; $('#back').hidden = true; $('#title').textContent = 'Regio'; $('#more').hidden = !daten;
  if (!daten) {
    app.replaceChildren(h('h2', {}, 'Inhalt laden'),
      h('p', {}, 'Diese App ist leer. Lade einmal deine Inhaltsdatei (.txt) oder füge ihren Text ein. Er bleibt nur auf diesem Gerät, danach geht alles offline.'),
      ladeFeld('Inhaltsdatei laden'), anleitung(true));
    return;
  }
  menue();
}

/* ---------- Inhaltsmenü mit Körperauswahl ---------- */
const TEILE = { hals: 'Kopf/Hals', schulter: 'Schulter', oberarm: 'Oberarm', ellenbogen: 'Ellenbogen', unterarm: 'Unterarm', hand: 'Hand',
  brust: 'Brustkorb', ruecken: 'Rücken', bauch: 'Bauch', huefte: 'Hüfte/Leiste', oberschenkel: 'Oberschenkel', knie: 'Knie', unterschenkel: 'Unterschenkel', fuss: 'Fuß' };
// nur eigene Zuordnung nach Block-Kennung; abgeleitet aus Indikation und Ausbreitung in der Inhaltsdatei
const ORTE = {
  cervicalis: 'hals schulter', interskalenaer: 'schulter oberarm', supraklavikulaer: 'schulter oberarm ellenbogen unterarm hand',
  infraklavikulaer: 'oberarm ellenbogen unterarm hand', kostoklavikulaer: 'schulter oberarm ellenbogen unterarm hand', axillaer: 'oberarm ellenbogen unterarm hand',
  schulter: 'schulter', ellenbogen: 'hand', unterarm: 'hand',
  lumbalplexus: 'huefte oberschenkel knie unterschenkel', fasciailiaca: 'huefte oberschenkel knie unterschenkel', peng: 'huefte',
  femoralis: 'huefte oberschenkel knie unterschenkel fuss', adduktorenkanal: 'knie unterschenkel fuss', lfcn: 'huefte oberschenkel',
  obturatorius: 'huefte oberschenkel knie', 'ischiadicus-proximal': 'huefte oberschenkel knie unterschenkel fuss', popliteal: 'unterschenkel fuss',
  genikular: 'knie', ipack: 'knie', knoechel: 'fuss',
  interkostal: 'brust bauch', pecs: 'brust', serratus: 'brust', paravertebral: 'brust ruecken', esp: 'ruecken', tap: 'bauch huefte', rektus: 'bauch', ql: 'bauch',
  spinale: 'ruecken bauch huefte oberschenkel knie unterschenkel fuss', pda: 'ruecken brust bauch huefte oberschenkel knie unterschenkel fuss', kaudal: 'huefte' };
let ort = null;
const REGION = { hals: 'hals', brust: 'rumpf', ruecken: 'rumpf', bauch: 'rumpf', huefte: 'bein', oberschenkel: 'bein', knie: 'bein', unterschenkel: 'bein', fuss: 'bein' }; // sonst Arm
const FARBE = { 'Hals': 'hals', 'Obere Extremität': 'arm', 'Untere Extremität': 'bein', 'Rumpf': 'rumpf', 'Neuraxial': 'neuro' };

function figur(hinten) {
  const el = (tag, a) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); return e; };
  const svg_ = el('svg', { viewBox: '0 0 200 452', class: 'figur' });
  const teil = (id, ...formen) => {
    const g = el('g', { class: 'teil ' + (REGION[id] || 'arm'), 'data-ort': id, role: 'button', tabindex: '0', 'aria-label': `${TEILE[id]}${hinten ? ', Rückansicht' : ''}` });
    for (const [tag, a] of formen) { g.append(el(tag, { ...a, class: 'treffer' }), el(tag, a)); }
    const w = () => waehleOrt(id);
    g.addEventListener('click', w);
    g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); w(); } });
    svg_.append(g);
  };
  const p = d => ['path', { d }];
  const beide = d => [p(d), ['path', { d, transform: 'matrix(-1 0 0 1 200 0)' }]];
  if (hinten) teil('ruecken', p('M60 112.7L58.2 112.7L57.6 113.1L57.3 113.7L57.3 114.3L59.1 117.6L60 119.9L61.3 125.2L62.9 141.7L66.1 161.5L67.4 173.7L67.5 177.8L67.1 182.1L66.3 187.1L63.8 199.6L63.8 200.2L64.1 200.8L64.7 201.2L65.2 201.3L134.8 201.3L135.7 201L136.1 200.3L136.2 199.6L133.7 187.1L132.9 182.1L132.5 177.6L132.7 172L133.9 161.5L137.1 141.8L138.7 125.2L139.9 120L140.9 117.6L142.6 114.7L142.7 114L142.5 113.3L141.9 112.8L141.4 112.6L140 112.7L139.3 112.3L135.5 104.8L135 104.3L134.2 104L129.2 104L128.6 103.8L128.2 103.3L128.1 84.5L127.8 83.6L127.4 83.2L126.7 83L72.8 83.1L72.2 83.6L71.9 84.3L71.8 103.3L71.4 103.8L70.8 104L65.8 104L65 104.3L64.5 104.8L60.8 112.2Z'));
  else {
    teil('brust', p('M60 112.7L58.2 112.7L57.6 113.1L57.3 113.7L57.3 114.3L59.4 118.2L60.2 120.5L60.8 122.9L61.6 128.2L62.9 141.8L63.4 145.1L63.7 145.7L64.2 146L135.2 146.1L136 145.9L136.6 145.2L137.5 139.1L138.4 128L139.1 123L139.8 120.5L140.6 118.2L142.6 114.7L142.7 113.9L142.5 113.2L141.9 112.8L141.4 112.6L140 112.7L139.3 112.3L135.5 104.8L135 104.3L134.2 104L129.2 104L128.6 103.8L128.3 103.3L128.1 102.8L128.1 84.3L127.9 83.7L127.2 83.1L72.8 83.1L72.2 83.6L71.9 84.3L71.8 103.3L71.4 103.8L70.8 104L65.8 104L65 104.3L64.5 104.8L60.8 112.2Z'));
    teil('bauch', p('M66.7 184.7L63.8 200.2L64.1 200.8L64.7 201.2L65.2 201.3L134.8 201.3L135.6 201.1L136 200.6L136.2 199.8L133.2 184.5L132.7 180L132.5 175.8L132.7 172L133.6 164L135.8 150L135.5 149.1L135 148.6L134.4 148.4L65.6 148.4L64.8 148.7L64.3 149.3L64.2 150L66.1 161.5L67 168.3L67.4 173.7L67.5 177.6Z'));
  }
  teil('hals', p('M100 5.2L95 5.7L91.6 6.6L88.7 8L86.4 9.9L84.5 12.6L83 16L81.6 21.1L81.1 24.6L81.3 30.2L82.3 37.8L83.5 43.6L85.2 49.1L85.9 50.7L87.7 53.8L91.3 58.2L93.5 60.5L95.3 62L96.6 62.7L97.9 62.9L102.6 62.9L103.9 62.5L104.7 62L106.5 60.5L108.7 58.2L111.1 55.3L113.2 52.3L114.8 49L116.5 43.6L118 35.9L118.8 28.2L118.7 22.9L117.6 17.7L115.5 12.7L113.7 10L111.5 8.1L108.4 6.6L105 5.7Z'), p('M74.7 77.4L74.5 77.8L74.5 80.6L74.7 81L75.1 81.2L124.9 81.2L125.3 81L125.5 80.6L125.5 77.7L124.8 77L123.6 76.5L116 75L113.8 73.9L112 72.4L111.4 71.1L110.9 68.6L110.9 66.5L111.8 61.9L111.7 61.5L111.2 61.3L110.7 61.4L107.8 64.2L105.7 65.6L103.5 66.4L101.5 66.6L97.5 66.6L95.3 66.1L93.2 65L91.1 63.2L89.3 61.4L88.6 61.3L88.3 61.6L88.2 62L89.1 66.5L89.1 68.6L88.6 71.1L87.8 72.7L85.8 74.2L84 75L76.4 76.5L75.3 76.9Z'));
  teil('schulter', ...beide('M132.1 78.8L131 79.1L130.5 80.1L130.5 100.2L130.9 101.2L131.8 101.6L136 101.6L136.6 101.9L140.5 109.4L141.4 110L158.9 107.4L159.6 107L160 106.3L160 105.6L157.5 99.1L152.7 87.4L152 86.1L150.4 84.2L148.2 82.6L145.7 81.6L142.8 81.2L137.2 79.4Z'));
  teil('oberarm', ...beide('M143.8 112.1L143.2 112.4L142.8 112.8L142.6 113.3L142.7 114L149.7 130.1L156.9 148.4L157.6 148.9L158.3 148.9L170.9 146.9L171.5 146.7L172 146L172.1 145.3L169.7 135.7L165.3 121L161.6 110.1L160.9 109.6L160.2 109.5Z'));
  teil('ellenbogen', ...beide('M159.6 151.1L158.7 151.6L158.4 152.3L158.4 152.8L161.1 161L163.5 170.1L164.6 173.4L165.2 173.8L165.9 173.9L178.5 171.9L179.2 171.5L179.7 170.6L179.5 169.6L175.1 156.9L173.3 150.2L172.9 149.6L172.3 149.2L171.7 149.1Z'));
  teil('unterarm', ...beide('M179.6 174L166.7 176.2L166.2 176.7L166 177.3L166.1 177.9L179.6 211.3L180.1 211.8L180.9 212L187.4 210.9L188 210.2L188.1 209.6L185.7 195.8L183.3 184.1L180.9 174.7L180.4 174.2Z'));
  teil('hand', ...beide('M179.4 228.9L179.9 232L181.1 235.2L181.6 235.6L182.1 235.7L182.7 235.5L183.2 234.8L183.7 234.6L184.3 234.6L184.9 234.9L189 247L189.9 247.7L190.9 247.5L191.4 247L192.5 244.5L193.2 241.7L194.1 234.7L194.2 228.6L193.8 224.6L193 220.7L191.4 216.5L189.5 213.2L189.1 213.1L181.2 214.3L180.7 214.6L180.6 215L180.8 217.4L180.1 219.1L179.5 225Z'));
  teil('huefte', p('M64.3 203.6L63.5 203.9L63 204.5L62 209.8L61.2 212.4L60.8 214.5L60.2 222.2L59.1 229.9L59.1 232.4L59.7 235.1L59.8 245.4L60.1 246L60.6 246.5L61.3 246.7L94.6 246.7L95.2 246.4L95.6 245.8L95.8 243.4L96.7 241.6L98.1 240.5L100 240.1L101.7 240.4L103.2 241.5L104.1 243.1L104.4 245.8L104.8 246.4L105.6 246.7L138.7 246.7L139.5 246.5L140 245.9L140.3 240.5L140.3 235.1L140.9 232.4L140.9 229.9L139.5 219.7L139.1 214.2L138.7 212.1L138 209.8L137 204.7L136.4 203.8L135.7 203.6Z'));
  teil('oberschenkel', ...beide('M105.8 250.8L104.8 251.2L104.4 252.1L104.7 263.6L105.4 279.3L107.4 305.6L107.9 306.1L108.7 306.3L130.7 306.3L131.3 306.2L131.9 305.7L132.1 305.1L136 281.4L138.7 261.9L139.5 254.2L139.7 252.2L139.6 251.7L139 251L138.3 250.8Z'));
  teil('knie', ...beide('M109 308.6L108 309L107.6 310L108.4 325.3L108.8 343.2L108.9 343.9L109.4 344.4L110.2 344.6L129.4 344.6L130.1 344.4L130.6 343.9L130.8 343.2L129.9 332.8L129.8 325.4L130.3 319.4L131.4 310.3L131.2 309.3L130.7 308.8L130 308.6Z'));
  teil('unterschenkel', ...beide('M110.3 346.9L109.4 347.3L109 348L109.1 351.1L109.9 361.1L113.2 392.1L114.6 413.7L115.1 414.6L115.9 414.9L123.4 414.9L124.2 414.5L124.5 413.7L126.8 392L130.3 368L131.1 357.6L131 348L130.6 347.3L129.8 346.9Z'));
  teil('fuss', ...beide('M115.5 417.2L115 417.4L114.8 417.9L114.9 422.8L114.4 424.6L114.3 425.9L113.8 436.1L113.9 438.2L114.5 440L114.6 444.9L115.1 445.8L116.1 446.1L116.8 445.8L117.3 445.3L117.9 442.3L118.5 441.7L119.9 441.6L120.5 441.9L120.9 442.5L121.2 444.1L121.6 444.5L122.1 444.4L122.7 443.8L123.3 443.5L124.9 444L125.3 443.8L125.5 443L125.9 442.5L126.6 442.4L127.5 442.6L127.9 442.4L128.3 440.5L128.8 440.1L129.7 440L130.1 439.8L130.4 438.3L130.2 437.6L129.2 436.8L128.5 434.9L126.1 429.8L125.8 428.5L125.5 424.1L124.7 422L124.3 417.5L123.7 417.2Z'));
  return h('figure', {}, svg_, h('figcaption', {}, hinten ? 'hinten' : 'vorn'));
}

/* ---------- Suche nach OP und Block ---------- */
let suche = '';
// Umlaute, ihre Umschreibung (ae, oe, ue) und Bindestriche gleich behandeln
const glatt = s => s.toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/([ao])e/g, '$1').replace(/(^|[^aeoq])ue/g, '$1u');
const worte = s => glatt(s).split(/[^a-z0-9]+/).filter(Boolean);
// jedes Suchwort muss am Wortanfang oder (ab 3 Zeichen) am Wortende stehen, ab 4 Zeichen auch im Wort; „Hüfttep“ findet auch „Hüft-TEP“. 0 = kein Treffer
function rang(q, name, auch) {
  const w = worte(q), n = worte(name), a = worte(auch || ''), eng = w.join('');
  const drin = l => w.every(x => l.some(y => y.startsWith(x) || x.length > 2 && y.endsWith(x) || x.length > 3 && y.includes(x)));
  const dicht = l => eng.length > 3 && l.join('').includes(eng);
  if (!w.length) return 0;
  if (n.includes(eng) || a.includes(eng) || n.join('').startsWith(eng)) return 4;
  if (drin(n) || dicht(n)) return 3;
  return drin([...n, ...a]) || (auch || '').split(' ').some(t => dicht(worte(t))) ? 2 : 0;
}
const finde = (l, name, auch) => l.map(x => [rang(suche, name(x), auch(x)), x]).filter(x => x[0]).sort((x, y) => y[0] - x[0]).map(x => x[1]);
function opKarte(o) {
  const gruppe_ = (art, titel) => {
    const l = o.bloecke.filter(x => x[1] === art).map(([id, , text]) => [daten.bloecke.find(b => b.id === id), text]).filter(x => x[0]);
    return l.length ? [h('h3', {}, titel), h('ul', {}, l.map(([b, text]) => h('li', {}, h('button', { type: 'button', on: () => oeffne(b) },
      h('span', {}, b.name, text ? h('small', {}, text) : null), h('i', {}, '›')))))] : [];
  };
  return h('section', { class: 'region op' }, h('h2', {}, o.name), gruppe_('a', 'Zur Anästhesie geeignet'), gruppe_('s', 'Analgesie oder Ergänzung'),
    h('p', { class: 'mut' }, o.hinweis ? h('b', {}, o.hinweis) : null, 'Quelle: ' + o.quelle));
}
function treffer() {
  const ops = daten.ops?.liste || [], namen = daten.ops?.namen || {};
  const o = finde(ops, x => x.name, x => x.auch), b = finde(daten.bloecke, x => x.name, x => namen[x.id]);
  const setze = t => { suche = t; $('#suche').value = t; zeigeSuche(); scrollTo(0, 0); };
  const knopf = (text, fn) => h('li', {}, h('button', { type: 'button', on: fn }, text, h('i', {}, '›')));
  const bl = b.length ? h('section', { class: 'region' }, h('h2', {}, 'Blöcke', h('span', {}, String(b.length))), h('ul', {}, b.map(x => knopf(x.name, () => oeffne(x))))) : null;
  // viele Eingriffe: erst eine kurze Auswahlliste
  const viele = (l, titel) => h('section', { class: 'region' }, h('h2', {}, titel, h('span', {}, String(l.length))), h('ul', {}, l.map(x => knopf(x.name, () => setze(x.name)))));
  const genau = o.filter(x => glatt(x.name) === glatt(suche.trim())), zeig = genau.length ? genau : o;
  return [h('p', { class: 'mut', role: 'status' }, o.length || b.length ? 'Vorschläge aus den hinterlegten Lehrbüchern. Du entscheidest im Einzelfall.' : ops.length ? 'Nichts gefunden. Diese Eingriffe sind hinterlegt:' : 'Nichts gefunden. Für die Suche nach OPs bitte die neue Inhaltsdatei laden.'),
    ...(genau.length ? [] : [bl]), ...(zeig.length > 3 ? [viele(zeig, 'Eingriffe')] : zeig.map(opKarte)), ...(genau.length ? [bl] : []),
    !o.length && !b.length && ops.length ? viele(ops, 'Alle Eingriffe') : null].filter(Boolean);
}
function zeigeSuche() {
  const an = !!worte(suche).length;
  $('#leeren').hidden = !suche; $('#treffer').hidden = !an; $('.menue').hidden = an; if ($('.sicher')) $('.sicher').hidden = an;
  $('#treffer').replaceChildren(...(an ? treffer() : []));
}
function suchFeld() {
  const feld = h('input', { id: 'suche', type: 'search', placeholder: daten.ops ? 'OP oder Block suchen, z. B. Hüft-TEP' : 'Block suchen', 'aria-label': 'OP oder Block suchen', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'search' });
  feld.value = suche;
  feld.addEventListener('input', () => { suche = feld.value; zeigeSuche(); });
  feld.addEventListener('keydown', e => { if (e.key === 'Enter') feld.blur(); });
  return h('div', { class: 'suche' }, feld, h('button', { id: 'leeren', type: 'button', 'aria-label': 'Suche leeren', on: () => { suche = feld.value = ''; zeigeSuche(); feld.focus(); } }, '×'));
}

function menue() {
  const liste_ = h('div', { id: 'liste' });
  const karten = daten.sicherheit?.karten || [];
  app.replaceChildren(suchFeld(), h('div', { id: 'treffer' }), karten.length ? h('nav', { class: 'sicher', 'aria-label': 'Sicherheit' }, karten.map((k, i) =>
    h('button', { type: 'button', class: k.dringend ? 'rot' : false, on: () => { sicherheit(i); scrollTo(0, 0); } }, k.kurz))) : '',
  h('div', { class: 'menue' },
    h('div', { class: 'koerper' }, h('div', { class: 'figuren' }, figur(false), figur(true))), liste_));
  fuelle(); zeigeSuche();
}
/* ---------- Sicherheits-Karte ---------- */
function sicherheit(i) {
  const { karten } = daten.sicherheit, k = karten[i];
  block = null; stern(); $('#back').hidden = false; $('#more').hidden = true; $('#title').textContent = k.titel; tabs.hidden = false;
  tabs.replaceChildren(...karten.map((x, n) => h('button', { type: 'button', class: 'eng', 'aria-selected': String(n === i), on: () => { sicherheit(n); scrollTo(0, 0); } }, x.kurz)));
  app.replaceChildren(...k.teile.flatMap(t => [
    t.titel ? h('h2', {}, t.titel) : null,
    t.text ? h('p', { class: t.warnung ? 'warn' : false }, t.text) : null,
    t.liste ? liste(t.nummeriert ? 'ol' : 'ul', t.liste) : null,
    t.tabelle ? h('div', { class: 'tab' }, h('table', {}, h('thead', {}, h('tr', {}, t.kopf.map(x => h('th', { scope: 'col' }, x)))),
      h('tbody', {}, t.tabelle.map(z => h('tr', {}, z.map((x, n) => h(n ? 'td' : 'th', n ? {} : { scope: 'row' }, x))))))) : null
  ].filter(Boolean)), h('h2', {}, 'Quellen und Stand'), liste('ul', k.quellen));
}
function waehleOrt(id) { ort = ort === id || id == null ? null : id; fuelle(); }
function fuelle() {
  const passt = b => !ort || (ORTE[b.id] || '').split(' ').includes(ort);
  const treffer = daten.bloecke.filter(passt);
  for (const g of document.querySelectorAll('[data-ort]')) g.setAttribute('aria-pressed', String(g.dataset.ort === ort));
  const eintrag = b => h('li', {}, h('button', { type: 'button', on: () => oeffne(b) }, b.name, h('i', {}, '›')));
  const fav = treffer.filter(b => favoriten.includes(b.id));
  $('#liste').replaceChildren(
    h('div', { class: 'status', role: 'status' }, h('span', {}, h('b', {}, ort ? TEILE[ort] : 'Alle Blöcke'), ` ${treffer.length}`),
      ort ? h('button', { type: 'button', on: () => waehleOrt(null) }, 'Alle anzeigen') : h('span', { class: 'mut' }, 'Körperteil antippen zum Filtern')),
    fav.length ? h('section', { class: 'region fav' }, h('h2', {}, 'Favoriten', h('span', {}, String(fav.length))), h('ul', {}, fav.map(eintrag))) : '',
    ...[...new Set(treffer.map(b => b.region))].map(r => h('section', { class: 'region ' + (FARBE[r] || '') },
      h('h2', {}, r, h('span', {}, String(treffer.filter(b => b.region === r).length))),
      h('ul', {}, treffer.filter(b => b.region === r).map(eintrag)))));
}
function ladeFeld(knopf) {
  const feld = h('textarea', { rows: 4, 'aria-label': 'Text der Inhaltsdatei', placeholder: 'Oder hier den Text der .txt einfügen', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' });
  // Eingefügten Text direkt übernehmen: Hunderttausende Zeichen im Feld darzustellen bremst das Handy
  feld.addEventListener('paste', ev => {
    const t = ev.clipboardData?.getData('text/plain');
    if (t && !feld.value) { ev.preventDefault(); uebernimm(t); }
  });
  return h('div', {}, h('button', { class: 'btn', type: 'button', on: () => $('#file').click() }, knopf), feld,
    h('button', { class: 'btn sec', type: 'button', on: () => uebernimm(feld.value) }, 'Text übernehmen'));
}
function anleitung(offen) {
  const teil = (t, a) => [h('h3', {}, t), liste('ol', a)];
  return h('details', { open: offen }, h('summary', {}, 'Anleitung'),
    teil('Einrichten', ['In Safari auf Teilen tippen, dann „Zum Home-Bildschirm“.', 'Die App ab jetzt vom Home-Bildschirm starten. Safari und die App speichern getrennt, also den Inhalt erst dort laden.']),
    teil('Inhalt als Datei laden', ['Die .txt in „Dateien“ sichern.', 'Hier „Inhaltsdatei laden“ antippen und die Datei auswählen.']),
    teil('Inhalt als Text einfügen', ['Die .txt öffnen, alles auswählen und kopieren.', 'Hier ins Textfeld tippen und „Einsetzen“ wählen. Der Text wird sofort übernommen.', 'Kommt „unvollständig“, wurde nicht alles kopiert. Dann den Weg über die Datei nehmen.']),
    teil('Benutzen', ['Oben auf der Startseite eine OP oder einen Block suchen, z. B. „Hüft-TEP“, „Sectio“ oder „TUR-B“.', 'Eintrag in der Liste rechts oder Struktur im Bild antippen: Sie wird in allen Bildern markiert. Nochmal tippen hebt die Auswahl auf.', '„Alle“ zeigt sämtliche Markierungen im Sonobild.', 'Der Pfeil unten rechts vergrößert ein Bild. Fotos und Grafiken öffnen sich auch beim Antippen.', 'Gestrichelt heißt: Grenze nicht sicher oder Sollverlauf.', 'Unten wechselst du zwischen Block, Ausbreitung, Lagerung und Bilder. Bei den Bildern springst du oben zur Kategorie.', 'Der Stern oben rechts merkt einen Block als Favorit, er steht dann ganz oben im Menü.', 'Unter „Eigene Notiz“ im Reiter Block kannst du z. B. euren Hausstandard eintragen.']),
    teil('Inhalt aktualisieren', ['Auf der Startseite oben rechts „Inhalt“ antippen.', 'Neue Datei laden oder neuen Text einfügen. Der alte Inhalt wird ersetzt, Notizen und Favoriten bleiben.', 'Löschst du die App vom Home-Bildschirm, sind auch Notizen und Favoriten weg.']));
}
function verwalten() {
  block = null; tabs.hidden = true; $('#back').hidden = false; $('#more').hidden = true; $('#title').textContent = 'Inhalt';
  let sicher = false;
  const weg = h('button', { class: 'btn sec', type: 'button', on: async () => {
    if (!sicher) { sicher = true; weg.textContent = 'Wirklich löschen? Nochmal tippen'; return; }
    await kv('readwrite', s => s.delete('daten')); daten = null; start();
  } }, 'Inhalt von diesem Gerät löschen (Notizen bleiben)');
  app.replaceChildren(h('p', {}, `${daten.bloecke.length} ${daten.bloecke.length === 1 ? 'Block' : 'Blöcke'}, Stand ${daten.stand}.`),
    ladeFeld('Neue Inhaltsdatei laden'), anleitung(false), weg);
}
function oeffne(b) {
  block = b; tab = 'block'; wahl = null; sono = 0;
  $('#back').hidden = false; $('#more').hidden = true; $('#title').textContent = b.name; stern(); zeichne(); scrollTo(0, 0);
}
function zeichne() {
  tabs.hidden = false;
  tabs.replaceChildren(...[['block', 'Block'], ['tome', 'Ausbreitung'], ['lage', 'Lagerung'], ...(block.bilder?.length ? [['bilder', 'Bilder']] : [])].map(([k, t]) =>
    h('button', { type: 'button', 'aria-selected': String(tab === k), on: () => { tab = k; zeichne(); scrollTo(0, 0); } }, t)));
  app.replaceChildren(...{ block: vBlock, tome: vTome, lage: vLage, bilder: vBilder }[tab]());
  if (tab === 'block') markiere();
}
const seg = (titel, i, fn) => h('div', { class: 'seg' }, titel.map((t, n) =>
  h('button', { type: 'button', 'aria-pressed': String(n === i), on: () => fn(n) }, t)));

function lupe(pic, ar) {
  const oeffnen = () => {
    const f = h('div', { id: 'full' }), c = pic.cloneNode(true);
    f.append(c, h('button', { type: 'button', 'aria-label': 'Schließen', on: () => f.remove() }, '×'));
    c.addEventListener('click', tippe); document.body.append(f);
  };
  pic.style.setProperty('--ar', ar);
  // Bilder ohne antippbare Strukturen öffnen beim Tippen auf das ganze Bild, der Knopfklick läuft mit hoch
  const ganz = !pic.querySelector('[data-s]');
  if (ganz) pic.addEventListener('click', oeffnen);
  pic.append(h('button', { class: 'zoom', type: 'button', 'aria-label': 'Vergrößern', on: ganz ? () => {} : oeffnen }, h('i', {}, '⤢')));
  return pic;
}
function foto(src, alt, klasse = '') {
  const img = h('img', { src: bild(src), alt }), pic = lupe(h('div', { class: 'pic ' + klasse }, img), 1);
  const ar = () => pic.style.setProperty('--ar', img.naturalWidth / img.naturalHeight);
  if (img.complete && img.naturalWidth) ar(); else img.addEventListener('load', ar);
  return pic;
}
function tippe(ev) {
  const t = ev.target.closest('[data-s]'); if (t) waehle(t.dataset.s);
}
function zeichnung(z) {
  const g = svg(z.svg), vb = g.getAttribute('viewBox').split(' ');
  return lupe(h('div', { class: 'pic' }, g), vb[2] / vb[3]);
}
function sonoBild(i) {
  const s = block.sonos[i], ov = document.createElementNS(NS, 'svg');
  ov.setAttribute('viewBox', `0 0 ${s.w} ${s.h}`); ov.setAttribute('class', 'ov');
  // große Flächen zuerst, damit kleine Strukturen darüber antippbar bleiben
  const teile = block.strukturen.flatMap(st => (st.sono[i] || []).map(f => ({ st, f })));
  const paths = teile.map(({ st, f }) => {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', f.d); p.dataset.s = st.id; p.style.setProperty('--c', st.farbe);
    if (f.u) p.classList.add('u'); if (f.line) p.classList.add('line'); return p;
  });
  ov.append(...paths);
  const pic = h('div', { class: 'pic' }, h('img', { src: bild(s.bild), alt: 'Sonobild ' + s.titel, width: s.w, height: s.h }), ov);
  pic.addEventListener('click', tippe);
  requestAnimationFrame(() => {
    const fl = p => { const b = p.getBBox(); return p.classList.contains('line') ? 0 : b.width * b.height; };
    ov.append(...paths.map(p => [fl(p), p]).sort((a, b) => b[0] - a[0]).map(x => x[1]));
  });
  return lupe(pic, s.w / s.h);
}
function vBlock() {
  const pics = h('div', { class: 'pics' },
    // Querschnitt passend zum gewählten Sonobild
    h('div', {}, seg(block.sonos.map(s => s.titel), sono, n => { sono = n; zeichne(); }), sonoBild(sono)),
    ...block.schemata.filter(s => s.sono == null || s.sono === sono).map(s => {
      const g = svg(s.svg), vb = (g.getAttribute('viewBox') || '0 0 4 3').split(' ');
      for (const e of g.querySelectorAll('[data-s]')) { const st = block.strukturen.find(x => x.id === e.dataset.s); if (st) e.style.setProperty('--c', st.farbe); }
      const pic = h('div', { class: 'pic sch' }, g); pic.addEventListener('click', tippe);
      return h('div', {}, h('div', { class: 'bt' }, s.titel), lupe(pic, vb[2] / vb[3]));
    }));
  const mit = (titel, bild_) => h('div', {}, h('div', { class: 'bt' }, titel), bild_);
  const zusatz = (block.zeichnungen || []).filter(z => z.sono == null || z.sono === sono).map(z => mit(z.titel, zeichnung(z)));
  const fotos = (block.fotos || []).map(f => mit(f.titel, foto(f.bild, f.titel)));
  const list = h('div', { class: 'list' }, h('button', { type: 'button', c: '#9db0b0', 'data-l': '*', on: () => waehle('*') }, 'Alle'),
    block.strukturen.map(s => h('button', { type: 'button', c: s.farbe, 'data-l': s.id, on: () => waehle(s.id) }, s.kurz)));
  const ziel = (id, titel) => h('h2', { id }, titel);
  const sprung = h('nav', { class: 'sprung kurz', 'aria-label': 'Abschnitte' }, [['vorgehen', 'Vorgehen'], ...(block.ablauf ? [['ablauf', 'Schritte']] : []), ['eckdaten', 'Eckdaten'], ['risiken', 'Risiken']]
    .map(([id, t]) => h('button', { type: 'button', on: () => document.getElementById(id).scrollIntoView() }, t)));
  return [sprung, h('div', { class: 'duo' }, pics, list),
    zusatz.length ? h('div', { class: 'two' }, zusatz) : null, fotos.length ? h('div', { class: 'fotos' }, fotos) : null,
    h('p', { class: 'mut' }, `${block.seite} Gestrichelt: Grenze nicht sicher oder Sollverlauf. Sono: ${block.sonos[sono].quelle}; Markierungen und Schemata selbst gezeichnet.`),
    notizFeld(),
    ziel('vorgehen', 'Vorgehen'), h('ol', { class: 'schritte' }, block.schritte.map(t => h('li', {}, h('span', {}, t)))),
    ...(block.ablauf ? [ziel('ablauf', 'Schritt für Schritt'), h('div', { class: 'two' }, block.ablauf.map(z => h('div', {}, zeichnung(z)))),
      h('p', { class: 'mut' }, block.ablauf[0].quelle)] : []),
    ziel('eckdaten', 'Eckdaten'), h('dl', { class: 'facts' }, block.fakten.flatMap(([a, b]) => [h('dt', {}, a), h('dd', {}, b)])),
    ziel('risiken', 'Risiken'), h('p', {}, block.risiken)].filter(Boolean);
}
function waehle(id) {
  wahl = wahl === id ? null : id;
  const st = block.strukturen.find(s => s.id === wahl);
  // Struktur nur in einem anderen Sonobild markiert: dorthin wechseln
  if (st && !(st.sono[sono] || []).length && !$('#full')) {
    const n = st.sono.findIndex(a => a.length); if (n >= 0) { sono = n; zeichne(); return; }
  }
  markiere();
}
function markiere() {
  for (const e of document.querySelectorAll('[data-s]')) e.classList.toggle('on', wahl === '*' ? !!e.closest('.ov') : e.dataset.s === wahl);
  for (const e of document.querySelectorAll('.sch')) e.classList.toggle('sel', !!wahl && wahl !== '*');
  for (const e of document.querySelectorAll('[data-l]')) e.setAttribute('aria-pressed', String(e.dataset.l === wahl));
  $('.info')?.remove();
  const st = block.strukturen.find(s => s.id === wahl); if (!st) return;
  const f = st.sono[sono] || [], fehlt = [];
  if (!f.length) fehlt.push('Im Sonobild nicht markiert.');
  else if (f.some(x => x.u === 2)) fehlt.push('Im Sono als Sollverlauf eingezeichnet.');
  else if (f.some(x => x.u)) fehlt.push('Grenze im Sono nicht sicher.');
  block.schemata.filter(s => s.sono == null || s.sono === sono).forEach(s => { if (!s.svg.includes(`data-s="${st.id}"`)) fehlt.push(`Im Schema „${s.titel}“ nicht sichtbar.`); });
  app.append(h('div', { class: 'info', c: st.farbe, role: 'status' }, h('b', {}, st.name), st.text, fehlt.length ? h('em', {}, fehlt.join(' ')) : null,
    h('button', { type: 'button', 'aria-label': 'Auswahl aufheben', on: () => waehle(st.id) }, '×')));
}
function vTome() {
  const a = block.ausbreitung;
  return [h('div', { class: 'tome-reihe' }, a.map(t => h('section', {}, h('h2', {}, t.titel),
      h('div', { class: t.breit ? 'tome breit' : 'tome' }, foto(t.bild, t.titel, 'hell'), liste('ul', t.text))))),
    a.length === 1 ? h('p', { class: 'mut' }, 'Für diesen Block ist nur diese Grafik aus dem Buch hinterlegt.') : null,
    h('p', { class: 'mut' }, (a[0].titel === 'Innervation' ? '' : 'Rot: erwartete Ausbreitung. ') + block.ausbreitungQuelle)].filter(Boolean);
}
function vLage() {
  const l = block.lagerung, fotos = block.fotos || [];
  const z = block.zeichnungen || [];
  const sonde = fotos.length || z.length ? [h('h2', {}, 'Schallkopf ansetzen'),
    ...z.map(x => h('figure', { class: 'galerie' }, zeichnung(x), h('figcaption', {}, x.titel), h('figcaption', { class: 'mut' }, x.quelle))),
    fotos.length ? h('div', { class: 'fotos' }, fotos.map(f =>
    h('figure', {}, foto(f.bild, f.titel), h('figcaption', { class: 'mut' }, f.titel)))) : null].filter(Boolean) : [];
  return [...sonde, h('h2', {}, 'Lagern'), h('div', { class: 'two' }, zeichnung(l),
    foto(l.bild, 'Lagerung')),
    liste('ul', l.punkte), h('p', { class: 'mut' }, `${l.svgHinweis} Foto: ${l.quelle}`)];
}

const KAT = { sono: 'Sono', lag: 'Lagerung', nadel: 'Kanüle & Technik', land: 'Landmarken', anat: 'Anatomie', vert: 'Ausbreitung', sonst: 'Sonstiges' };
// jedes Bild steht in genau einer Gruppe; Bilder ohne Kategorie werden über die Legende zugeordnet
function gruppe(b) {
  if (/^(Ideale |Richtige )?(Patienten)?[Ll]agerung/.test(b.text)) return 'lag';
  if (/^(Oberflächen)?[Ll]andmarken|^Palpation/.test(b.text)) return 'land';
  const k = ['nadel', 'sono', 'lag', 'vert', 'anat'].find(x => b.k.includes(x));
  if (k) return k;
  if (/^Material|Horner|Lokalanästhetik|Antwort|Reizantwort/.test(b.text)) return 'sonst';
  if (/Landmarke|Palpation|Manöver/i.test(b.text)) return 'land';
  if (/Aufbau|anatom|Lage|schnitt|region\b|Fas[cz]i|Anordnung|Endäste|Wurzeln/i.test(b.text)) return 'anat';
  return /block|Injektion|Zugang|Infiltration|Quaddel/i.test(b.text) ? 'nadel' : 'sonst';
}
function vBilder() {
  const gruppen = Object.keys(KAT).map(k => [k, block.bilder.filter(b => gruppe(b) === k)
    .sort((a, b) => a.q.localeCompare(b.q, 'de', { numeric: true }))]).filter(([, a]) => a.length);
  const abschnitte = gruppen.map(([k, a]) => h('section', { class: 'gruppe' }, h('h2', {}, `${KAT[k]} (${a.length})`), a.map(b => {
    const img = h('img', { src: bild(b.bild), alt: b.text, width: b.w, height: b.h, loading: 'lazy', decoding: 'async' });
    return h('figure', { class: 'galerie' }, lupe(h('div', { class: 'pic' }, img), b.w / b.h),
      h('figcaption', {}, b.text), h('figcaption', { class: 'mut' }, b.q));
  })));
  const sprung = h('nav', { class: 'sprung', 'aria-label': 'Kategorien' }, gruppen.map(([k], i) =>
    h('button', { type: 'button', on: () => {
      abschnitte[i].style.scrollMarginTop = sprung.offsetHeight + $('header').offsetHeight + 'px'; abschnitte[i].scrollIntoView();
    } }, KAT[k])));
  return [sprung, ...abschnitte];
}

/* ---------- Laden ---------- */
async function uebernimm(text) {
  $('.err')?.remove();
  try {
    text = text.replace(/^\uFEFF/, '').trim();
    if (!text) throw new Error('Das Textfeld ist leer.');
    const d = JSON.parse(text);
    if (d.format !== 'regio-inhalte' || !Array.isArray(d.bloecke) || !d.bloecke.length) throw new Error('Das ist kein Regio-Inhalt.');
    await kv('readwrite', s => s.put(d, 'daten')); daten = d;
    navigator.storage?.persist?.().catch(() => {});
    start(); scrollTo(0, 0);
  } catch (e) {
    app.prepend(h('p', { class: 'err', role: 'alert' }, 'Nicht geladen: ' + (e instanceof SyntaxError ? 'Der Inhalt ist beschädigt oder unvollständig. Bitte die ganze .txt nehmen.' : e.message)));
    scrollTo(0, 0);
  }
}
$('#file').addEventListener('change', async ev => {
  const f = ev.target.files[0]; ev.target.value = ''; if (f) uebernimm(await f.text());
});
$('#back').addEventListener('click', () => { $('#full')?.remove(); start(); });
$('#more').addEventListener('click', verwalten);
$('#fav').addEventListener('click', merke);
if ('serviceWorker' in navigator && location.protocol === 'https:' || location.hostname === 'localhost') navigator.serviceWorker.register('sw.js').catch(() => {});
Promise.all(['daten', 'notizen', 'favoriten'].map(k => kv('readonly', s => s.get(k)))).then(([d, n, f]) => {
  daten = d || null; notizen = n || {}; favoriten = f || [];
}).catch(() => {}).then(start);
