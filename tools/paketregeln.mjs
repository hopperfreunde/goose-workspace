// Regeln fuer ein verteilbares Update Paket: was gehoert hinein, was niemals, und wie wird es beschrieben.
// Reine Dateiarbeit ohne Netz und ohne Server, damit sich die Regeln einzeln pruefen lassen.
// Grundsatz: Ein Paket enthaelt nur Programmdateien. Chats, Datenbank, Schluessel, Protokolle und
// persoenliche Projektordner bleiben in der Installation und wandern nie in ein Paket.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

// Alles, was zur Installation gehoert und beim Einspielen ersetzt wird. Dieselbe Liste steht in
// tools/einspielen.mjs. Was hier fehlt, kommt beim Update nicht an; was hier zu viel steht, wird ueberschrieben.
export const PROGRAMM = [
  'server', 'web/src', 'web/dist', 'web/public', 'web/index.html', 'web/vite.config.ts',
  'tools', 'package.json', 'tsconfig.json',
  'start-app.mjs', 'start-app.bat', 'start.bat', 'stand.json'
];

// Pfade, die niemals in ein Paket gehoeren. Geprueft wird der relative Pfad mit Schraegstrichen.
const VERBOTEN = [
  /^data(\/|$)/i,
  /^plan(\/|$)/i,
  /^\.runtime(\/|$)/i,
  /^\.rueckfall(\/|$)/i,
  /^\.git(\/|$)/i,
  /^\.goose-agents(\/|$)/i,
  /^node_modules(\/|$)/i,
  /^\.env($|\.)/i,
  /(^|\/)\.env($|\.)/i,
  /(^|\/)\.DS_Store$/i,
  /(^|\/)Thumbs\.db$/i,
  /(^|\/)app\.db(-wal|-shm)?$/i,
  /(^|\/)sessions\.db$/i,
  /\.(db|sqlite|sqlite3|log|tmp|zip|pem|key|p12|pfx)$/i,
  /(^|\/)id_(rsa|dsa|ecdsa|ed25519)($|\.)/i,
  /(^|\/)(\.npmrc|\.netrc|credentials|credentials\.json)$/i
];

export function verboten(rel) {
  const p = String(rel || '').replace(/\\/g, '/').replace(/^\.\//, '');
  if (!p || p.startsWith('../') || path.isAbsolute(p)) return true;
  return VERBOTEN.some((r) => r.test(p));
}

function gehe(dir, rel = '', aus = [], filtern = true) {
  const voll = path.join(dir, rel);
  let eintraege;
  try { eintraege = fs.readdirSync(voll, { withFileTypes: true }); } catch { return aus; }
  for (const e of eintraege) {
    const r = rel ? rel + '/' + e.name : e.name;
    if (filtern && verboten(r)) continue;
    if (e.isDirectory()) gehe(dir, r, aus, filtern);
    else if (e.isFile()) aus.push(r);
  }
  return aus;
}

// Alle Dateien unter einem Ordner, ohne die verbotenen. Fuer die Pruefung des fertigen Baums.
export function dateien(dir) {
  return gehe(dir).sort();
}

// Alle Dateien ohne Filter. Nur zum Aufspueren von Verbotenem, nicht zum Packen.
function rohDateien(dir) { return gehe(dir, '', [], false).sort(); }

// Prueft einen Paketbaum: fehlende Pflichtteile, verbotene Dateien, Groesse.
export function pruefeBaum(dir) {
  const fehlt = [];
  const vorhanden = [];
  for (const e of PROGRAMM) {
    const p = path.join(dir, e);
    if (!fs.existsSync(p)) fehlt.push(e); else vorhanden.push(e);
  }
  const liste = dateien(dir);
  const schlecht = rohDateien(dir).filter((r) => verboten(r));
  let bytes = 0;
  for (const r of liste) { try { bytes += fs.statSync(path.join(dir, r)).size; } catch { /* Datei verschwand */ } }
  return { fehlt, vorhanden, verboten: schlecht, dateien: liste.length, bytes };
}

// Prueft die Namen in einer Zip Liste. Absolutpfade, .. und verbotene Namen werden abgewiesen.
export function pruefeZipListe(namen) {
  const schlecht = [];
  for (const roh of namen || []) {
    const n = String(roh || '').replace(/\\/g, '/').trim();
    if (!n) continue;
    if (n.startsWith('/') || n.includes('../') || /^[a-zA-Z]:\//.test(n)) { schlecht.push(n + ' (unsicherer Pfad)'); continue; }
    // Im Zip liegt ein Ordner oben (goose-webui-<tag>); fuer die Regel zaehlt der Pfad darunter.
    const teile = n.split('/').filter(Boolean);
    const rel = teile.length > 1 ? teile.slice(1).join('/') : '';
    if (rel && verboten(rel)) schlecht.push(n);
  }
  return schlecht;
}

// Beschreibung des Pakets: Anzahl, Groesse und eine Pruefsumme ueber alle Dateien (Pfad und Inhalt).
export function kennblatt(dir, extra = {}) {
  const liste = dateien(dir);
  const h = crypto.createHash('sha256');
  let bytes = 0;
  const gross = [];
  for (const r of liste) {
    const p = path.join(dir, r);
    let buf;
    try { buf = fs.readFileSync(p); } catch { continue; }
    bytes += buf.length;
    h.update(r.replace(/\\/g, '/')); h.update('\0'); h.update(buf); h.update('\0');
    gross.push({ pfad: r, bytes: buf.length });
  }
  return { ...extra, erstellt: new Date().toISOString(), dateien: liste.length, bytes, sha256: h.digest('hex'), liste: gross };
}
