// Prueft die Bereinigung fuer das Vorlesen (web/src/ttsText.ts) ohne Browser:
// ein kleiner Testbaum steht fuer den geklonten DOM-Ausschnitt einer Nachricht.
// Import der .ts-Datei direkt ueber Node-Typstripping (node >= 23.6, siehe package.json engines).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanSpeechText, extractReadableText } from '../web/src/ttsText.ts';

let fails = 0; const t = (n, f) => { try { f(); console.log('ok   ', n); } catch (e) { fails++; console.log('FAIL ', n, '\n     ', e.message); } };

// --- winziger DOM-Ersatz: Elemente mit Attributen, Textknoten, Fragment; cloneNode, remove, querySelectorAll ---
// textContent haengt die Kinder wie im Browser ohne Trennzeichen aneinander; Abstaende stehen im echten Markup in den Textknoten.
class El {
  constructor(tag, attrs = {}, kinder = []) { this.tag = tag; this.attrs = attrs; this.childNodes = kinder; kinder.forEach((k) => { k.parent = this; }); }
  get textContent() { return this.childNodes.map((k) => k.textContent).join(''); }
  cloneNode(tief) { return new El(this.tag, { ...this.attrs }, tief ? this.childNodes.map((k) => k.cloneNode(true)) : []); }
  remove() { const p = this.parent; if (p) p.childNodes = p.childNodes.filter((k) => k !== this); }
  querySelectorAll(sel) { return suche(this, sel.split(',').map((s) => s.trim())); }
}
class Tx { constructor(text) { this.text = text; } get textContent() { return this.text; } cloneNode() { return new Tx(this.text); } }
class Fr { constructor(kinder) { this.childNodes = kinder; kinder.forEach((k) => { k.parent = this; }); } get textContent() { return this.childNodes.map((k) => k.textContent).join(''); } cloneNode() { return new Fr(this.childNodes.map((k) => k.cloneNode(true))); } querySelectorAll(sel) { return suche(this, sel.split(',').map((s) => s.trim())); } }
// Nur die Schreibweisen, die ttsText.ts benutzt: Tag-Name oder [attribut]
function passt(k, s) { if (!(k instanceof El)) return false; const m = /^\[([^\]]+)\]$/.exec(s); return m ? Object.prototype.hasOwnProperty.call(k.attrs, m[1]) : k.tag === s; }
function suche(wurzel, teile) { const raus = []; const lauf = (k) => { for (const c of k.childNodes || []) { if (teile.some((s) => passt(c, s))) raus.push(c); lauf(c); } }; lauf(wurzel); return raus; }
const el = (tag, attrs, ...kinder) => new El(tag, attrs || {}, kinder);
const txt = (s) => new Tx(s);

// --- reiner Text bleibt unveraendert ---
t('Weissraum wird vereinheitlicht, Text bleibt sonst gleich', () => {
  assert.equal(cleanSpeechText('  Hallo   Welt \n\n zweite Zeile  '), 'Hallo Welt zweite Zeile');
  assert.equal(cleanSpeechText('Ein Satz mit Umlauten: äöüß.'), 'Ein Satz mit Umlauten: äöüß.');
  assert.equal(cleanSpeechText(null), ''); assert.equal(cleanSpeechText(undefined), '');
});

t('Nachricht ohne spezielle Bloecke wird vollstaendig vorgelesen', () => {
  const msg = el('div', { class: 'msg' }, el('p', {}, txt('Erster Absatz.')), el('p', {}, txt('Zweiter Absatz.')), el('ul', {}, el('li', {}, txt('Punkt eins')), el('li', {}, txt('Punkt zwei'))));
  assert.equal(extractReadableText(msg), 'Erster Absatz.Zweiter Absatz.Punkt einsPunkt zwei');
});

// --- Gedankenblock: Inhalt wird nicht gesprochen ---
t('Gedankenblock (data-tts-think) wird entfernt, Fliesstext bleibt', () => {
  const msg = el('div', { class: 'msg' },
    el('p', {}, txt('Die Antwort steht hier.')),
    el('details', { 'data-tts-think': '' }, el('summary', {}, txt('Denkprozess · 4 s')), el('div', {}, txt('Ich ueberlege, ob der Test greift.'))),
    el('div', { 'data-tts-think': '' }, el('div', {}, txt('Zwischenmeldung: Datei gelesen.'))),
    el('p', {}, txt('Und der Schluss.')));
  assert.equal(extractReadableText(msg), 'Die Antwort steht hier.Und der Schluss.');
});

// --- Metadaten: Token-Anzeige, Stimmen-Info, Zeitstempel, Dauer ---
t('Metadaten (data-tts-meta) werden nicht vorgelesen', () => {
  const msg = el('div', { class: 'msg' },
    el('p', {}, txt('Fertige Antwort.')),
    el('div', { 'data-tts-meta': '' },
      el('span', { title: 'Vom Anbieter gemeldete Tokens' }, txt('1.234 Tokens')),
      el('button', {}, txt('Antwort kopieren')),
      el('span', {}, txt('Stimme: Deutsch')),
      el('span', {}, txt('20:54:00 · 12 s'))));
  assert.equal(extractReadableText(msg), 'Fertige Antwort.');
});

