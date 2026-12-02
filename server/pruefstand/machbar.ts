// Die Gegenprobe für eine Aufgabe. Eine neue Stufe auf der Leiter darf nicht nach Textplausibilität eingetragen
// werden («die Prüfdatei sieht vernünftig aus»), sondern muss maschinell beweisen, dass sie etwas misst:
//   1. Auf den Hüllen allein scheitert die Prüfdatei. Sonst gäbe es Punkte fürs Nichtstun.
//   2. Mit einer mitgelieferten Lösung besteht sie. Sonst wäre die Stufe eine Wand, an der jedes Rezept scheitert und
//      die Messung nichts mehr unterscheidet.
//   3. Beides geschieht zweimal gleich. Sonst misst die Stufe den Zufall.
// Die Lösung liegt nur in der Aufgabendatei und dient allein diesem Beweis; in den Sandkasten kommt sie nie.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { daten } from './pfade.ts';
import { exec } from '../ablauf.ts';

export type Beweis = { ok: boolean; grund?: string; hull?: string; loesung?: string };

const GRENZE_MS = 30000;

// Dateipfade einer Aufgabe: relativ, ohne Ausbruch, ohne Backslash. Dieselbe Regel wie im Korb, hier noch einmal,
// weil auch die Lösung durch diese Prüfung muss.
function pfadOk(rel: string): boolean {
  return !!rel && !rel.startsWith('/') && !rel.includes('\\') && !rel.split('/').includes('..')
    && /^[A-Za-z0-9_.\-\/]+$/.test(rel);
}

// Ein Name für den Beweislauf: kein Zeitanteil nötig, aber eindeutig genug, damit zwei Beweise sich nicht stören.
const stempelName = () => 'beweis-' + process.pid + '-' + Date.now().toString(36) + '-' + crypto.randomBytes(3).toString('hex');

function lege(ziel: string, a: { dateien: Record<string, string>; pruefdateien?: Record<string, string>; pruefen: string }, loesung?: Record<string, string>) {
  fs.mkdirSync(ziel, { recursive: true });
  for (const [rel, text] of Object.entries({ ...a.dateien, ...(a.pruefdateien || {}) })) {
    const datei = path.join(ziel, rel);
    fs.mkdirSync(path.dirname(datei), { recursive: true });
    fs.writeFileSync(datei, text, 'utf8');
  }
  // Die Lösung überschreibt die Hüllen: sie ist der Beweis, dass die Aufgabe in einem Stück Arbeit lösbar ist.
  for (const [rel, text] of Object.entries(loesung || {})) {
    const datei = path.join(ziel, rel);
    fs.mkdirSync(path.dirname(datei), { recursive: true });
    fs.writeFileSync(datei, text, 'utf8');
  }
  fs.writeFileSync(path.join(ziel, 'pruefen.mjs'), a.pruefen, 'utf8');
  fs.writeFileSync(path.join(ziel, '.gitignore'), 'node_modules/\n', 'utf8');
}

// Ein einzelner Prüflauf im Beweisordner. bestanden heißt: Rückgabewert 0 und die Meldung der Prüfdatei.
async function lauf(ordner: string): Promise<{ bestanden: boolean; text: string; hart: boolean }> {
  const r = await exec('node', ['pruefen.mjs'], ordner, GRENZE_MS, { HOME: ordner, TMPDIR: ordner, NO_NETWORK: '1' });
  const text = ((r.out || '') + (r.err || '')).slice(-1200);
  const bestanden = r.code === 0 && /PRUEFUNG BESTANDEN/.test(text);
  return { bestanden, text, hart: !!(r.timedOut || r.stalled) };
}

const letzte = (t: string) => t.split(/\r?\n/).map((z) => z.trim()).filter(Boolean).slice(-1)[0] || 'ohne Ausgabe';

// Der Beweis. Prüft erst die Hüllen (müssen zweimal scheitern), dann Hüllen plus Lösung (müssen zweimal bestehen).
export async function pruefe(a: { dateien: Record<string, string>; pruefdateien?: Record<string, string>; pruefen: string; loesung?: Record<string, string> }): Promise<Beweis> {
  const loesung = a.loesung || {};
  if (!Object.keys(loesung).length) return { ok: false, grund: 'keine Lösung mitgeliefert – ohne sie ist nicht bewiesen, dass die Aufgabe lösbar ist' };
  for (const rel of Object.keys(loesung)) if (!pfadOk(rel)) return { ok: false, grund: 'unzulässiger Pfad in der Lösung: ' + rel };
  if (!/PRUEFUNG BESTANDEN/.test(a.pruefen)) return { ok: false, grund: 'die Prüfdatei meldet kein Ergebnis' };
  const basis = path.join(daten(), 'beweise', stempelName());
  const huelle = path.join(basis, 'huelle');
  const gelöst = path.join(basis, 'loesung');
  try {
    lege(huelle, a);
    const h1 = await lauf(huelle);
    if (h1.hart) return { ok: false, grund: 'die Prüfdatei läuft auf den Hüllen in die Zeitgrenze' };
    // Die Hüllen müssen scheitern. Bestehen sie, gibt die Aufgabe Punkte fürs Nichtstun, und jede Fassung bekommt
    // einen Treffer geschenkt – genau die Verzerrung, die die Trefferquote unbrauchbar macht.
    if (h1.bestanden) return { ok: false, grund: 'die Prüfdatei besteht schon auf den unveränderten Hüllen', hull: letzte(h1.text) };
    const h2 = await lauf(huelle);
    if (h2.bestanden) return { ok: false, grund: 'die Prüfdatei urteilt unbeständig (zweiter Lauf auf den Hüllen besteht)', hull: letzte(h2.text) };

    // Die Lösung wird auf einer Kopie der Hüllen angewandt.
    fs.cpSync(huelle, gelöst, { recursive: true });
    lege(gelöst, a, loesung);
    const l1 = await lauf(gelöst);
    if (l1.hart) return { ok: false, grund: 'die Prüfdatei läuft mit der Lösung in die Zeitgrenze', loesung: letzte(l1.text) };
    if (!l1.bestanden) return { ok: false, grund: 'die mitgelieferte Lösung besteht die Prüfung nicht', loesung: letzte(l1.text) };
    const l2 = await lauf(gelöst);
    if (!l2.bestanden) return { ok: false, grund: 'die Prüfdatei urteilt unbeständig (zweiter Lauf mit der Lösung scheitert)', loesung: letzte(l2.text) };
    return { ok: true, hull: letzte(h1.text), loesung: letzte(l2.text) };
  } catch (e: any) {
    return { ok: false, grund: 'Beweis nicht ausführbar: ' + String(e?.message || e).slice(0, 200) };
  } finally {
    try { fs.rmSync(basis, { recursive: true, force: true }); } catch { /* Reste schaden nicht */ }
  }
}
