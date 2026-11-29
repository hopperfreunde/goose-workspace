// Selbstprüfung: Der Prüfer darf je Abnahmekriterium einen Befehl angeben, der im Arbeitsordner der Umsetzung
// wirklich ausgeführt wird. Damit prüft er das Ergebnis und nicht nur den Code: ein Sprachbefehl wird geschickt,
// ein Endpunkt aufgerufen, ein Programm gestartet. Was der Befehl nicht belegt, bleibt ungeprüft.
// Grenzen: höchstens sechs Befehle, je 90 Sekunden, zusammen 240 Sekunden. Die Ausgabe wird gekürzt und nur gelesen.
import { exec } from './ablauf.ts';

export type Auftrag = { k: string; befehl: string; erwartet?: string; nicht?: string };
export type Ergebnis = { k: string; befehl: string; ok: boolean; code: number; dauerMs: number; auszug: string; unbrauchbar?: boolean };

const MAX = 6; const EINZELN_MS = 90_000; const GESAMT_MS = 240_000;
const KENNUNG = /^K\d{1,3}$/;
// Was ein Prüfbefehl nicht anfassen darf: alles, was den Rechner oder den Arbeitsordner verlässt.
const GEFAEHRLICH = /(^|[;&|`]\s*)(sudo|su|mkfs|shutdown|reboot|halt|poweroff|dd\s+if=|rm\s+-rf?\s+\/(?!\S)|chmod\s+-R\s+777\s+\/)/;

const kurz = (t: unknown, n: number) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

// Befehle aus der Antwort des Prüfers lesen: nur bekannte Kennungen, je Kriterium der erste brauchbare Befehl.
// Was nicht passt, fällt still weg, damit eine schlechte Antwort den Lauf nicht kippt.
export function lesen(roh: unknown): Auftrag[] {
  const out: Auftrag[] = []; const gesehen = new Set<string>();
  for (const x of Array.isArray(roh) ? roh.slice(0, MAX) : []) {
    const o: any = x || {}; const k = String(o.id ?? o.k ?? '').toUpperCase().replace(/^K(\d+)$/, 'K$1');
    if (!KENNUNG.test(k) || gesehen.has(k)) continue;
    const befehl = String(o.befehl ?? '').trim().slice(0, 400);
    if (!befehl || GEFAEHRLICH.test(befehl)) continue;
    gesehen.add(k);
    out.push({ k, befehl, ...(kurz(o.erwartet, 200) ? { erwartet: kurz(o.erwartet, 200) } : {}), ...(kurz(o.nicht, 200) ? { nicht: kurz(o.nicht, 200) } : {}) });
  }
  return out;
}

const schale = (befehl: string): [string, string[]] => process.platform === 'win32' ? ['cmd.exe', ['/d', '/s', '/c', befehl]] : ['/bin/sh', ['-lc', befehl]];

// Ein Prüfbefehl, der selbst nicht laufen konnte, sagt nichts über das Kriterium aus: fehlt das Werkzeug oder das
// Modul, ist der Versuch kaputt, nicht die Umsetzung. Solche Fälle zählen als «nicht geprüft» und nicht als Fehlschlag,
// damit ein Tippfehler im Befehl kein Vorhaben fälschlich in die Nachbesserung schickt.
// Dasselbe gilt für Befehle, die der Prüfer aus dem Kopf geschrieben hat und die deshalb nicht laufen können:
// ein geratener Name («cannot import name»), ein Syntaxfehler im Einzeiler, oder ein Befehl, der bis zur Zeitgrenze
// hängt, weil er etwa einen Dienst startet. Gemessen war das die häufigste Ursache falscher Fehlschläge (Nr. 2 und
// Nr. 3 im Projekt Jarvis). Auch dann entscheidet wieder der Diff, statt dass ein kaputter Befehl das Vorhaben kippt.
const KAPUTT = /command not found|: not found|not recognized as an internal or external command|is not recognized as the name of a cmdlet|No module named|ModuleNotFoundError|ImportError: cannot import name|SyntaxError/i;
const unbrauchbar = (code: number, text: string, timedOut = false) => timedOut || code === 126 || code === 127 || KAPUTT.test(String(text || '').slice(0, 2000));

// Letzte Zeilen der Ausgabe als Beleg: die Stelle, an der man den Fehlschlag sieht, nicht der ganze Lärm.
const auszugAus = (t: string) => { const z = String(t || '').replace(/\r/g, '').split('\n').map((x) => x.trimEnd()).filter(Boolean); return z.slice(-6).join(' · ').slice(-400); };

// Alle Befehle nacheinander im Arbeitsordner ausführen. Reisst die Gesamtzeit, bleibt der Rest ungeprüft.
export async function laufen(wdir: string, auftraege: Auftrag[]): Promise<Ergebnis[]> {
  const out: Ergebnis[] = []; const t0 = Date.now();
  for (const a of auftraege) {
    const rest = GESAMT_MS - (Date.now() - t0);
    if (rest < 5000) { out.push({ k: a.k, befehl: a.befehl, ok: false, code: -1, dauerMs: 0, auszug: 'Zeitgrenze der Selbstprüfung erreicht' }); continue; }
    const t1 = Date.now(); const [cmd, args] = schale(a.befehl);
    let r: Awaited<ReturnType<typeof exec>>;
    try { r = await exec(cmd, args, wdir, Math.min(EINZELN_MS, rest)); } catch (e: any) { r = { code: -1, out: '', err: String(e?.message || e), timedOut: false } as any; }
    const text = (r.out || '') + '\n' + (r.err || '');
    const da = (s: string) => text.includes(s);
    const ok = !r.timedOut && r.code === 0 && (!a.erwartet || da(a.erwartet)) && (!a.nicht || !da(a.nicht));
    const warum = r.timedOut ? 'Zeitüberschreitung' : r.code !== 0 ? 'Ausgang ' + r.code : a.erwartet && !da(a.erwartet) ? 'Ausgabe enthält nicht «' + a.erwartet + '»' : a.nicht && da(a.nicht) ? 'Ausgabe enthält «' + a.nicht + '», das darf nicht sein' : '';
    out.push({ k: a.k, befehl: a.befehl, ok, code: r.code, dauerMs: Date.now() - t1, auszug: (warum ? warum + ' · ' : '') + auszugAus(text), ...(ok ? {} : { unbrauchbar: unbrauchbar(r.code, text, r.timedOut) || undefined }) });
  }
  return out;
}
