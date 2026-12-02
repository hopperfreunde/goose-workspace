// Die Leiter wächst aus echter Arbeit. Scheitert ein Vorhaben an einer Eskalation, liegt der Fall als Vorschlag im Korb
// (server/pruefstand/ausFall.ts). Bisher wurde daraus nur ein unfertiger Entwurf, den ein Mensch ausfüllen musste – in
// der Praxis wuchs die Leiter deshalb nie. Hier baut der Hüter aus einem echten Fehlschlag selbst eine fertige Stufe:
// Aufgabe, Hüllen, Prüfdatei und – als Beweis der Lösbarkeit – eine Musterlösung.
// Eingetragen wird sie erst, wenn die Gegenprobe aus machbar.ts sie bestätigt: die Hüllen scheitern, die Lösung besteht,
// beides zweimal gleich. Damit kommt Alltag auf die Leiter, ohne dass eine erfundene oder unlösbare Aufgabe die Messung
// verdirbt. Höchstens eine neue Stufe je Leerlauf, und je Fehlerklasse nur eine – sonst wächst die Leiter mit fünf
// Varianten desselben Fehlers und die Trefferquote verwässert.
import fs from 'node:fs';
import path from 'node:path';
import * as korb from './korb.ts';
import * as machbar from './machbar.ts';
import * as aufgabe from './aufgabe.ts';
import { daten } from './pfade.ts';
import type { Vorschlag } from './korb.ts';
import type { Haupt } from '../main.ts';

const VERSUCHE = () => path.join(daten(), 'bauversuche.jsonl');
const SPERRE_TAGE = 7;      // ein gescheiterter Bauversuch wird so lange nicht wiederholt
const HOECHSTENS = 9000;    // Zeichen je Prüfdatei: eine Stufe ist eine kleine Aufgabe, kein Projekt

export type Versuch = { at: string; klasse: string; id?: string; ok: boolean; grund?: string };
export type Offen = { klasse: string; anzahl: number; neuester: Vorschlag };

function lies(f: string): string | null { try { return fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''); } catch { return null; } }

export function versuche(hoechstens = 60): Versuch[] {
  const roh = lies(VERSUCHE()) || '';
  return roh.split(/\r?\n/).filter(Boolean).slice(-hoechstens)
    .map((l) => { try { const v = JSON.parse(l); return v && typeof v === 'object' && v.klasse ? v as Versuch : null; } catch { return null; } })
    .filter(Boolean) as Versuch[];
}

function merke(v: Omit<Versuch, 'at'> & { at?: string }) {
  try {
    fs.mkdirSync(path.dirname(VERSUCHE()), { recursive: true });
    fs.appendFileSync(VERSUCHE(), JSON.stringify({ at: v.at || new Date().toISOString(), klasse: v.klasse, id: v.id, ok: !!v.ok, grund: v.grund ? String(v.grund).slice(0, 400) : undefined }) + '\n', 'utf8');
  } catch { /* der Versuch ist Beiwerk */ }
}

// Welche Fehlerklassen die Leiter schon misst: eingebaute Stufen, gewachsene Aufgaben und Entwürfe.
function abgedeckt(): Set<string> {
  const out = new Set<string>();
  for (const a of aufgabe.aufgaben()) if (a.klasse) out.add(a.klasse);
  for (const e of korb.laden().entwuerfe) if (e.klasse) out.add(e.klasse);
  return out;
}

// Die Fehlschläge, für die es noch keine Stufe gibt – der Stoff, aus dem die Leiter wächst. Gezählt wird je Klasse,
// damit die häufigste Ursache zuerst eine Aufgabe bekommt und nicht der Zufall des letzten Fehlers.
export function offene(): Offen[] {
  const da = abgedeckt();
  const gesperrt = new Set<string>(); const grenze = Date.now() - SPERRE_TAGE * 86400000;
  for (const v of versuche(200)) {
    if (v.ok) { da.add(v.klasse); continue; } // ein Erfolg heißt: die Klasse ist jetzt auf der Leiter
    if (Date.parse(v.at) > grenze) gesperrt.add(v.klasse);
  }
  const nach = new Map<string, { anzahl: number; neuester: Vorschlag }>();
  for (const v of korb.vorschlaege(200)) {
    const k = String(v.klasse || '').trim();
    if (!k || da.has(k) || gesperrt.has(k)) continue;
    if (!String(v.begruendung || v.vorschlagstext || '').trim()) continue;
    const alt = nach.get(k);
    nach.set(k, { anzahl: (alt?.anzahl || 0) + 1, neuester: alt?.neuester || v });
  }
  return [...nach.entries()].map(([klasse, x]) => ({ klasse, ...x })).sort((a, b) => b.anzahl - a.anzahl);
}

