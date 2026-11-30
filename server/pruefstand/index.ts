// Prüfstand: derselbe Auftrag, mehrere Rezeptfassungen, ein Vergleich. Der Hüter arbeitet bisher mit den echten
// Vorhaben; die sind selten, verschieden und nie ganz vergleichbar. Hier läuft deshalb im Leerlauf immer wieder
// dieselbe kleine Aufgabe durch die ganze Architektur, einmal mit dem jetzigen Rezept und einmal mit Vorschlägen des
// Hüters. Wer die Aufgabe besteht, hat unter gleichen Bedingungen gewonnen; erst dann wird aus einem Vorschlag eine
// Fassung. Damit ist eine Änderung nicht mehr Geschmack, sondern ein gemessenes Ergebnis.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as werkstatt from '../werkstatt.ts';
import * as hueter from '../hueter.ts';
import * as leiter from '../leiter.ts';
import * as aufgabe from './aufgabe.ts';
import { spiele, type Ergebnis, type Variante } from './lauf.ts';
import { runs } from '../laeufer/zustand.ts';
import type { Haupt } from '../main.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DATEN = path.join(ROOT, 'data', 'pruefstand');
const ordner = (pid: string) => path.join(DATEN, pid);
const standDatei = (pid: string) => path.join(ordner(pid), 'stand.json');
const laeufeDatei = (pid: string) => path.join(ordner(pid), 'laeufe.jsonl');
const belegeDatei = (pid: string) => path.join(ordner(pid), 'belege.jsonl');

export type Beleg = { at: string; variante: string; ok: boolean; beleg?: string; fehler?: string };
export type Stand = { an: boolean; laeuft: boolean; seit?: string; schritt?: string; letzterLauf?: string; key?: string; ergebnisse: Ergebnis[]; gewaehlt?: string; hinweis?: string; belege: Beleg[] };
const leer = (): Stand => ({ an: true, laeuft: false, ergebnisse: [], belege: [] });
const laeuftJetzt = new Map<string, boolean>();

function lies(f: string): any { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; } }
function schreib(f: string, o: any) { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(o, null, 2) + '\n', 'utf8'); } catch { /* Einstellung bleibt */ } }
function anhaengen(f: string, z: any) { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.appendFileSync(f, JSON.stringify(z) + '\n', 'utf8'); } catch { /* Protokoll verloren */ } }

export function stand(pid: string): Stand {
  const j = lies(standDatei(pid)); const s: Stand = { ...leer(), ...(j && typeof j === 'object' ? j : {}) };
  s.ergebnisse = Array.isArray(j?.ergebnisse) ? j.ergebnisse : [];
  s.laeuft = !!laeuftJetzt.get(pid);
  const b = j?.belege; s.belege = Array.isArray(b) ? b.slice(-12) : [];
  s.an = j?.an !== false;
  return s;
}

// Die jüngsten Belege, neueste zuerst: der konkrete Fehler, an dem sich eine Änderung begründen muss.
export function belege(pid: string, hoechstens = 12): Beleg[] {
  let roh = ''; try { roh = fs.readFileSync(belegeDatei(pid), 'utf8'); } catch { return []; }
  return roh.split(/\r?\n/).filter(Boolean).slice(-hoechstens).reverse()
    .map((l) => { try { return JSON.parse(l) as Beleg; } catch { return null; } }).filter(Boolean) as Beleg[];
}

export function setAn(pid: string, an: boolean) {
  const s = stand(pid); schreib(standDatei(pid), { ...s, an: !!an });
}

