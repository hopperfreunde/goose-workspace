// Zugriff auf die laufende Goose-We boberfläche: Token, Anfragen, Projekt finden.
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

export const APP = 'http://127.0.0.1:4777';
export const DB = '<App-Ordner>\\app\\data\\app.db';

// Das Token steht als Einstellung appToken in der Datenbank der App.
export function tokenAusDb(dbPfad = DB) {
  if (!fs.existsSync(dbPfad)) return '';
  try {
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(dbPfad, { readOnly: true });
    const r = db.prepare("select value from settings where key = 'appToken'").get();
    db.close();
    return r ? String(r.value) : '';
  } catch {
    return '';
  }
}

export async function hole(basis, tk, pfad, zeit = 30000) {
  const a = await fetch(basis + pfad, { headers: { 'x-token': tk } });
  const text = await a.text();
  let daten = null;
  try { daten = text ? JSON.parse(text) : null; } catch { daten = text; }
  if (!a.ok) throw new Error(pfad + ' -> ' + a.status + ' ' + String(text).slice(0, 200));
  return daten;
}

export async function sende(basis, tk, pfad, koerper, zeit = 60000) {
  const a = await fetch(basis + pfad, {
    method: 'POST',
    headers: { 'x-token': tk, 'content-type': 'application/json' },
    body: JSON.stringify(koerper || {}),
    signal: AbortSignal.timeout(zeit),
  });
  const text = await a.text();
  let daten = null;
  try { daten = text ? JSON.parse(text) : null; } catch { daten = text; }
  if (!a.ok) throw new Error(pfad + ' -> ' + a.status + ' ' + String(text).slice(0, 200));
  return daten;
}

// Projekt über Kennung, Name oder Ordner auflösen.
export async function projektFinden(basis, tk, suche) {
  const st = await hole(basis, tk, '/api/state');
  const liste = st.projects || [];
  const s = String(suche || '').toLowerCase().trim();
  const treffer =
    liste.find((p) => p.id === suche) ||
    liste.find((p) => String(p.folder || '').toLowerCase().replace(/[\\/]+$/, '') === s.replace(/[\\/]+$/, '')) ||
    liste.find((p) => String(p.name || '').toLowerCase() === s) ||
    liste.find((p) => String(p.name || '').toLowerCase().includes(s));
  if (!treffer) throw new Error('Projekt nicht gefunden: ' + suche + ' (vorhanden: ' + liste.map((p) => p.name).join(', ') + ')');
  return treffer;
}