const SYNTAX = `Antworte ausschließlich mit JSON in genau dieser Form:
{"id":"kleinbuchstaben-mit-bindestrichen","name":"kurzer Name","kurz":"was die Aufgabe misst, eine Zeile",
 "klasse":"<Fehlerklasse aus dem Vorschlag>","herkunft":"welcher reale Fehlschlag dahintersteht, zwei Sätze",
 "text":"# Aufgabe\\n\\n<Auftrag als Markdown, so bekommt ihn der Planer>",
 "dateien":{"src/datei.mjs":"<Hülle: vorhanden, aber unvollständig, wirft 'noch nicht umgesetzt'>"},
 "pruefen":"<vollständiges Node-Skript, das die Aufgabe prüft>",
 "loesung":{"src/datei.mjs":"<vollständiger Code, mit dem die Prüfung besteht>"}}`;

const REGELN = `Regeln für die Prüfdatei «pruefen»:
- Reines Node.js, nur eingebaute Module (node:fs, node:path, node:assert …). Keine Pakete, kein Netz, keine Uhrzeit,
  kein Zufall: zwei Läufe müssen dasselbe Ergebnis liefern.
- Am Ende bei Erfolg genau «PRUEFUNG BESTANDEN» ausgeben und mit 0 beenden; sonst eine Zeile «FEHLER …» nennen,
  die den konkreten Wert zeigt (erwartet vs. erhalten), und mit 1 beenden.
- Sie muss auf den Hüllen scheitern und mit der Lösung bestehen. Prüfe Verhalten, nicht Text: keine Suche nach
  bestimmten Wörtern im Code, kein Vergleich mit der Musterlösung.
- Höchstens ${HOECHSTENS} Zeichen. Drei bis acht Fälle genügen.
- Die Aufgabe muss in einem Zug lösbar sein: ein bis drei Dateien, kein Bauwerk, keine Abhängigkeiten.`;

