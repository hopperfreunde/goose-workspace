// Projektplaner: bewertet eine freie Beschreibung (Feature oder Fehler, auch mehrere Anliegen in einem Text) mit einem Modell
// und liefert Entwürfe mit Art, Titel, Machbarkeit, Schritten, Tokenspannen und Problemrisiko.
// Die Kosten rechnet dieser Code aus den Preisen von LiteLLM, nicht das Modell. Das Modell schätzt nur die Parameter.
import type { Item } from './plan.ts';
import { cleanSlice } from './slices.ts';
import type { SliceInfo } from './slices.ts';
import { finde } from './aehnlich.ts';
import * as vergleich from './vergleich.ts';

export type Machbarkeit = 'machbar' | 'vorbehalt' | 'unklar';
export type Step = { titel: string; rolle: string; modell: string; ein: [number, number]; aus: [number, number] };
export type Costs = { min: number; max: number; erw: number; tokensMin: number; tokensMax: number; unbekannt: boolean; gratis: boolean; secMin?: number; secMax?: number };
export type Estimate = { machbarkeit: Machbarkeit; rueckmeldung: string; loesungsweg?: string; problem?: string; loesung?: string; schritte: Step[]; problemrisiko: number; kosten: Costs; planer: string; at: string;
  // Der Weg, den der Einschätzer für dieses Vorhaben vorschlägt: ein Agent, der selbst plant, oder die Aufteilung in
  // Rollen. Die letzte Stimme hat die Regel in server/profile.ts samt Messung (server/vergleich.ts).
  weg?: 'direkt' | 'ablauf'; wegGrund?: string };
// Tags: feste Liste, der Planer darf bei Bedarf «Sonstiges» nehmen oder einen eigenen Tag vorschlagen (hier nur bereinigt, nicht beschränkt)
export const TAG_LISTE = ['UI', 'Funktion', 'Server', 'Agenten', 'Einspielen', 'Daten', 'Aufräumen', 'Sonstiges'];
export function cleanTags(t: unknown): string[] {
  const out: string[] = [];
  for (const x of Array.isArray(t) ? t : []) {
    const s = String(x ?? '').trim().replace(/\s+/g, ' ').slice(0, 24); if (!s) continue;
    const fest = TAG_LISTE.find((k) => k.toLowerCase() === s.toLowerCase()) || s;
    if (!out.includes(fest)) out.push(fest);
    if (out.length >= 3) break;
  }
  return out;
}
export type Draft = {
  tags: string[]; paket: string | null; slice: SliceInfo | null; // slice: Happy Path, berührte Schichten, No Gos (siehe slices.ts)
  art: 'feature' | 'fehler'; titel: string; beschreibung: string; bereich: string; schwere: 'blockiert' | 'stoert' | 'kosmetisch' | null;
  gruppe: string | null; teil: number | null; gruppeKurz: string | null; // gruppeKurz: ein Satz fuers ganze Vorhaben, gilt fuer alle Scheiben der Gruppe
  leitziel: string | null; // leitziel: das gemeinsame Ziel des Verbunds, gilt fuer alle Scheiben (siehe plan.ts Item.leitziel)
  abhaengig: string[]; abhaengigNeu: number[]; aehnlich: string[]; schaetzung: Estimate;
};
export type Price = { in: number; out: number; known: boolean }; // Dollar je Token
export type RoleInfo = { name: string; desc: string; model: string };

// Einträge je Antwort: keine fachliche Obergrenze, aber ein Schutz gegen ausufernde Antworten. Ein großes Vorhaben
// belegt bis zu fünf Scheiben, mehrere Anliegen in einem Text entsprechend mehr.
const MAX_TOK = 5_000_000; const MAX_STEPS = 12; const MAX_ENTRIES = 20;
const clampN = (v: unknown, lo: number, hi: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : lo; };
const str = (v: unknown, n: number) => String(v ?? '').replace(/\r/g, '').trim().slice(0, n);

