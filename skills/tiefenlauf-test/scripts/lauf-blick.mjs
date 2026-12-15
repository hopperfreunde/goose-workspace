#!/usr/bin/env node
// Kurzer Blick auf einen laufenden Tiefenlauf. Liest nur plan/state.json und die
// letzten Zeilen von plan/lauf/<vorhaben>.log. Gibt hoechstens zehn Zeilen aus.
// Rueckgabe: 0 alles ruhig, 2 Stille oder Handlungsbedarf.
import fs from 'node:fs';
import path from 'node:path';

const a = process.argv.slice(2);
const opt = (n, d) => {
  const i = a.indexOf('--' + n);
  return i >= 0 && a[i + 1] ? a[i + 1] : d;
};

const projekt = path.resolve(opt('projekt', process.cwd()));
const idArg = String(opt('id', '')).trim();
const stilleMin = Number(opt('stille', 20)) || 20;

const lies = (f) => {
  try {
    return fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
  } catch {
    return null;
  }
};

const stateDatei = path.join(projekt, 'plan', 'state.json');
const roh = lies(stateDatei);
if (roh === null) {
  console.log('Kein Lauf: ' + stateDatei + ' fehlt.');
  console.log('Der Ablauf hat hier noch nicht begonnen, oder er arbeitet in einem anderen Ordner.');
  process.exit(2);
}

let st;
try {
  st = JSON.parse(roh);
} catch (e) {
  console.log('state.json ist nicht lesbar: ' + String(e.message).slice(0, 100));
  process.exit(2);
}

const auftrag = String(st.auftrag || 'ohne Auftrag');
const pakete = Array.isArray(st.pakete) ? st.pakete : [];
const zaehler = {};
for (const p of pakete) zaehler[p.status] = (zaehler[p.status] || 0) + 1;
const zahl = (n) => Object.entries(zaehler).map(([k, v]) => v + ' ' + k).join(', ') || 'noch kein Plan';

const logDatei = path.join(projekt, 'plan', 'lauf', auftrag + '.log');
let logStand = null;
let logAlter = null;
let letzteZeile = '';
let rezepte = [];
let ergebnisse = [];
try {
  const s = fs.statSync(logDatei);
  logStand = s.mtime;
  logAlter = Math.round((Date.now() - s.mtimeMs) / 60000);
  const zeilen = lies(logDatei).split(/\r?\n/);
  const letzte = [...zeilen].reverse().find((z) => z.trim().length > 0) || '';
  letzteZeile = letzte.replace(/^\[[^\]]*\]\s*/, '').slice(0, 110);
  for (const z of zeilen) {
    const m = z.match(/\] Rezept (\w+)/);
    if (m && rezepte[rezepte.length - 1] !== m[1]) rezepte.push(m[1]);
    if (/ERGEBNIS=(PASS|FAIL)|STATUS=ERLEDIGT|BLOCKIERT|ESKALIERT/.test(z)) {
      const t = z.match(/ERGEBNIS=\w+|STATUS=\w+|BLOCKIERT|ESKALIERT/);
      if (t) ergebnisse.push(t[0]);
    }
  }
} catch {
  logStand = null;
}

const offen = pakete.filter((p) => p.status !== 'ERLEDIGT');
const inArbeit = pakete.filter((p) => p.status === 'IN_ARBEIT');

console.log('Auftrag ' + auftrag + (idArg && idArg !== auftrag ? ' (angefragt ' + idArg + ')' : ''));
console.log('Pakete: ' + zahl() + ' | Revisionen: ' + (st.revisionen ?? 0) + ' | Umsetzerlaeufe: ' + (st.umsetzer_laeufe ?? 0) + ' | ohne Fortschritt: ' + (st.laeufe_seit_fortschritt ?? 0));
console.log('Zweig: ' + (st.integrations_branch || '?') + ' | Basis: ' + (st.basis_branch || '?') + ' | Basiscommit: ' + String(st.basis_commit || '?').slice(0, 8));

if (offen.length) {
  for (const p of offen.slice(0, 6)) {
    const fehler = p.letzter_fehler ? ' | Fehler: ' + String(p.letzter_fehler).replace(/\s+/g, ' ').slice(0, 90) : '';
    console.log('  ' + p.id + ' ' + p.status + ' Versuch ' + (p.versuche ?? 0) + (p.worktree ? ' | ' + p.worktree : '') + fehler);
  }
  if (offen.length > 6) console.log('  ... und ' + (offen.length - 6) + ' weitere offene Pakete');
} else if (pakete.length) {
  console.log('Alle Pakete erledigt.');
} else {
  console.log('Noch kein Plan importiert (der Planer arbeitet oder ist gescheitert).');
}

if (logStand) {
  console.log('Protokoll: vor ' + logAlter + ' Min zuletzt beschrieben | Rezepte: ' + (rezepte.slice(-4).join(' -> ') || 'keins') + ' | Ergebnisse: ' + (ergebnisse.slice(-3).join(', ') || 'keins'));
  if (letzteZeile) console.log('Zuletzt: ' + letzteZeile);
} else {
  console.log('Protokoll: plan/lauf/' + auftrag + '.log fehlt noch.');
}

const planDatei = path.join(projekt, 'plan', 'entwurf.json');
const entwurf = lies(planDatei);
if (entwurf !== null) {
  try {
    const e = JSON.parse(entwurf);
    console.log('Entwurf: ' + (Array.isArray(e.pakete) ? e.pakete.length + ' Pakete' : 'vorhanden, aber ohne Pakete'));
  } catch {
    console.log('Entwurf: vorhanden, aber nicht als JSON lesbar (BOM oder abgebrochen).');
  }
}

let hinweis = 0;
if (inArbeit.length && logAlter !== null && logAlter >= stilleMin) {
  console.log('STILLE: ' + inArbeit.map((p) => p.id).join(', ') + ' in Arbeit, aber seit ' + logAlter + ' Min keine Protokollzeile.');
  hinweis = 1;
}
if (zaehler.ESKALIERT || zaehler.ESKALIATION) {
  console.log('ESKALATION offen: der Treiber wartet auf eine Entscheidung.');
  hinweis = 1;
}
if ((st.laeufe_seit_fortschritt ?? 0) >= 3) {
  console.log('Warnung: ' + st.laeufe_seit_fortschritt + ' Umsetzerlaeufe ohne erledigtes Paket.');
  hinweis = 1;
}
if (!hinweis) console.log('Zustand ruhig.');

process.exit(hinweis ? 2 : 0);