function saeubere(j: any): any {
  const o = j && typeof j === 'object' ? { ...j } : {};
  const str = (v: unknown, max: number) => String(v ?? '').replace(/\r\n/g, '\n').slice(0, max);
  o.id = String(o.id || o.slug || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  o.name = str(o.name, 120).trim();
  o.kurz = str(o.kurz, 200).trim();
  o.herkunft = str(o.herkunft, 1200).trim();
  o.text = str(o.text, 8000).trim();
  o.pruefen = str(o.pruefen, HOECHSTENS);
  const map = (v: any, max: number) => {
    const out: Record<string, string> = {};
    for (const [k, t] of Object.entries(v && typeof v === 'object' ? v : {})) out[String(k)] = str(t, max);
    return out;
  };
  o.dateien = map(o.dateien, 8000);
  o.loesung = map(o.loesung, 8000);
  delete o.pruefdateien;
  return o;
}

// Eine neue Stufe bauen. Gibt immer eine Antwort für die Oberfläche zurück; ein Fehlschlag wird vermerkt, damit
// derselbe Versuch nicht im nächsten Leerlauf wiederholt wird.
export async function baue(h: Haupt, o?: { klasse?: string }): Promise<{ ok: boolean; text: string; id?: string; beweis?: machbar.Beweis }> {
  const offen = offene();
  const wahl = o?.klasse ? offen.find((x) => x.klasse === o!.klasse) : offen[0];
  if (!wahl) return { ok: false, text: 'Kein offener Fehlschlag: für jede gemeldete Fehlerklasse gibt es schon eine Stufe.' };
  const v = wahl.neuester;
  let cx: any;
  try { cx = await h.plannerContext(); } catch { return { ok: false, text: 'Kein Planer verfügbar' }; }
  const rollen: string[] = cx?.roles?.map((r: any) => r.name) || [];
  const rolle = ['rolle-hueter', 'rolle-planer', 'rolle-pruefer'].find((n) => rollen.includes(n)) || rollen[0];
  if (!rolle) return { ok: false, text: 'Keine Rolle für den Bau einer Aufgabe verfügbar' };

  const vorhanden = aufgabe.aufgaben().map((a) => '- ' + a.name + ' (' + (a.klasse || 'ohne Klasse') + '): ' + a.kurz).join('\n');
  const system = 'Du baust für einen Prüfstand eine neue Aufgabe, an der Rezeptfassungen einer Agentenarchitektur '
    + 'gemessen werden. Es gibt schon diese Stufen:\n' + vorhanden + '\n\n'
    + 'Deine Aufgabe ist neu und misst eine Fehlerklasse, die bisher fehlt. Sie stammt aus einem echten Fehlschlag; '
    + 'der Auftrag muss diesen Fehler wirklich verlangen, nicht eine Variante der schon vorhandenen Aufgaben sein. '
    + 'Der Auftrag wird von einem Planer gelesen, der davon nichts weiß: beschreibe Dateien, Namen und Verhalten genau, '
    + 'aber gib die Lösung nicht im Aufgabentext preis. Die Hüllen sind der Ausgangspunkt im Arbeitsordner; sie sind '
    + 'vorhanden, aber unvollständig. Die Prüfdatei liegt als pruefen.mjs daneben und ist der einzige Maßstab.\n\n'
    + REGELN + '\n\n' + SYNTAX;
  const user = 'Der echte Fehlschlag:\n' + [
    v.projekt ? 'Projekt: ' + v.projekt : '', v.paket ? 'Paket: ' + v.paket : '', 'Kategorie: ' + (v.kategorie || 'ohne'),
    'Fehlerklasse: ' + wahl.klasse, 'Begründung: ' + (v.begruendung || 'ohne'), v.vorschlagstext ? 'Vorschlag: ' + v.vorschlagstext : '',
    'Häufigkeit: ' + wahl.anzahl + ' Vorfälle im Vorschlagskorb',
  ].filter(Boolean).join('\n');

  let roh = '';
  try { roh = await h.plannerChat(cx.key, rolle, [{ role: 'system', content: system }, { role: 'user', content: user }]); }
  catch (e: any) { return { ok: false, text: 'Der Hüter hat nicht geantwortet: ' + String(e?.message || e).slice(0, 160) }; }
  const t = String(roh || '').replace(/```(?:json)?/gi, '');
  const a = t.indexOf('{'); const b = t.lastIndexOf('}');
  let j: any = null;
  if (a >= 0 && b > a) { try { j = JSON.parse(t.slice(a, b + 1)); } catch { j = null; } }
  if (!j) {
    merke({ klasse: wahl.klasse, ok: false, grund: 'Antwort war kein JSON' });
    return { ok: false, text: 'Der Hüter hat keine auswertbare Aufgabe geliefert.' };
  }
  const auf = saeubere(j);
  // Die Klasse kommt aus dem Vorschlag, nicht aus der Antwort: sonst könnte der Hüter eine andere Klasse bauen und die
  // Lücke bliebe offen.
  auf.klasse = wahl.klasse;
  if (auf.herkunft.length < 40) auf.herkunft = (auf.herkunft + ' — ' + (v.begruendung || v.vorschlagstext || '')).slice(0, 1200);
  const geprueft = korb.ausJson(auf);
  if (geprueft.grund || !geprueft.aufgabe) {
    merke({ klasse: wahl.klasse, id: auf.id, ok: false, grund: geprueft.grund });
    return { ok: false, text: 'Die gebaute Aufgabe ist unbrauchbar: ' + (geprueft.grund || 'unbekannt') };
  }
  // Ab hier gilt die geprüfte Form: der Korb trimmt die Prüfdatei, und der Stempel muss zu genau dem Text passen, der
  // in der Datei steht – sonst wäre jede gebaute Stufe sofort wieder «unbewiesen».
  const fertig = {
    ...auf, dateien: geprueft.aufgabe.dateien, pruefen: geprueft.aufgabe.pruefen,
    ...(geprueft.aufgabe.pruefdateien ? { pruefdateien: geprueft.aufgabe.pruefdateien } : {}),
  };
  // Eine belegte Kennung ist kein Grund, eine gute Aufgabe wegzuwerfen: sie bekommt eine Nummer, bis sie frei ist.
  const belegt = new Set(aufgabe.aufgaben().map((a) => a.id));
  let kennung = auf.id;
  for (let n = 2; belegt.has(kennung) || fs.existsSync(path.join(korb.pfad(), kennung + '.json')); n++) kennung = auf.id + '-' + n;
  const ziel = path.join(korb.pfad(), kennung + '.json');

  // Die Gegenprobe: Hüllen müssen scheitern, die Lösung muss bestehen, beides zweimal gleich.
  const beweis = await machbar.pruefe({ dateien: fertig.dateien, pruefen: fertig.pruefen, loesung: auf.loesung });
  if (!beweis.ok) {
    merke({ klasse: wahl.klasse, id: auf.id, ok: false, grund: beweis.grund });
    return { ok: false, text: 'Die neue Stufe hat die Gegenprobe nicht bestanden: ' + (beweis.grund || 'ohne Grund'), beweis };
  }
  const nachweis = {
    at: new Date().toISOString(), stempel: korb.stempel({ dateien: fertig.dateien, pruefdateien: fertig.pruefdateien, pruefen: fertig.pruefen, loesung: auf.loesung }),
    huelleFaellt: true, loesungBesteht: true, hull: beweis.hull, loesung: beweis.loesung,
  };
  try {
    fs.mkdirSync(korb.pfad(), { recursive: true });
    fs.writeFileSync(ziel, JSON.stringify({ ...fertig, id: kennung, nachweis }, null, 2) + '\n', 'utf8');
  } catch (e: any) {
    merke({ klasse: wahl.klasse, id: auf.id, ok: false, grund: 'nicht schreibbar: ' + String(e?.message || e) });
    return { ok: false, text: 'Die Aufgabe ließ sich nicht ablegen.' };
  }
  merke({ klasse: wahl.klasse, id: kennung, ok: true });
  return { ok: true, id: kennung, beweis, text: 'Neue Stufe «' + auf.name + '» auf der Leiter: Hüllen scheitern, Lösung besteht – als Fehlerklasse ' + wahl.klasse + '.' };
}
