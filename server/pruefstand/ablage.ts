// Ablage für Prüfstandsvarianten: ganze Rezeptsätze als Ordner, die gegen den Werkstattstand antreten.
// Der Prüfstand konnte bisher nur den Anweisungsblock einer Datei vergleichen. Hier liegt daneben, was ein Mensch
// oder eine andere Quelle gebaut hat: ein vollständiger Rezeptsatz oder nur die abweichenden Dateien. Beim Lauf
// wird der Werkstattstand in den Sandkasten kopiert und die Ablage darübergelegt; alles andere bleibt gleich.
// Reine Dateiarbeit: eine kaputte Variante fällt still weg, sie hält nie einen Lauf an.
import fs from 'node:fs';
import path from 'node:path';
import { daten } from './pfade.ts';

// Die Ablage gilt für alle Projekte: ein Rezeptsatz, eine Sammlung von Varianten.
export const ordner = () => path.join(daten(), 'varianten');
const metaDatei = (d: string) => path.join(d, 'variant.json');

export type Eintrag = { slug: string; name: string; beschreibung?: string; dateien: string[]; angelegt?: string; fehler?: string };
export type Inhalt = { slug: string; name: string; dateien: Record<string, string>; fehler: string[] };

// Wandernde Pfade und fremde Dateitypen haben im Sandkasten nichts zu suchen. Rezepte sind YAML; Werkzeug und
// Erläuterungen dürfen mitreisen, damit ein ganzer Satz antreten kann.
const sauberSlug = (s: string) => /^[a-z0-9][a-z0-9_-]{0,40}$/.test(s);
const erlaubt = (rel: string) => /\.(ya?ml|md|py|json|txt)$/i.test(rel)
  && !rel.startsWith('/') && !rel.includes('..') && !rel.includes('\\') && /^[A-Za-z0-9_.\-\/]+$/.test(rel);
const ueberspringen = (name: string) => /^(node_modules|\.git|__pycache__|variant\.json)$/.test(name) || name.startsWith('.');

function lies(f: string): string | null { try { return fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''); } catch { return null; } }
function liesJson(f: string): any { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; } }

// Alle Dateien einer Variante, relativ zum Rezeptsatz. Tiefe und Anzahl sind gedeckelt: eine Ablage ist ein
// Vergleichsangebot, kein zweites Programm.
function sammle(wurzel: string): { dateien: string[]; abgelehnt: string[] } {
  const dateien: string[] = []; const abgelehnt: string[] = [];
  const walk = (rel: string, tiefe: number) => {
    if (tiefe > 6 || dateien.length >= 80) return;
    let ents: fs.Dirent[] = [];
    try { ents = fs.readdirSync(path.join(wurzel, rel), { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (ueberspringen(e.name)) continue;
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) { walk(r, tiefe + 1); continue; }
      if (!erlaubt(r)) { abgelehnt.push(r); continue; }
      dateien.push(r);
    }
  };
  walk('', 0);
  return { dateien: dateien.sort(), abgelehnt };
}

export function pfad(): string { return ordner(); }

export function liste(): Eintrag[] {
  let namen: string[] = [];
  try { namen = fs.readdirSync(ordner()); } catch { return []; }
  const out: Eintrag[] = [];
  for (const n of namen) {
    if (!sauberSlug(n)) continue;
    const d = path.join(ordner(), n);
    try { if (!fs.statSync(d).isDirectory()) continue; } catch { continue; }
    const m = liesJson(metaDatei(d)) || {};
    const s = sammle(d);
    out.push({
      slug: n, name: String(m.name || n).slice(0, 80), beschreibung: m.beschreibung ? String(m.beschreibung).slice(0, 300) : undefined,
      dateien: s.dateien, angelegt: m.angelegt ? String(m.angelegt) : undefined,
      fehler: (s.abgelehnt.length ? s.abgelehnt : (Array.isArray(m.uebergangen) ? m.uebergangen : [])).slice(0, 5).join(', ') + (s.abgelehnt.length || (m.uebergangen || []).length ? ' übergangen' : '') || undefined,
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

// Eine Variante vollständig lesen. Was nicht sauber ist, kommt nicht in den Sandkasten, sondern in die Fehlerliste.
export function lesen(slug: string): Inhalt | null {
  if (!sauberSlug(slug)) return null;
  const d = path.join(ordner(), slug);
  try { if (!fs.statSync(d).isDirectory()) return null; } catch { return null; }
  const m = liesJson(metaDatei(d)) || {};
  const s = sammle(d);
  const dateien: Record<string, string> = {};
  for (const rel of s.dateien) { const t = lies(path.join(d, rel)); if (t != null) dateien[rel] = t; }
  const alt = Array.isArray(m.uebergangen) ? m.uebergangen.map(String) : [];
  return { slug, name: String(m.name || slug).slice(0, 80), dateien, fehler: [...s.abgelehnt, ...alt.filter((x: string) => !s.abgelehnt.includes(x))] };
}

// Einen vorhandenen Rezeptsatz als Variante ablegen. Das ist der Weg, auf dem ein Mensch eine andere Fassung
// baut: ablegen, im Ordner ändern, beim nächsten Lauf tritt sie mit an.
export function ablegen(slug: string, name: string, quelle: string): { ok: boolean; grund?: string; dateien?: string[]; uebergangen?: string[] } {
  if (!sauberSlug(slug)) return { ok: false, grund: 'Ungültiger Name (nur Kleinbuchstaben, Ziffern, - und _)' };
  let ist = false; try { ist = fs.statSync(quelle).isDirectory(); } catch { /* fehlt */ }
  if (!ist) return { ok: false, grund: 'Der Quellordner fehlt: ' + quelle };
  const s = sammle(quelle);
  if (!s.dateien.length) return { ok: false, grund: 'Im Quellordner liegen keine Rezeptdateien' };
  const d = path.join(ordner(), slug);
  try { fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); } catch (e: any) { return { ok: false, grund: String(e?.message || e) }; }
  for (const rel of s.dateien) {
    const t = lies(path.join(quelle, rel)); if (t == null) continue;
    try { fs.mkdirSync(path.dirname(path.join(d, rel)), { recursive: true }); fs.writeFileSync(path.join(d, rel), t, 'utf8'); } catch { /* einzelne Datei verloren */ }
  }
  try {
    fs.writeFileSync(metaDatei(d), JSON.stringify({
      name: String(name || slug).slice(0, 80), angelegt: new Date().toISOString(), quelle: String(quelle),
      uebergangen: s.abgelehnt.slice(0, 20),
    }, null, 2) + '\n', 'utf8');
  } catch { /* */ }
  return { ok: true, dateien: s.dateien, uebergangen: s.abgelehnt };
}

export function entfernen(slug: string): { ok: boolean; grund?: string } {
  if (!sauberSlug(slug)) return { ok: false, grund: 'Ungültiger Name' };
  try { fs.rmSync(path.join(ordner(), slug), { recursive: true, force: true }); return { ok: true }; }
  catch (e: any) { return { ok: false, grund: String(e?.message || e) }; }
}
