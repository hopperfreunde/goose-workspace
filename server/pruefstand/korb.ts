// Der Aufgabenkorb: die Leiter wächst auf zwei Wegen, ohne dass die Messlatte weich wird.
// 1. Echte Fehlschläge. Scheitert ein Vorhaben in echter Arbeit an einer Eskalation, landet der Fall als Vorschlag in
//    data/pruefstand/vorschlaege.jsonl. Aus einem Vorschlag lässt sich mit einem Befehl ein Entwurf einer Aufgabe
//    anlegen (JSON im Ordner data/pruefstand/aufgaben). Ein Entwurf wird noch nicht gespielt; erst wenn ein Mensch
//    Aufgabe und Prüfdatei geschrieben und «entwurf» entfernt hat, tritt die Aufgabe mit an. So kommt Alltag auf die
//    Leiter, ohne dass ein unfertiger Entwurf die ganze Messung verdirbt.
// 2. Aufgaben als Daten. Was als JSON im Ordner liegt, gilt ohne Codeänderung – dieselben Bedingungen wie für die
//    eingebauten Stufen: eine Herkunft aus echter Arbeit, eine unveränderliche Prüfdatei, ein Name.
// Reine Dateiarbeit; ein kaputter Eintrag fällt weg und hält nie einen Lauf an.
import fs from 'node:fs';
import path from 'node:path';
import { daten } from './pfade.ts';
import type { Aufgabe } from './aufgabe.ts';

const ORDNER = () => path.join(daten(), 'aufgaben');
const VORSCHLAEGE = () => path.join(daten(), 'vorschlaege.jsonl');

export type Vorschlag = { at: string; projekt?: string; paket?: string; kategorie?: string; begruendung?: string; vorschlagstext?: string; klasse?: string };
export type Entwurf = { slug: string; name: string; herkunft: string; grund?: string; datei: string };
export type Korb = { aufgaben: Aufgabe[]; entwuerfe: Entwurf[]; abgelehnt: { datei: string; grund: string }[] };

const sauberSlug = (s: string) => /^[a-z0-9][a-z0-9_-]{0,40}$/.test(s);
const lies = (f: string): string | null => { try { return fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''); } catch { return null; } };

function text(v: unknown, min = 1, max = 20000): string {
  const t = String(v ?? '').replace(/\r\n/g, '\n').trim();
  return t.length >= min && t.length <= max ? t : '';
}

// Eine Aufgabe aus JSON. Geprüft wird, was für eine faire Messung nötig ist: ein stabiler Name, eine Herkunft aus
// echter Arbeit, Hüllen, eine Prüfdatei, die ein Ergebnis meldet. Was fehlt, wird abgelehnt und genannt.
function ausJson(roh: any): { aufgabe?: Aufgabe; entwurf?: Omit<Entwurf, 'datei'>; grund?: string } {
  if (!roh || typeof roh !== 'object') return { grund: 'kein Objekt' };
  const id = String(roh.id || roh.slug || '').trim();
  if (!sauberSlug(id)) return { grund: 'ungültige Kennung' };
  const name = text(roh.name, 3, 120); if (!name) return { grund: 'Name fehlt' };
  const kurz = text(roh.kurz, 3, 200); if (!kurz) return { grund: 'Kurzbeschreibung fehlt' };
  const herkunft = text(roh.herkunft, 40); if (!herkunft) return { grund: 'Herkunft fehlt oder ist zu knapp (mindestens 40 Zeichen)' };
  if (roh.entwurf === true) return { entwurf: { slug: id, name, herkunft, grund: text(roh.grund, 1, 300) || undefined } };
  const aufgabentext = text(roh.text, 60); if (!aufgabentext) return { grund: 'Aufgabentext fehlt' };
  const dateien: Record<string, string> = {};
  for (const [k, v] of Object.entries(roh.dateien || {})) {
    const rel = String(k);
    if (!rel || rel.startsWith('/') || rel.includes('..') || rel.includes('\\') || !/^[A-Za-z0-9_.\-\/]+$/.test(rel)) return { grund: 'unzulässiger Dateipfad: ' + rel };
    dateien[rel] = String(v ?? '');
  }
  if (!Object.keys(dateien).length) return { grund: 'keine Hüllen' };
  const pruefdateien: Record<string, string> = {};
  for (const [k, v] of Object.entries(roh.pruefdateien || {})) pruefdateien[String(k)] = String(v ?? '');
  const pruefen = text(roh.pruefen);
  if (!pruefen || !/PRUEFUNG BESTANDEN/.test(pruefen)) return { grund: 'die Prüfdatei meldet kein Ergebnis' };
  return { aufgabe: { id, name, kurz, herkunft, text: aufgabentext, dateien, ...(Object.keys(pruefdateien).length ? { pruefdateien } : {}), pruefen } };
}