// Welche Rezeptdatei antritt: die der schwächsten Rolle im echten Betrieb, sonst der Umsetzer. Der Umsetzer ist die
// Rolle mit den meisten Versuchen und damit der beste Ort für eine messbare Verbesserung.
export function zielRezept(pid: string, p: { folder: string }): string {
  try {
    const keys = werkstatt.dateien(pid).map((d) => d.key);
    const rollen = leiter.summe(leiter.lies(p.folder)).zeilen.filter((z) => z.versuche >= 2);
    const schlecht = [...rollen].sort((a, b) => a.quote - b.quote)[0];
    if (schlecht) {
      const passend = keys.find((k) => {
        const t = werkstatt.lies(pid, k) || '';
        const m = (/^\s*goose_model:\s*["']?([\w.\-\/]+)/m.exec(t) || [])[1] || '';
        return m.replace(/^rolle-/, '') === schlecht.rolle && !!werkstatt.anweisung(t);
      });
      if (passend) return passend;
    }
    return keys.find((k) => /umsetzer/.test(k)) || keys.find((k) => /standard|quick_fix/.test(k)) || keys[0] || 'subrecipes/umsetzer';
  } catch { return 'subrecipes/umsetzer'; }
}

// Der Hüter denkt sich Kandidaten aus: höchstens zwei Fassungen der Anweisungen, jede mit einer Ursache aus einem
// konkreten Beleg. Alles, was die Werkstattprüfung nicht durchlässt, fällt still weg; ein Rezept ohne Ausgangsstand
// wird nicht angefasst.
async function kandidaten(h: Haupt, pid: string, key: string, text: string, bisher: Beleg[]): Promise<{ name: string; anweisung: string; neu: string }[]> {
  const alt = werkstatt.anweisung(text); if (!alt || alt.length < 160) return [];
  const cx = await h.plannerContext();
  const rollen = cx.roles.map((r) => r.name);
  const rolle = ['rolle-hueter', 'rolle-pruefer', 'rolle-planer'].find((n) => rollen.includes(n)) || rollen[0];
  if (!rolle) return [];
  const system = 'Du bist der Hüter einer Agentenarchitektur (Planer, Umsetzer, Prüfer) und schreibst für einen Prüfstand '
    + 'Verbesserungen von Rezeptanweisungen. Du bekommst die jetzige Anweisung, die konkreten Fehlschläge der letzten '
    + 'Prüfläufe und die Aufgabe, an der gemessen wird. Aufgabe: schlage höchstens zwei Fassungen der Anweisung vor, die '
    + 'genau diese Fehlschläge verhindern. Ändere nur, was mit den Belegen zu tun hat; keine neuen Werkzeuge, keine '
    + 'Aufweichung der Regeln, keine längeren Texte als nötig. Der Satz zu Commit und Push muss stehen bleiben, wenn er '
    + 'im Ausgangstext steht. Antworte ausschließlich mit JSON: {"varianten":[{"name":"kurz","anweisung":"vollständiger Text"}]}. '
    + 'Ohne überzeugende Ursache antworte mit {"varianten":[]}.';
  const user = 'Aufgabe des Prüfstands:\n' + aufgabe.AUFGABE.slice(0, 1200)
    + '\n\nSo läuft der Lauf: Der Planer zerlegt die Aufgabe, der Umsetzer setzt Pakete um, der Prüfer urteilt, danach wird zusammengeführt. '
    + 'Geprüft wird am Ende mit node pruefen.mjs; nur dieses Ergebnis zählt.\n\n'
    + 'Fehlschläge der letzten Läufe:\n' + (bisher.length ? bisher.map((b) => '- [' + b.variante + '] ' + (b.beleg || b.fehler || 'ohne Angabe')).join('\n') : 'noch keine')
    + '\n\nJetzige Anweisung von ' + key + ':\n---\n' + alt.slice(0, 6000) + '\n---';
  let roh = '';
  try { roh = await h.plannerChat(cx.key, rolle, [{ role: 'system', content: system }, { role: 'user', content: user }]); } catch { return []; }
  const j = (() => { const t = String(roh || '').replace(/```(?:json)?/gi, ''); const a = t.indexOf('{'); const b = t.lastIndexOf('}'); if (a < 0 || b <= a) return null; try { return JSON.parse(t.slice(a, b + 1)); } catch { return null; } })();
  const liste = Array.isArray(j?.varianten) ? j.varianten : [];
  const out: { name: string; anweisung: string; neu: string }[] = [];
  for (const v of liste.slice(0, 2)) {
    const anweisung = String(v?.anweisung || '').replace(/\r\n/g, '\n').trim();
    if (anweisung.length < 120 || anweisung.length > 8000 || anweisung === alt || anweisung.length > alt.length * 1.6) continue;
    const neu = werkstatt.setzeAnweisung(text, anweisung);
    const p = werkstatt.pruefenText(text, neu); if (!p.ok) continue;
    if (!out.some((x) => x.neu === neu)) out.push({ name: String(v?.name || 'Vorschlag ' + (out.length + 1)).slice(0, 60), anweisung, neu });
  }
  return out;
}

// Ein Durchlauf: jetzige Fassung gegen die Kandidaten, nacheinander und unter gleichen Bedingungen.
async function durchlauf(h: Haupt, pid: string, key: string, automatisch: boolean) {
  const p = h.db.project(pid); if (!p) return;
  const s0 = stand(pid);
  const setze = (x: Partial<Stand>) => { const s = { ...stand(pid), ...x }; schreib(standDatei(pid), s); };
  laeuftJetzt.set(pid, true);
  try {
    const meta = werkstatt.oeffnen(pid, p.folder, h.templatePath());
    const text = werkstatt.lies(pid, key);
    if (text == null) { setze({ laeuft: false, letzterLauf: new Date().toISOString(), hinweis: 'Die Rezeptdatei ' + key + ' gibt es nicht' }); return; }
    const quelle = path.join(werkstatt.DATEN, pid, 'rezepte');
    const bisher = belege(pid, 8);
    setze({ laeuft: true, seit: new Date().toISOString(), schritt: 'Der Hüter überlegt Varianten', key, hinweis: '' });
    const kand = automatisch || s0.an ? await kandidaten(h, pid, key, text, bisher) : [];
    const varianten: Variante[] = [{ slug: 'ist', name: 'Jetzige Fassung', key, text }]
      .concat(kand.map((k, i) => ({ slug: 'v' + (i + 1), name: k.name, key, text: k.neu })));
    const laufId = new Date().toISOString().replace(/[:.]/g, '-');
    const ergebnisse: Ergebnis[] = [];
    for (const v of varianten) {
      setze({ schritt: 'Spielt «' + v.name + '» durch die Architektur' });
      // Der Lauf ist Gast: sobald wieder ein Vorhaben oder Chat arbeitet, macht er beim nächsten Schritt Platz.
      const r = await spiele(h, v, path.join(ordner(pid), 'laeufe', laufId, v.slug), quelle, () => ruhe(h, pid));
      if (r.abgebrochen) {
        const s = { ...stand(pid), laeuft: false, schritt: '', ergebnisse, gewaehlt: 'Abgebrochen, weil wieder Arbeit da ist', key, hinweis: 'Der Prüfstand hat Platz gemacht und misst beim nächsten Leerlauf weiter.' };
        schreib(standDatei(pid), s);
        anhaengen(laeufeDatei(pid), { at: new Date().toISOString(), key, quelle: meta.basis, automatisch, abgebrochen: true, ergebnisse });
        return;
      }
      ergebnisse.push(r);
      anhaengen(belegeDatei(pid), { at: new Date().toISOString(), variante: v.name, ok: r.ok, beleg: r.beleg, fehler: r.fehler });
    }
    // Auswahl: bestanden schlägt nicht bestanden, sonst entscheidet der Vorsprung. Ein Gleichstand lässt alles, wie es ist.
    const ist = ergebnisse.find((r) => r.slug === 'ist');
    const beste = ergebnisse.filter((r) => r.slug !== 'ist').sort((a, b) => b.punkte - a.punkte)[0];
    let gewaehlt = 'Jetzige Fassung bleibt';
    if (beste && beste.ok && (!ist?.ok || beste.punkte >= ist.punkte + 6)) {
      const v = varianten.find((x) => x.slug === beste.slug)!;
      const w = werkstatt.schreiben(pid, key, v.text, { grund: 'Prüfstand: «' + v.name + '» besteht die feste Aufgabe' + (ist?.ok ? ' mit ' + (beste.punkte - ist!.punkte) + ' Punkten Vorsprung' : ', die jetzige Fassung nicht'), art: 'pruefstand' });
      if (w.ok && w.von != null && w.nach != null) {
        hueter.merkeRezept(p.folder, { key, von: w.von, nach: w.nach, rolle: key.split('/').pop() || key, grund: 'Prüfstand: «' + v.name + '» gewinnt' });
        gewaehlt = 'Fassung ' + w.nach + ' aus «' + v.name + '» übernommen';
      } else gewaehlt = 'Vorschlag verworfen: ' + (w.grund || 'nicht übernehmbar');
    }
    const s = { ...stand(pid), laeuft: false, schritt: '', letzterLauf: new Date().toISOString(), ergebnisse, gewaehlt, key, belege: belege(pid, 12) };
    schreib(standDatei(pid), s);
    anhaengen(laeufeDatei(pid), { at: new Date().toISOString(), key, quelle: meta.basis, automatisch, ergebnisse, gewaehlt });
  } catch (e: any) {
    // Auch ein Fehlschlag zählt als Lauf, sonst versucht es der Takt alle zwei Minuten wieder.
    setze({ laeuft: false, schritt: '', letzterLauf: new Date().toISOString(), hinweis: String(e?.message || e).slice(0, 300) });
  } finally { laeuftJetzt.set(pid, false); }
}

export function starten(h: Haupt, pid: string, o?: { key?: string; automatisch?: boolean }): { ok: boolean; text: string } {
  if (laeuftJetzt.get(pid)) return { ok: false, text: 'Der Prüfstand läuft für dieses Projekt schon' };
  const p = h.db.project(pid); if (!p) return { ok: false, text: 'Projekt nicht gefunden' };
  const key = o?.key || zielRezept(pid, p);
  if (!werkstatt.lies(pid, key)) { try { werkstatt.oeffnen(pid, p.folder, h.templatePath()); } catch { /* */ } }
  if (!werkstatt.lies(pid, key)) return { ok: false, text: 'Diese Rezeptdatei gibt es im Prüfstand nicht: ' + key };
  laeuftJetzt.set(pid, true);
  setTimeout(() => { durchlauf(h, pid, key, !!o?.automatisch).catch(() => { laeuftJetzt.set(pid, false); }); }, 10);
  return { ok: true, text: 'Der Prüfstand spielt die feste Aufgabe mit ' + key + ' durch' };
}

// Ist gerade Ruhe? Kein Vorhaben, kein Chat, kein Prüfstand. Nur dann darf die Simulation laufen; sie soll niemandem
// das Modell oder die Zugänge wegnehmen.
function ruhe(h: Haupt, ausser?: string): boolean {
  if (h.goose.status !== 'ready') return false;
  for (const r of runs.values()) if (r.active || r.cur || r.starting) return false;
  for (const [, x] of (h.live as Map<string, any>)) if (x?.prompting || x?.runId) return false;
  for (const p of h.db.projects()) if (h.planerLaufOffen(p.id)) return false; // Einschätzer arbeitet gerade
  for (const [pid, v] of laeuftJetzt) if (v && pid !== ausser) return false;
  return true;
}

// Der Takt läuft wie ein Wächter im Hintergrund: alle zwei Minuten nachsehen, ob gerade wirklich niemand ein Modell
// beansprucht. Erst wenn es eine Zeitlang still ist, startet ein Prüflauf – so nimmt die Simulation niemandem den
// Platz weg und nutzt einfach die Pausen. Nach einem Lauf bleibt eine Pause, damit nicht ständig gerechnet wird.
const ABSTAND_MINUTEN = 45;
const STILLE_MINUTEN = 3;
let stillSeit = Date.now();

// Für die Anzeige: ist gerade Ruhe, und wie lange schon? So sieht man, warum der Prüfstand noch wartet.
export function leerlauf(h: Haupt): { ruhe: boolean; stilleSek: number } {
  try { return { ruhe: ruhe(h), stilleSek: Math.max(0, Math.round((Date.now() - stillSeit) / 1000)) }; }
  catch { return { ruhe: false, stilleSek: 0 }; }
}

export function takt(h: Haupt) {
  const pruefe = () => {
    try {
      if (!fs.existsSync(DATEN)) return;
      if (!ruhe(h)) { stillSeit = Date.now(); return; }
      if (Date.now() - stillSeit < STILLE_MINUTEN * 60000) return;
      for (const p of h.db.projects()) {
        const pid = p.id; const s = stand(pid);
        if (!s.an || laeuftJetzt.get(pid)) continue;
        const m = werkstatt.meta(pid); if (!m) continue;
        const letzter = s.letzterLauf ? Date.parse(s.letzterLauf) : 0;
        if (Date.now() - letzter < ABSTAND_MINUTEN * 60000) continue;
        const r = starten(h, pid, { automatisch: true });
        if (r.ok) { stillSeit = Date.now(); console.log('Prüfstand: ' + p.name + ' wird im Leerlauf gemessen (' + r.text + ')'); return; } // ein Lauf zur Zeit genügt
        // Ein verweigerter Start wird vermerkt, sonst versucht es der Takt alle zwei Minuten wieder.
        schreib(standDatei(pid), { ...stand(pid), letzterLauf: new Date().toISOString(), hinweis: r.text });
      }
    } catch { /* Prüfstand ist Beiwerk */ }
  };
  const t = setInterval(pruefe, 2 * 60 * 1000); (t as any).unref?.();
  setTimeout(pruefe, 3 * 60 * 1000).unref?.();
}