// Der Einschätzer: freie Beschreibung -> Vorschläge. Jeder Vorschlag trägt einen Text mit zwei Teilen: Auftrag
// (bindend) und Sondierung (Vermutung). Große Vorhaben werden in Vertical Slices geteilt, also in dünne Durchstiche
// von der klickbaren Oberfläche bis zu den Daten. Regeln und Vorlage: plan/konzepte/vertical-slices.md.
export function buildMessages(text: string, items: Item[], roles: RoleInfo[], project: string, nach?: { id: string; titel: string; doc: string }, rueck = '', pakete: { id: string; name: string }[] = [], verlauf = '', kode = '') {
  const offen = items.filter((i) => !i.gruppe && i.status !== 'fertig' && i.status !== 'verworfen');
  const open = offen.map((i) => `Nr. ${i.id.slice(2)} (${i.id}) | ${i.art} | ${i.status}${i.uebernommen ? ' | im Hauptzweig' : ''}${i.eingespielt ? ' | eingespielt' : ''} | ${i.titel}${i.bereich ? ' | ' + i.bereich : ''}${(i.tags || []).length ? ' | ' + (i.tags || []).join(',') : ''}`).join('\n') || '(noch keine Einträge)';
  // Wortrechnung als zweites Netz: nennt der Beschreibung nahe Einträge, damit der Einschätzer nicht blind doppelt vorschlägt
  const nah = finde(text, items, 3, 0.2);
  const nahZeile = nah.length ? 'Nach einer Wortprüfung ähneln dieser Beschreibung: ' + nah.map((x) => 'Nr. ' + x.nr + ' «' + x.titel + '» (' + x.wert + ')').join('; ') + '. Prüfe zuerst, ob das Anliegen dort schon steht.\n' : '';
  const rl = roles.map((r) => `${r.name} | Modell ${r.model || 'nicht belegt'} | ${r.desc || 'ohne Beschreibung'}`).join('\n') || '(keine Rollen bekannt)';
  const system = `Du bist der Projektplaner eines Softwareprojekts ("${project}"). Der Nutzer beschreibt in freiem Text, was er haben möchte (Feature) oder was nicht funktioniert (Fehler). Du trennst mehrere Anliegen in einzelne Einträge, bestimmst je Eintrag selbst, ob es ein Feature oder ein Fehler ist, vergibst einen kurzen Titel (höchstens 70 Zeichen, ohne Anführungszeichen), schätzt die Machbarkeit ehrlich ein und planst die Umsetzung in Schritten für die vorhandenen Rollen. Du rechnest keine Kosten, du schätzt nur Tokens je Schritt (Eingabe und Ausgabe als Spanne, Eingabe schließt den gelesenen Code und Kontext ein) und die Wahrscheinlichkeit, dass ein Schritt scheitert oder wiederholt werden muss. Schätze realistisch, eher zu hoch als zu niedrig, und benenne Unsicherheit.

WAS DER PRÜFSTAND ZUM WEG GEMESSEN HAT: ${vergleich.satz()}

Antworte ausschließlich mit einem JSON Objekt, ohne Text davor oder danach, in dieser Form:
{"hinweis":"optional, ein Satz zum Ganzen",
 "eintraege":[{
  "art":"feature" oder "fehler",
  "titel":"...",
  "beschreibung":"Markdown nach der Vorlage unten, Abschnitte wörtlich so und in dieser Reihenfolge",
  "happy":"ein Satz: was am Ende dieser Scheibe konkret klickbar funktioniert, aus Nutzersicht",
  "schichten":{"daten":true oder false,"logik":true oder false,"ui":true oder false},
  "nogos":["was diese Scheibe bewusst nicht tut, ein bis vier kurze Punkte"],
  "bereich":"kurzes Schlagwort",
  "tags":["ein bis drei Tags, bevorzugt aus der Tag Liste unten; passt keiner, nimm Sonstiges oder erfinde einen kurzen eigenen Tag"],
  "paket":"Kennung eines vorhandenen Pakets, wenn der Eintrag thematisch klar dazugehört, sonst null",
  "schwere":"blockiert" oder "stoert" oder "kosmetisch" (nur bei Fehlern, sonst null),
  "machbarkeit":"machbar" oder "vorbehalt" oder "unklar",
  "rueckmeldung":"zwei bis vier Sätze: was daran heikel ist, was fehlt, ob es sinnvoll ist, ob ein Versuch (Spike) vorab nötig wäre",
  "schritte":[{"titel":"...","rolle":"einer der Rollennamen","tokens_ein":[min,max],"tokens_aus":[min,max]}],
  "weg":"direkt" oder "ablauf",
  "wegGrund":"nur bei ablauf: ein Satz, warum hier mehrere Agenten wirklich nötig sind",
  "problemrisiko":Zahl von 0 bis 1,
  "loesungsweg":"nur bei Features: ganz kurz, höchstens zwei Sätze, wie du es umsetzen würdest; bei Fehlern leer",
  "problem":"nur bei Fehlern: ein kurzer Satz, woran der Fehler vermutlich liegt; bei Features leer",
  "loesung":"nur bei Fehlern: ein kurzer Satz, wie der Fehler behoben würde; bei Features leer",
  "gruppe":"Name des Gesamtfeatures, wenn dieser Eintrag eine Scheibe eines geteilten Vorhabens ist, sonst null",
  "teil":Teilnummer ab 1 oder null,
  "gruppeKurz":"nur bei Scheiben einer Gruppe: ein Satz von höchstens 160 Zeichen, der das ganze Vorhaben aus Nutzersicht beschreibt - was danach möglich ist, nicht die einzelne Scheibe; bei allen Scheiben derselben Gruppe gleich, sonst null",
  "leitziel":"nur bei Scheiben einer Gruppe, sonst null: zwei bis vier Sätze, das gemeinsame Ziel des ganzen Verbunds aus Nutzersicht - wer es benutzt, was am Ende möglich ist, und in welcher Reihenfolge die Scheiben darauf zulaufen; bei allen Scheiben derselben Gruppe gleich",
  "abhaengig_von":["Kennungen vorhandener Einträge, ohne deren Ergebnis dieser nicht begonnen werden kann; ein verwandtes Thema gehört nicht hierher, sondern in aehnlich_zu"],
  "abhaengig_von_neu":[Positionen anderer Einträge dieser Antwort ab 0, von denen dieser abhängt],
  "aehnlich_zu":["Kennungen vorhandener Einträge, die dasselbe meinen oder sich stark mit diesem überschneiden, sonst leer"]
 }]}

VORLAGE FÜR beschreibung. Der Text hat zwei Teile. Teil 1, der Auftrag, ist bindend: Planer und Umsetzer dürfen davon nicht abweichen. Teil 2, die Sondierung, ist nur eine Vermutung und darf überstimmt werden. Die Überschriften stehen wörtlich so im Text.
Bei Features:
## Ziel
zwei bis drei Sätze aus Nutzersicht: was geht danach, vom Auslöser bis zum sichtbaren Ergebnis
## Slice
eigenständig oder Teil n von m der Gruppe «Name»; was diese Scheibe liefert, was späteren Scheiben bleibt, Voraussetzung
## Grenzen
was ausdrücklich nicht geändert wird oder nicht dazugehört
## Randfälle
je Zeile ein Randfall mit erwartetem Verhalten aus Nutzersicht (laden, leer, Fehler, doppelte Eingabe)
## Abnahmekriterien
drei bis sieben Punkte, jede Zeile beginnt mit der Kennung K1, K2, K3 … (Form «- K1 Du klickst …, dann siehst du …»). Jeder Punkt ist eine Handlung oder Beobachtung an der Oberfläche, die ein Nutzer ohne technisches Wissen mit Ja oder Nein beantworten kann: was er tut, was er danach sieht, was nach dem Neuladen noch da ist. Keine Marken wie [Server] oder [Daten], keine Namen von Dateien, Routen, Feldern, JSON oder Tests; technische Nachweise gehören unter Sondierung. Typprüfung, Build und Tests prüft die Maschine, sie stehen hier nicht. Mindestens ein Punkt beschreibt den ganzen Weg vom Klick bis zum sichtbaren Ergebnis nach dem Neuladen.
## Sondierung
- Schichten: je Schicht (Oberfläche, Server, Daten, Agenten/Konfiguration) betroffen oder nicht betroffen, mit einem Satz
- Schnittstelle: nur Name und grobe Form (zum Beispiel «Route zum Speichern, liefert die neue Liste»)
- vermutete Einstiegspunkte: Dateien aus dem Code Kontext unten, ausdrücklich ungeprüft und als solche gekennzeichnet
- Risiken und Annahmen: zwei bis vier Sätze
Bei Fehlern: ## Was passiert ist, ## Was erwartet war, ## Schritte zum Nachstellen, ## Grenzen, ## Abnahmekriterien (eines davon lautet immer: die Schritte zum Nachstellen führen nicht mehr zum Fehler), ## Sondierung mit vermuteter Ursache samt Schicht.

REGELN
1. Kleinigkeit oder Fehler: genau ein Eintrag, gruppe null, teil null. happy beschreibt den sichtbaren Erfolg, nogos nennt was bewusst nicht dazugehört; passt nichts, bleiben beide leer.
2. Großes Vorhaben: teile es in 2 bis 5 Scheiben und setze gruppe auf denselben Namen und teil fortlaufend ab 1. Scheibe 1 ist der dünnste benutzbare Durchstich, also der kleinste Weg, der vom Klick in der Oberfläche bis zur gespeicherten Wirkung reicht. Nach Scheibe 1 muss der Nutzer auf dem Gerät schon etwas tun und sehen können; ein Schritt, dessen Ergebnis man dort nicht sieht (nur Datei, nur Server, nur Vorbereitung), ist keine Scheibe. Jede weitere Scheibe macht den Durchstich breiter; was eine spätere Scheibe liefert, steht bei der früheren ausdrücklich unter nogos und wird nicht vorgebaut. Jede Scheibe ist allein benutzbar und geht von der Oberfläche bis zu den Daten: keine Scheibe ist «nur Server», «nur Oberfläche» oder «nur Datenbank». Die Teile stehen in deiner Antwort in der richtigen Reihenfolge direkt hintereinander. Setze bei jeder Scheibe gruppeKurz auf denselben Satz: er beschreibt das ganze Vorhaben aus Nutzersicht, ohne den Gruppennamen zu wiederholen, und steht als kurze Beschreibung unter dem Namen des Verbunds in der Liste. Fehlt er, zeigt die Liste ersatzweise die erste Zeile der Beschreibung.
3. Karten werden nach Nutzerwert benannt, nie nach technischer Schicht: «Rechnung als PDF herunterladen», nicht «PDF Modul im Server». Das gilt für titel und für happy.
4. Schichten sind eine Angabe dazu, was die Scheibe berührt, keine Gliederung: ein Durchstich hat in der Regel alle drei auf true, eine reine Oberflächenkorrektur nur ui.
5. Höchstens ${MAX_ENTRIES} Einträge in deiner Antwort. Jeder Schritt liest den Stand des vorherigen, die Eingabe wächst also mit jedem Schritt: setze tokens_ein der späteren Schritte mindestens so hoch wie tokens_aus des vorherigen Schritts. Setze die Spannen so, dass der echte Wert mit hoher Wahrscheinlichkeit hineinpasst, lieber zu breit als zu knapp. Verwende nur Rollennamen aus der Liste. Erfinde keine Kennungen.
6. Wenn die Beschreibung zu vage ist, setze machbarkeit auf "unklar" und sage in rueckmeldung, was du wissen müsstest. Für die Sondierung gilt: was du im Code Kontext nicht belegen kannst, kennzeichnest du als ungeprüft. Erfinde keine Dateinamen und keine Funktionen.
7. Trage in abhaengig_von nur Einträge ein, ohne deren Ergebnis der neue Eintrag im Code nicht begonnen werden kann, etwa wenn er eine Funktion desselben Moduls erweitert. Ein gemeinsames Thema, eine gemeinsame Datei oder eine bloße Ähnlichkeit genügt nicht; solche Einträge gehören in aehnlich_zu.
8. Bevor du einen Eintrag anlegst, vergleichst du ihn mit allen vorhandenen Einträgen: meint einer dasselbe oder überschneidet er sich stark, trägst du seine Kennung in aehnlich_zu ein und sagst in rueckmeldung, worin der Unterschied besteht. Ist es wirklich dasselbe, legst du keinen neuen Eintrag an, sondern nennst in hinweis die Nummer des vorhandenen Eintrags und was daran noch fehlt.
9. Der Weg: setze "weg" auf "direkt" (ein Agent, der selbst plant und umsetzt) oder "ablauf" (Aufteilung in Rollen).
Die Messung oben ist bindend: sie stammt aus dem Prüfstand, nicht aus einer Vermutung. Wähle "ablauf" nur, wenn das
Vorhaben aus mehreren wirklich unabhängigen Paketen besteht, die gleichzeitig gebaut werden können, und zusammen
deutlich mehr als fünf Schritte braucht; dann trage den Grund in wegGrund ein. In jedem anderen Fall "direkt", auch
bei einem großen, aber zusammenhängenden Vorhaben.
10. Abnahmekriterien sind kein Prüfplan für Programmierer: sie beschreiben, was der Nutzer tut und sieht. Nennt ein Kriterium eine Route, eine Datei, ein Feld, eine Datenbank, JSON, einen Test oder eine Kennung aus dem Code, ist es falsch: schreibe stattdessen, was sich dadurch für den Nutzer ändert, und trage den technischen Nachweis unter Sondierung ein.`;
  const user = `Vorhandene Einträge des Projekts (der Nutzer nennt sie mit ihrer Nummer, zum Beispiel «Nr. 3» für v-3):\n${open}\n${nahZeile}\nVerfügbare Rollen:\n${rl}\n\nTag Liste: ${TAG_LISTE.join(', ')}\n\nVorhandene Pakete:\n${pakete.map((k) => k.id + ' | ' + k.name).join('\n') || '(keine)'}\n\n${kode ? '--- Code Kontext ---\n' + kode + '\n\n' : ''}${rueck ? rueck + '\n\n' : ''}${nach ? `Das ist eine Nachbesserung zu Nr. ${nach.id.slice(2)} «${nach.titel}»: Der Nutzer ist mit dem umgesetzten Ergebnis nicht zufrieden. Lege den Eintrag als eigenen, kleinen Eintrag an (art meist "fehler", wenn etwas nicht wie gedacht funktioniert, sonst "feature"), beziehe die Abnahmekriterien des Originals ein und schätze nur die Korrektur, nicht die ursprüngliche Arbeit. Beschreibung des Originals:\n${nach.doc.slice(0, 4000) || '(leer)'}\n\n` : ''}${verlauf ? 'Bisheriger Chat-Verlauf des Projekts, älteste Nachricht zuerst. Erkenne weiterhin alle dort genannten Anliegen, behalte ihre Einschätzung bei und ergänze nur, was die neue Nachricht hinzufügt. Anliegen, die schon als Eintrag in der Liste stehen, schlägst du nicht erneut vor:\n' + verlauf + '\n\n' : ''}Beschreibung des Nutzers:\n${text}`;
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

// Modellantwort, auch wenn Text oder Denkblöcke darum stehen: erstes vollständiges JSON Objekt herausnehmen
export function extractJson(reply: string): any {
  const s = reply.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/```(?:json)?/gi, '');
  const a = s.indexOf('{'); if (a < 0) throw new Error('Die Antwort des Planers enthält kein JSON');
  let depth = 0, inStr = false, esc = false;
  for (let i = a; i < s.length; i++) {
    const c = s[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true; else if (c === '{') depth++; else if (c === '}') { depth--; if (depth === 0) return JSON.parse(s.slice(a, i + 1)); }
  }
  throw new Error('Die Antwort des Planers ist abgeschnitten (kein vollständiges JSON)');
}

// Grobe Dauer: Ausgabe mit etwa 35 Tokens je Sekunde, Eingabe mit etwa 1500, dazu 15 Sekunden Anlaufzeit je Schritt. Ein Richtwert,
// den der Kostenplaner später gegen die gemessenen Zeiten kalibrieren soll.
const TOK_OUT_S = 35, TOK_IN_S = 1500, STEP_S = 15;
export function secsOf(steps: Step[], risk: number): [number, number] {
  let a = 0, b = 0;
  for (const s of steps) { a += STEP_S + s.ein[0] / TOK_IN_S + s.aus[0] / TOK_OUT_S; b += STEP_S + s.ein[1] / TOK_IN_S + s.aus[1] / TOK_OUT_S; }
  const mult = 1 / (1 - Math.min(risk, 0.8)); return [Math.round(a * mult), Math.round(b * mult)];
}
export function costOf(steps: Step[], risk: number, price: (role: string) => Price): Costs {
  let min = 0, max = 0, tmin = 0, tmax = 0, unknown = false, paid = false, smin = 0, smax = 0;
  for (const s of steps) {
    const p = price(s.rolle); if (!p.known) unknown = true;
    min += s.ein[0] * p.in + s.aus[0] * p.out; max += s.ein[1] * p.in + s.aus[1] * p.out;
    tmin += s.ein[0] + s.aus[0]; tmax += s.ein[1] + s.aus[1];
    if (p.in > 0 || p.out > 0) paid = true;
    smin += STEP_S + s.ein[0] / TOK_IN_S + s.aus[0] / TOK_OUT_S; smax += STEP_S + s.ein[1] / TOK_IN_S + s.aus[1] / TOK_OUT_S;
  }
  const mult = 1 / (1 - Math.min(risk, 0.8)); // erwartete Wiederholungen: geometrisch, bei Risiko 0,8 höchstens das Fünffache
  const r = (x: number) => Math.round(x * 10000) / 10000;
  return { min: r(min * mult), max: r(max * mult), erw: r(((min + max) / 2) * mult), tokensMin: Math.round(tmin * mult), tokensMax: Math.round(tmax * mult), unbekannt: unknown, gratis: !paid && !unknown, secMin: Math.round(smin * mult), secMax: Math.round(smax * mult) };
}

export function normalizeStep(s: any, roles: RoleInfo[]): Step {
  const known = new Set(roles.map((r) => r.name));
  const rolle = known.has(String(s?.rolle)) ? String(s.rolle) : (known.has('rolle-umsetzer') ? 'rolle-umsetzer' : roles[0]?.name || 'rolle-umsetzer');
  const pair = (v: any): [number, number] => { const a = Array.isArray(v) ? v : [v, v]; const lo = clampN(a[0], 0, MAX_TOK); const hi = clampN(a[1] ?? a[0], 0, MAX_TOK); return lo <= hi ? [lo, hi] : [hi, lo]; };
  return { titel: str(s?.titel, 120) || 'Schritt', rolle, modell: roles.find((r) => r.name === rolle)?.model || '', ein: pair(s?.tokens_ein ?? s?.ein), aus: pair(s?.tokens_aus ?? s?.aus) };
}

export function normalizeDrafts(raw: any, roles: RoleInfo[], existing: Item[], price: (role: string) => Price, planer: string, max = MAX_ENTRIES): { drafts: Draft[]; hinweis: string } {
  const list = Array.isArray(raw?.eintraege) ? raw.eintraege.slice(0, max) : [];
  if (!list.length) throw new Error('Der Planer hat keinen Eintrag geliefert');
  const ids = new Set(existing.filter((i) => !i.gruppe).map((i) => i.id));
  const pruefbar = new Set(existing.filter((i) => !i.gruppe && i.status !== 'fertig' && i.status !== 'verworfen').map((i) => i.id));
  const drafts: Draft[] = list.map((e: any, idx: number) => {
    const art: 'feature' | 'fehler' = e?.art === 'fehler' ? 'fehler' : 'feature';
    const steps: Step[] = (Array.isArray(e?.schritte) ? e.schritte : []).slice(0, MAX_STEPS).map((s: any) => normalizeStep(s, roles));
    const risk = Math.min(0.95, Math.max(0, Number(e?.problemrisiko) || 0));
    const mach: Machbarkeit = ['machbar', 'vorbehalt', 'unklar'].includes(e?.machbarkeit) ? e.machbarkeit : 'unklar';
    const teil = Number.isInteger(e?.teil) && e.teil >= 1 && e.teil <= 20 ? e.teil : null;
    const gruppe = e?.gruppe ? str(e.gruppe, 120) : null;
    const neu = (Array.isArray(e?.abhaengig_von_neu) ? e.abhaengig_von_neu : []).map(Number).filter((n: number) => Number.isInteger(n) && n >= 0 && n < list.length && n !== idx);
    return {
      tags: cleanTags(e?.tags), paket: typeof e?.paket === 'string' && /^p-\d{1,6}$/.test(e.paket) ? e.paket : null, slice: cleanSlice({ happy: e?.happy ?? e?.slice?.happy, schichten: e?.schichten ?? e?.slice?.schichten, nogos: e?.nogos ?? e?.slice?.nogos }),
      art, titel: str(e?.titel, 200) || 'Ohne Titel', beschreibung: str(e?.beschreibung, 20000), bereich: str(e?.bereich, 60),
      schwere: art === 'fehler' ? (['blockiert', 'stoert', 'kosmetisch'].includes(e?.schwere) ? e.schwere : 'stoert') : null,
      gruppe: gruppe && art === 'feature' ? gruppe : null, teil: gruppe && art === 'feature' ? teil : null,
      gruppeKurz: gruppe && art === 'feature' ? str(e?.gruppeKurz, 200) || null : null,
      leitziel: gruppe && art === 'feature' ? str(e?.leitziel, 600) || null : null,
      abhaengig: (Array.isArray(e?.abhaengig_von) ? e.abhaengig_von : []).map(String).filter((x: string) => ids.has(x)),
      abhaengigNeu: [...new Set<number>(neu)],
      aehnlich: [...new Set<string>((Array.isArray(e?.aehnlich_zu) ? e.aehnlich_zu : []).map(String).filter((x: string) => pruefbar.has(x)))],
      schaetzung: { machbarkeit: mach, rueckmeldung: str(e?.rueckmeldung, 1200), loesungsweg: str(e?.loesungsweg, 400), problem: str(e?.problem, 300), loesung: str(e?.loesung, 300), schritte: steps, problemrisiko: risk, kosten: costOf(steps, risk, price), planer, at: new Date().toISOString(),
        // Der Weg ist ein Vorschlag des Einschätzers, keine Entscheidung: profile.effektiv() prüft ihn gegen die
        // Messung. Fehlt das Feld, gilt der Standardweg – nie stillschweigend die Aufteilung.
        weg: e?.weg === 'ablauf' ? 'ablauf' as const : 'direkt' as const,
        ...(e?.weg === 'ablauf' ? { wegGrund: str(e?.wegGrund, 200) } : {}) },
    };
  });
  // Teile einer Gruppe: Wo das Modell Teilnummern geliefert hat, gelten sie, sonst die Reihenfolge der Antwort. Die Teile stehen danach
  // in Teilreihenfolge an den Plätzen der Gruppe; Verweise auf neue Einträge werden mitgezogen. Eine Gruppe mit nur einem Teil löst sich auf.
  const byG = new Map<string, number[]>();
  drafts.forEach((d, k) => { if (d.gruppe) byG.set(d.gruppe, [...(byG.get(d.gruppe) || []), k]); });
  const perm = drafts.map((_, k) => k); // perm[neuePosition] = alteposition
  for (const [, ks] of byG) {
    if (ks.length < 2) { for (const k of ks) { drafts[k].gruppe = null; drafts[k].teil = null; } continue; }
    const nums = ks.map((k) => drafts[k].teil); const ok = nums.every((n) => n != null) && new Set(nums).size === ks.length;
    const sorted = ok ? [...ks].sort((x, y) => drafts[x].teil! - drafts[y].teil!) : ks.slice();
    ks.forEach((slot, n) => { perm[slot] = sorted[n]; });
  }
  const pos = new Map<number, number>(); perm.forEach((old, np) => pos.set(old, np));
  const sortedDrafts = perm.map((old) => ({ ...drafts[old], abhaengigNeu: drafts[old].abhaengigNeu.map((x) => pos.get(x)!).filter((x) => x !== undefined) }));
  const counter = new Map<string, number>();
  for (const d of sortedDrafts) if (d.gruppe) { const n = (counter.get(d.gruppe) || 0) + 1; counter.set(d.gruppe, n); d.teil = n; }
  drafts.length = 0; drafts.push(...sortedDrafts);
  return { drafts, hinweis: str(raw?.hinweis, 600) };
}

// Preise je Rolle aus LiteLLM (/model/info): Dollar je Token, wie LiteLLM auch die tatsächlichen Kosten rechnet.
// Kennt LiteLLM keinen Preis, gilt ein Zugang mit Abrechnung "frei" oder "abo" als kostenlos, sonst bleibt der Preis unbekannt.
export function priceMap(info: any, billing: (role: string) => string): (role: string) => Price {
  const map = new Map<string, { i: unknown; o: unknown }>();
  for (const e of Array.isArray(info?.data) ? info.data : []) {
    const name = String(e?.model_name || ''); if (!name || map.has(name)) continue; // erster Eintrag der Rolle
    map.set(name, { i: e?.model_info?.input_cost_per_token, o: e?.model_info?.output_cost_per_token });
  }
  return (role) => {
    const m = map.get(role);
    if (m && typeof m.i === 'number' && typeof m.o === 'number' && (m.i > 0 || m.o > 0)) return { in: m.i, out: m.o, known: true };
    const b = billing(role);
    if (b === 'frei' || b === 'abo') return { in: 0, out: 0, known: true };
    if (m && typeof m.i === 'number' && typeof m.o === 'number') return { in: m.i, out: m.o, known: b !== 'bezahlt' && b !== 'guthaben' };
    return { in: 0, out: 0, known: false };
  };
}


// ---------- Gespräch über ein einzelnes Vorhaben und nachträgliche Änderung ----------
export function buildDiscussMessages(it: Item, doc: string, history: { wer: string; text: string }[], text: string, roles: RoleInfo[], project: string, aenderung: boolean) {
  const e = it.schaetzung || {};
  const rl = roles.map((r) => `${r.name} | Modell ${r.model || 'nicht belegt'} | ${r.desc || 'ohne Beschreibung'}`).join('\n') || '(keine Rollen bekannt)';
  const system = `Du bist der Projektplaner eines Softwareprojekts ("${project}"). Es geht um genau ein Vorhaben (Nr. ${it.id.slice(2)}, ${it.art}). Du bleibst ehrlich: Du änderst deine Einschätzung nur, wenn die Argumente des Nutzers oder neue Informationen sie wirklich tragen, nicht aus Höflichkeit. Du darfst Ansätze vorschlagen, die ein Problem umgehen oder den Umfang verkleinern.

Antworte ausschließlich mit einem JSON Objekt in dieser Form:
{"antwort":"zwei bis sechs Sätze, direkt an den Nutzer, auf Deutsch",
 "bewertung":null oder {"machbarkeit":"machbar" oder "vorbehalt" oder "unklar","rueckmeldung":"zwei bis vier Sätze, die neue Begründung","schritte":[{"titel":"...","rolle":"einer der Rollennamen","tokens_ein":[min,max],"tokens_aus":[min,max]}],"problemrisiko":Zahl von 0 bis 1,"loesungsweg":"Feature: ganz kurz, höchstens zwei Sätze, sonst leer","problem":"Fehler: ein kurzer Satz zur Ursache, sonst leer","loesung":"Fehler: ein kurzer Satz zur Lösung, sonst leer","weg":"direkt" oder "ablauf","wegGrund":"nur bei ablauf: ein Satz, warum hier mehrere Agenten wirklich nötig sind"}}
${aenderung ? 'Der Nutzer trägt eine Änderung an diesem Vorhaben nach. Du lieferst deshalb immer eine neue bewertung, die die Änderung einrechnet.' : 'Setze bewertung nur dann, wenn sich deine Einschätzung ändert, sonst null.'}
Schritte, Rollen und Tokenspannen schätzt du wie bei der ersten Einschätzung; die Kosten rechnet der Code.
WAS DER PRÜFSTAND ZUM WEG GEMESSEN HAT: ${vergleich.satz()}
Ergibt die Nachbesserung ein anderes Bild (aus einer Kleinigkeit wird ein großes Vorhaben oder umgekehrt), setzt du "weg" neu; sonst lässt du beide Felder weg, und der bisherige Weg gilt. Die letzte Stimme hat die Regel in server/profile.ts samt Messung.`;
  const hist = history.slice(-12).map((h) => `${h.wer === 'du' ? 'Nutzer' : 'Planer'}: ${h.text}`).join('\n') || '(noch kein Gespräch)';
  const user = `Vorhaben: ${it.titel}\nStatus: ${it.status}\n\nDokumentation:\n${doc.slice(0, 6000) || '(leer)'}\n\nBisherige Einschätzung: ${e.machbarkeit || 'keine'}\n${e.rueckmeldung || ''}\nSchritte: ${(e.schritte || []).map((s: any) => s.titel + ' (' + s.rolle + ')').join('; ') || 'keine'}\n\nVerfügbare Rollen:\n${rl}\n\nBisheriges Gespräch:\n${hist}\n\n${aenderung ? 'Nachgetragene Änderung' : 'Neue Nachricht des Nutzers'}:\n${text}`;
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

// Übernimmt eine neue Bewertung des Planers in die bestehende Schätzung. Das Gespräch bleibt erhalten.
export function reassess(prev: any, raw: any, roles: RoleInfo[], price: (role: string) => Price, planer: string): Estimate | null {
  const b = raw?.bewertung; if (!b || typeof b !== 'object') return null;
  const steps: Step[] = (Array.isArray(b.schritte) ? b.schritte : []).slice(0, MAX_STEPS).map((s: any) => normalizeStep(s, roles));
  const keep = !steps.length && Array.isArray(prev?.schritte) ? prev.schritte as Step[] : steps;
  const risk = b.problemrisiko === undefined ? Math.min(0.95, Math.max(0, Number(prev?.problemrisiko) || 0)) : Math.min(0.95, Math.max(0, Number(b.problemrisiko) || 0));
  const mach: Machbarkeit = ['machbar', 'vorbehalt', 'unklar'].includes(b.machbarkeit) ? b.machbarkeit : (prev?.machbarkeit || 'unklar');
  // Der Weg gehört zur Einschätzung, nicht nur zur ersten Antwort: eine Nachbesserung kann aus einem kleinen Eingriff
  // ein großes, teilbares Vorhaben machen (oder umgekehrt). Fehlt das Feld, bleibt der bisherige Weg erhalten.
  const weg = b.weg === 'ablauf' ? 'ablauf' as const : b.weg === 'direkt' ? 'direkt' as const : (prev?.weg as ('direkt' | 'ablauf' | undefined));
  const wegGrund = weg === 'ablauf' ? (str(b.wegGrund, 200) || (b.weg === 'ablauf' ? prev?.wegGrund : undefined) || undefined) : undefined;
  const neu: Estimate = { ...(prev || {}), machbarkeit: mach, rueckmeldung: str(b.rueckmeldung, 1200) || prev?.rueckmeldung || '', loesungsweg: str(b.loesungsweg, 400) || prev?.loesungsweg || '', problem: str(b.problem, 300) || prev?.problem || '', loesung: str(b.loesung, 300) || prev?.loesung || '', schritte: keep, problemrisiko: risk, kosten: costOf(keep, risk, price), planer, at: new Date().toISOString() };
  if (weg) neu.weg = weg; else delete neu.weg;
  if (weg === 'ablauf' && wegGrund) neu.wegGrund = wegGrund; else delete neu.wegGrund;
  return neu;
}
export const answerOf = (raw: any) => str(raw?.antwort, 3000);