// Alle Aufgaben aus dem Ordner. Entwürfe werden getrennt geführt: sie sind noch nicht Teil der Leiter.
export function laden(): Korb {
  const aufgaben: Aufgabe[] = []; const entwuerfe: Entwurf[] = []; const abgelehnt: { datei: string; grund: string }[] = [];
  let namen: string[] = [];
  try { namen = fs.readdirSync(ORDNER()).filter((n) => /\.json$/i.test(n)).sort(); } catch { return { aufgaben, entwuerfe, abgelehnt }; }
  for (const n of namen) {
    const datei = path.join(ORDNER(), n);
    const roh = lies(datei);
    if (roh == null) { abgelehnt.push({ datei: n, grund: 'nicht lesbar' }); continue; }
    let j: any = null; try { j = JSON.parse(roh); } catch { abgelehnt.push({ datei: n, grund: 'kein gültiges JSON' }); continue; }
    const r = ausJson(j);
    if (r.grund) { abgelehnt.push({ datei: n, grund: r.grund }); continue; }
    if (r.entwurf) { entwuerfe.push({ ...r.entwurf, datei }); continue; }
    if (r.aufgabe) aufgaben.push(r.aufgabe);
  }
  return { aufgaben, entwuerfe, abgelehnt };
}

export function pfad(): string { return ORDNER(); }

// ---------- Vorschlagskorb: echte Fehlschläge ----------
export function vorschlagMerken(v: Omit<Vorschlag, 'at'> & { at?: string }): void {
  try {
    fs.mkdirSync(path.dirname(VORSCHLAEGE()), { recursive: true });
    const eintrag: Vorschlag = {
      at: v.at || new Date().toISOString(), projekt: text(v.projekt, 1, 120) || undefined, paket: text(v.paket, 1, 60) || undefined,
      kategorie: text(v.kategorie, 1, 80) || undefined, begruendung: text(v.begruendung, 1, 800) || undefined,
      vorschlagstext: text(v.vorschlagstext, 1, 800) || undefined, klasse: text(v.klasse, 1, 60) || undefined,
    };
    fs.appendFileSync(VORSCHLAEGE(), JSON.stringify(eintrag) + '\n', 'utf8');
  } catch { /* der Vorschlag ist Beiwerk, der Lauf geht weiter */ }
}

export function vorschlaege(hoechstens = 20): Vorschlag[] {
  let roh = ''; try { roh = fs.readFileSync(VORSCHLAEGE(), 'utf8'); } catch { return []; }
  return roh.split(/\r?\n/).filter(Boolean).slice(-hoechstens).reverse()
    .map((l) => { try { const v = JSON.parse(l); return v && typeof v === 'object' && v.at ? v as Vorschlag : null; } catch { return null; } })
    .filter(Boolean) as Vorschlag[];
}

// Aus einem Vorschlag einen Aufgabenenwurf anlegen. Der Entwurf ist absichtlich unfertig: Aufgabe, Hüllen und Prüfdatei
// schreibt ein Mensch (oder ein Agent in einem eigenen Vorhaben), danach fällt «entwurf» weg und die Stufe tritt an.
export function entwurfAnlegen(slug: string, v: Vorschlag): { ok: boolean; text: string; datei?: string } {
  const id = String(slug || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  if (!sauberSlug(id)) return { ok: false, text: 'Ungültiger Name (nur Kleinbuchstaben, Ziffern, - und _)' };
  const datei = path.join(ORDNER(), id + '.json');
  if (fs.existsSync(datei)) return { ok: false, text: 'Dort liegt schon ein Entwurf: ' + datei };
  const herkunft = ('Echter Fehlschlag' + (v.projekt ? ' im Projekt ' + v.projekt : '') + (v.paket ? ', Paket ' + v.paket : '')
    + (v.kategorie ? ' (' + v.kategorie + ')' : '') + (v.begruendung ? ': ' + v.begruendung : ': ' + (v.vorschlagstext || 'ohne Beschreibung'))
    + ' — daraus wird eine feste Aufgabe, damit dieselbe Fehlerklasse messbar wird.').slice(0, 1200);
  const entwurf = {
    id, entwurf: true, name: 'Entwurf: ' + id, kurz: 'Noch zu beschreiben',
    herkunft,
    grund: 'Aus dem Vorschlagskorb vom ' + String(v.at || '').slice(0, 10),
    text: '# Aufgabe: ' + id + '\n\nNoch zu beschreiben. Der Auftrag muss so genau sein, dass zwei Rezeptfassungen unter gleichen Bedingungen antreten können.\n',
    dateien: { ['src/' + id + '.mjs']: '// Hülle: noch zu füllen\nexport function beispiel() {\n  throw new Error(\'noch nicht umgesetzt\');\n}\n' },
    pruefen: "console.log('PRUEFUNG FEHLGESCHLAGEN: der Entwurf hat noch keine Prüfung');\nprocess.exit(1);\n",
  };
  try {
    fs.mkdirSync(ORDNER(), { recursive: true });
    fs.writeFileSync(datei, JSON.stringify(entwurf, null, 2) + '\n', 'utf8');
  } catch (e: any) { return { ok: false, text: String(e?.message || e) }; }
  return { ok: true, datei, text: 'Entwurf angelegt: ' + datei + ' – Aufgabe und Prüfdatei ausfüllen, dann «entwurf» entfernen.' };
}

export function entwurfEntfernen(slug: string): { ok: boolean; text: string } {
  if (!sauberSlug(slug)) return { ok: false, text: 'Ungültiger Name' };
  try { fs.rmSync(path.join(ORDNER(), slug + '.json'), { force: true }); return { ok: true, text: 'Entwurf «' + slug + '» entfernt' }; }
  catch (e: any) { return { ok: false, text: String(e?.message || e) }; }
}
