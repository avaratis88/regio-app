'use strict';
const $ = s => document.querySelector(s);
const app = $('#app'), tabs = $('#tabs');
let daten = null, block = null, tab = 'block', wahl = null, sono = 0;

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

/* ---------- DOM-Helfer ---------- */
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'on') e.addEventListener('click', v); else if (k === 'c') e.style.setProperty('--c', v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter(x => x != null)); return e;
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
  block = null; tabs.hidden = true; $('#back').hidden = true; $('#title').textContent = 'Regio'; $('#more').hidden = !daten;
  if (!daten) {
    app.replaceChildren(h('h2', {}, 'Inhalt laden'),
      h('p', {}, 'Diese App ist leer. Lade einmal deine Inhaltsdatei (.txt) oder füge ihren Text ein. Er bleibt nur auf diesem Gerät, danach geht alles offline.'),
      ladeFeld('Inhaltsdatei laden'), anleitung(true));
    return;
  }
  const farben = ['#ffd84a', '#4fe0d0', '#ff9a6b', '#c9a0ff', '#7fb6ff', '#b8f2a0'];
  const teile = [...new Set(daten.bloecke.map(b => b.region))].map((r, i) => {
    const liste_ = daten.bloecke.filter(b => b.region === r);
    return [r, farben[i % farben.length], h('section', { class: 'region', c: farben[i % farben.length] },
      h('h2', {}, r, h('span', {}, String(liste_.length))),
      h('div', { class: 'kacheln' }, liste_.map(b => h('button', { class: 'kachel', type: 'button', on: () => oeffne(b) },
        b.sonos?.[0] ? h('img', { src: bild(b.sonos[0].bild), alt: '', loading: 'lazy', decoding: 'async' }) : null,
        h('span', {}, b.name)))))];
  });
  const sprung = h('nav', { class: 'sprung', 'aria-label': 'Regionen' }, teile.map(([r, f, e]) =>
    h('button', { type: 'button', c: f, on: () => {
      e.style.scrollMarginTop = sprung.offsetHeight + $('header').offsetHeight + 'px'; e.scrollIntoView();
    } }, r)));
  app.replaceChildren(sprung, ...teile.map(t => t[2]));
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
    teil('Benutzen', ['Eintrag in der Liste rechts oder Struktur im Bild antippen: Sie wird in allen Bildern markiert. Nochmal tippen hebt die Auswahl auf.', '„Alle“ zeigt sämtliche Markierungen im Sonobild.', 'Der Pfeil unten rechts vergrößert ein Bild.', 'Gestrichelt heißt: Grenze nicht sicher oder Sollverlauf.', 'Unten wechselst du zwischen Block, Ausbreitung, Lagerung und Bilder. Bei den Bildern springst du oben zur Kategorie.']),
    teil('Inhalt aktualisieren', ['Auf der Startseite oben rechts „Inhalt“ antippen.', 'Neue Datei laden oder neuen Text einfügen. Der alte Inhalt wird ersetzt.']));
}
function verwalten() {
  block = null; tabs.hidden = true; $('#back').hidden = false; $('#more').hidden = true; $('#title').textContent = 'Inhalt';
  let sicher = false;
  const weg = h('button', { class: 'btn sec', type: 'button', on: async () => {
    if (!sicher) { sicher = true; weg.textContent = 'Wirklich löschen? Nochmal tippen'; return; }
    await kv('readwrite', s => s.delete('daten')); daten = null; start();
  } }, 'Inhalt von diesem Gerät löschen');
  app.replaceChildren(h('p', {}, `${daten.bloecke.length} ${daten.bloecke.length === 1 ? 'Block' : 'Blöcke'}, Stand ${daten.stand}.`),
    ladeFeld('Neue Inhaltsdatei laden'), anleitung(false), weg);
}
function oeffne(b) {
  block = b; tab = 'block'; wahl = null; sono = 0;
  $('#back').hidden = false; $('#more').hidden = true; $('#title').textContent = b.name; zeichne(); scrollTo(0, 0);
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
  pic.style.setProperty('--ar', ar);
  pic.append(h('button', { class: 'zoom', type: 'button', 'aria-label': 'Vergrößern', on: () => {
    const f = h('div', { id: 'full' }), c = pic.cloneNode(true);
    f.append(c, h('button', { type: 'button', 'aria-label': 'Schließen', on: () => f.remove() }, '×'));
    c.addEventListener('click', tippe); document.body.append(f);
  } }, h('i', {}, '⤢')));
  return pic;
}
function tippe(ev) {
  const t = ev.target.closest('[data-s]'); if (t) waehle(t.dataset.s);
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
      return h('div', {}, h('div', { class: 'seg' }, h('button', { type: 'button', disabled: true }, s.titel)), lupe(pic, vb[2] / vb[3]));
    }),
    ...(block.fotos || []).map(f => h('div', {}, h('div', { class: 'seg' }, h('button', { type: 'button', disabled: true }, f.titel)),
      h('div', { class: 'pic foto' }, h('img', { src: bild(f.bild), alt: f.titel })))));
  const list = h('div', { class: 'list' }, h('button', { type: 'button', c: '#e9efee', 'data-l': '*', on: () => waehle('*') }, 'Alle'),
    block.strukturen.map(s => h('button', { type: 'button', c: s.farbe, 'data-l': s.id, on: () => waehle(s.id) }, s.kurz)));
  return [h('div', { class: 'duo' }, pics, list),
    h('p', { class: 'mut' }, `${block.seite} Gestrichelt: Grenze nicht sicher oder Sollverlauf. Sono: ${block.sonos[sono].quelle}; Markierungen und Schemata selbst gezeichnet.`),
    h('h2', {}, 'Vorgehen'), liste('ol', block.schritte),
    h('h2', {}, 'Eckdaten'), h('dl', { class: 'facts' }, block.fakten.flatMap(([a, b]) => [h('dt', {}, a), h('dd', {}, b)])),
    h('h2', {}, 'Risiken'), h('p', {}, block.risiken)];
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
  return [...a.flatMap(t => [h('h2', {}, t.titel),
      h('div', { class: t.breit ? 'tome breit' : 'tome' }, h('img', { src: bild(t.bild), alt: t.titel }), liste('ul', t.text))]),
    a.length === 1 ? h('p', { class: 'mut' }, 'Für diesen Block ist nur diese Grafik aus dem Buch hinterlegt.') : null,
    h('p', { class: 'mut' }, (a[0].titel === 'Innervation' ? '' : 'Rot: erwartete Ausbreitung. ') + block.ausbreitungQuelle)].filter(Boolean);
}
function vLage() {
  const l = block.lagerung, fotos = block.fotos || [];
  const sonde = fotos.length ? [h('h2', {}, 'Schallkopf ansetzen'), h('div', { class: 'two' }, fotos.map(f =>
    h('figure', {}, h('div', { class: 'pic foto' }, h('img', { src: bild(f.bild), alt: f.titel })), h('figcaption', { class: 'mut' }, f.titel))))] : [];
  return [...sonde, h('h2', {}, 'Lagern'), h('div', { class: 'two' }, h('div', { class: 'pic' }, svg(l.svg)),
    h('div', { class: 'pic' }, h('img', { src: bild(l.bild), alt: 'Lagerung' }))),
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
if ('serviceWorker' in navigator && location.protocol === 'https:' || location.hostname === 'localhost') navigator.serviceWorker.register('sw.js').catch(() => {});
kv('readonly', s => s.get('daten')).then(d => { daten = d || null; }).catch(() => {}).then(start);