t('Codebloecke, Knoepfe, Skripte und Stile bleiben stumm', () => {
  const msg = el('div', { class: 'msg' },
    el('p', {}, txt('Vor dem Code.')),
    el('pre', {}, el('code', {}, txt('const x = 1;'))),
    el('button', {}, txt('Wiederholen')),
    el('svg', {}, el('path', {}, txt(''))),
    el('script', {}, txt('alert(1)')),
    el('style', {}, txt('body{}')),
    el('p', {}, txt('Nach dem Code.')));
  assert.equal(extractReadableText(msg), 'Vor dem Code.Nach dem Code.');
});

// --- geklonter Testbaum: das Original bleibt unberuehrt ---
t('Bereinigung arbeitet auf dem Klon, der Testbaum bleibt vollstaendig', () => {
  const msg = el('div', { class: 'msg' }, el('p', {}, txt('Text.')), el('div', { 'data-tts-think': '' }, txt('Gedanke.')));
  assert.equal(extractReadableText(msg), 'Text.');
  assert.equal(msg.childNodes.length, 2);
  assert.equal(msg.textContent, 'Text.Gedanke.');
});

// --- Ausschnitt ab der Markierung ("Ab hier vorlesen") ---
t('Ausschnitt ab Markierung liest nur den Rest ohne Metadaten', () => {
  const msg = el('div', { class: 'msg' }, el('p', {}, txt('Schon gelesen. ')), el('p', {}, txt('Ab hier weiter.')), el('div', { 'data-tts-meta': '' }, txt('1.234 Tokens')));
  const rest = new Fr(msg.childNodes.slice(1).map((k) => k.cloneNode(true)));
  assert.equal(extractReadableText(rest), 'Ab hier weiter.');
});

t('Textknoten und leere Eingaben liefern reinen Text', () => {
  assert.equal(extractReadableText(txt('  Nur ein Textknoten  ')), 'Nur ein Textknoten');
  assert.equal(extractReadableText(null), ''); assert.equal(extractReadableText(undefined), '');
  assert.equal(extractReadableText(el('div', {}, el('div', { 'data-tts-think': '' }, txt('nur Gedanken')))), '');
});

// --- Speed-Synchronisation: Popover und Rechtsklick-Menue nutzen dieselbe Quelle (TEMPI, tts.setRate, localStorage) ---
const quelle = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const vorlesen = quelle('../web/src/Vorlesen.tsx');
const design = quelle('../web/src/Design.tsx');
const zaehle = (text, muster) => (text.match(new RegExp(muster.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length;

t('TEMPI ist die einzige Tempoliste und enthaelt die vier Stufen des Vorhabens', () => {
  const defs = vorlesen.match(/TEMPI\s*=\s*\[[^\]]*\]/g) || [];
  assert.equal(defs.length, 1, 'genau eine TEMPI-Liste');
  const werte = defs[0].slice(defs[0].indexOf('[') + 1, -1).split(',').map((s) => Number(s.trim()));
  for (const r of [1, 1.25, 1.5, 2]) assert.ok(werte.includes(r), 'Stufe ' + r + ' fehlt');
  assert.deepEqual(werte, [...werte].sort((a, b) => a - b), 'Stufen aufsteigend');
});

t('setRate merkt das Tempo in localStorage und liest es beim Start wieder', () => {
  const i = vorlesen.indexOf('setRate(r: number)');
  assert.ok(i > 0, 'setRate vorhanden');
  const block = vorlesen.slice(i, i + 400);
  assert.match(block, /state\.rate = r/);
  assert.match(block, /localStorage\.setItem\('vorlesenTempo'/);
  assert.match(vorlesen, /localStorage\.getItem\('vorlesenTempo'\)/);
});

t('Popover und Rechtsklick-Menue zeigen und setzen dasselbe Tempo', () => {
  assert.ok(zaehle(vorlesen, 'TEMPI.map(') >= 2, 'beide Menues lesen TEMPI');
  assert.ok(zaehle(vorlesen, 'tts.setRate(') >= 2, 'beide Menues schreiben ueber tts.setRate');
  assert.ok(zaehle(vorlesen, 'aria-checked={s.rate === r}') >= 2, 'beide markieren die aktive Stufe');
});

t('Rundes Symbol haengt nur am Zustand, nicht am Startweg, und sitzt oben rechts', () => {
  const i = vorlesen.indexOf('export function VorleseSymbol');
  const j = vorlesen.indexOf('export function VorlesenKnopf');
  assert.ok(i > 0 && j > i, 'VorleseSymbol vorhanden');
  const body = vorlesen.slice(i, j);
  assert.match(body, /s\.status === 'idle'\) return null/);
  assert.ok(!/s\.id ===/.test(body), 'kein Bezug auf eine bestimmte Nachricht');
  assert.match(body, /position:absolute;right:18px;top:8px/);
  assert.match(body, /y: r\.bottom \+ 8/, 'Popover oeffnet unter dem Symbol');
  assert.match(design, /<VorleseSymbol \/>/);
  const menue = vorlesen.slice(vorlesen.indexOf('function SteuerMenue'), i);
  assert.match(menue, /tts\.pause\(\)/); assert.match(menue, /tts\.resume\(\)/); assert.match(menue, /tts\.stop\(\)/);
  assert.match(menue, /TEMPI\.map/);
});

console.log(fails ? fails + ' Fehler' : 'alle Tests bestanden');
process.exit(fails ? 1 : 0);
