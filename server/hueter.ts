// Hüter: die Rolle, die nicht am Vorhaben arbeitet, sondern an der Architektur selbst.
// Er liest nach jedem Lauf die Erinnerung (plan/erfahrung.*), die Messungen der Eskalationsleiter und die letzten
// Urteile, benennt eine Ursache und dreht genau eine Stellschraube. Danach wird gemessen: bringt die Änderung in den
// nächsten Läufen mehr Erfolg, bleibt sie; wird es schlechter, nimmt der Hüter sie von selbst zurück.
// Damit ist der Lernprozess kein Versprechen, sondern eine Schleife mit Vorher, Nachher und Rücknahme.
//
// Geändert werden dürfen nur ausdrücklich benannte Zahlen (REGLER unten), jede innerhalb harter Grenzen. Alles, was
// Code betrifft, schreibt der Hüter als Vorschlag nach plan/hueter/vorschlaege.md; dort entscheidet der Mensch.
// Reine Datei- und Rechenarbeit plus ein Modellaufruf; Fehler dürfen den Lauf nie anhalten.
import fs from 'node:fs';
import path from 'node:path';
import * as erfahrung from './erfahrung.ts';
import * as leiter from './leiter.ts';
import * as plan from './plan.ts';

export type Regler = { schluessel: string; name: string; min: number; max: number; jetzt: number; zweck: string; ruht?: boolean };

// Die erlaubten Stellschrauben. «jetzt» ist der Standardwert im Code; die Datei plan/hueter/regler.json überschreibt ihn.
export const REGLER: Regler[] = [
  { schluessel: 'kontext.planerZeichen', name: 'Kontext für den Planer', min: 6000, max: 26000, jetzt: 14000, zweck: 'Wie viel Code-Übersicht der Planer vorab bekommt. Mehr hilft bei großen Projekten, kostet Tokens.' },
  { schluessel: 'kontext.umsetzerZeichen', name: 'Kontext für den Umsetzer', min: 8000, max: 32000, jetzt: 16000, zweck: 'Wie viel Code-Auszug ein Paket bekommt. Zu wenig führt zu erfundenen Stellen.' },
  { schluessel: 'kontext.direktZeichen', name: 'Kontext für den Direktlauf', min: 6000, max: 26000, jetzt: 14000, zweck: 'Dasselbe für kleine Vorhaben ohne Planer.' },
  { schluessel: 'pruefer.diffMax', name: 'Diff-Fenster des Prüfers', min: 20000, max: 120000, jetzt: 60000, zweck: 'Größerer Diff heißt vollständigere Prüfung, aber mehr Tokens je Urteil.' },
  { schluessel: 'erfahrung.zeichen', name: 'Erfahrung im Vorspann', min: 600, max: 3000, jetzt: 1400, zweck: 'Wie viel Erinnerung jede Rolle mitbekommt.' },
  { schluessel: 'umsetzer.maxTurns', name: 'Schritte je Umsetzung', min: 10, max: 32, jetzt: 20, zweck: 'Mehr Schritte erlauben größere Pakete, kosten aber Tokens.' },
];

const ordner = (folder: string) => path.join(folder, 'plan', 'hueter');
const reglerDatei = (folder: string) => path.join(ordner(folder), 'regler.json');
const standDatei = (folder: string) => path.join(ordner(folder), 'stand.json');
const evoDatei = (folder: string) => path.join(ordner(folder), 'evolution.jsonl');
const mdDatei = (folder: string) => path.join(ordner(folder), 'verlauf.md');
const vorschlagDatei = (folder: string) => path.join(ordner(folder), 'vorschlaege.md');

function lies(folder: string, f: string): any { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; } }
function schreib(folder: string, f: string, inhalt: string) { try { fs.mkdirSync(ordner(folder), { recursive: true }); fs.writeFileSync(f, inhalt, 'utf8'); } catch { /* Einstellung bleibt, wie sie ist */ } }

// Der geltende Wert einer Stellschraube. Unbekannte Schlüssel und Werte außerhalb der Grenzen fallen auf den
// Standardwert zurück; eine kaputte Datei darf keinen Lauf verhindern.
export function wert(folder: string, schluessel: string): number {
  const r = REGLER.find((x) => x.schluessel === schluessel); if (!r) return 0;
  const j = lies(folder, reglerDatei(folder)); const n = Number(j?.[schluessel]);
  if (!Number.isFinite(n)) return r.jetzt;
  return Math.min(r.max, Math.max(r.min, Math.round(n)));
}

export function werte(folder: string): (Regler & { wert: number })[] {
  return REGLER.map((r) => ({ ...r, wert: wert(folder, r.schluessel) }));
}

// Eine Schraube stellen. Nur bekannte Schlüssel, nur innerhalb der Grenzen, niemals unbemerkt.
export function stellen(folder: string, schluessel: string, v: number, grund: string): { ok: boolean; text: string; alt?: number; neu?: number } {
  const r = REGLER.find((x) => x.schluessel === schluessel);
  if (!r) return { ok: false, text: 'Unbekannte Stellschraube: ' + schluessel };
  if (!Number.isFinite(v)) return { ok: false, text: 'Kein Zahlenwert für ' + schluessel };
  const alt = wert(folder, schluessel); const neu = Math.min(r.max, Math.max(r.min, Math.round(v)));
  if (neu === alt) return { ok: false, text: schluessel + ' steht schon auf ' + alt };
  const j = { ...(lies(folder, reglerDatei(folder)) || {}), [schluessel]: neu };
  schreib(folder, reglerDatei(folder), JSON.stringify(j, null, 2) + '\n');
  zeile(folder, { at: new Date().toISOString(), art: 'aenderung', schluessel, alt, neu, grund });
  return { ok: true, text: r.name + ': ' + alt + ' → ' + neu + ' (' + grund + ')', alt, neu };
}

export type Zeile = { at: string; art: 'aenderung' | 'behalten' | 'zurueckgenommen' | 'vorschlag' | 'verworfen'; schluessel?: string; alt?: number; neu?: number; grund?: string; quoteVorher?: number; quoteNachher?: number; versuche?: number };
function zeile(folder: string, z: Zeile) {
  try { fs.mkdirSync(ordner(folder), { recursive: true }); fs.appendFileSync(evoDatei(folder), JSON.stringify(z) + '\n', 'utf8'); } catch { /* Protokoll verloren */ }
  try {
    const text = z.at.slice(0, 16).replace('T', ' ') + ' · ' + z.art + (z.schluessel ? ' · ' + z.schluessel + (z.alt != null ? ' ' + z.alt + ' → ' + z.neu : '') : '')
      + (z.grund ? ' · ' + z.grund : '') + (z.quoteVorher != null ? ' (Erfolg vorher ' + z.quoteVorher + ', nachher ' + z.quoteNachher + ', ' + z.versuche + ' Versuche)' : '');
    fs.appendFileSync(mdDatei(folder), '- ' + text + '\n', 'utf8');
  } catch { /* */ }
}

export type Stand = { zaehler: number; seitAenderung: number; letzterVorschlag: number; offen: { schluessel: string; alt: number; neu: number; at: string; quoteVorher: number; versucheVorher: number } | null };
export function stand(folder: string): Stand {
  const j = lies(folder, standDatei(folder));
  return {
    zaehler: Math.max(0, Math.round(Number(j?.zaehler) || 0)), seitAenderung: Math.max(0, Math.round(Number(j?.seitAenderung) || 0)),
    letzterVorschlag: Math.max(0, Math.round(Number(j?.letzterVorschlag) || 0)),
    offen: j?.offen && typeof j.offen === 'object' && typeof j.offen.schluessel === 'string' ? { schluessel: String(j.offen.schluessel), alt: Number(j.offen.alt), neu: Number(j.offen.neu), at: String(j.offen.at || ''), quoteVorher: Number(j.offen.quoteVorher) || 0, versucheVorher: Number(j.offen.versucheVorher) || 0 } : null,
  };
}

// Der bisherige Weg des Hüters als Liste (neueste zuletzt), für die Anzeige im Dashboard.
// Kaputte Zeilen fallen weg; eine leere Liste heißt schlicht «noch nichts geändert».
export function verlauf(folder: string, hoechstens = 20): Zeile[] {
  let roh = ''; try { roh = fs.readFileSync(evoDatei(folder), 'utf8'); } catch { return []; }
  return roh.split(/\r?\n/).filter(Boolean).slice(-hoechstens).map((l) => { try { return JSON.parse(l) as Zeile; } catch { return null; } }).filter(Boolean) as Zeile[];
}

// Die letzten Vorschläge für den Menschen, die noch keine Stellschraube waren (Vorschlagsdatei).
export function vorschlaege(folder: string): string {
  try { const t = fs.readFileSync(vorschlagDatei(folder), 'utf8'); return t.slice(-2000); } catch { return ''; }
}

const quote = (es: leiter.Eintrag[]) => (es.length ? Math.round((es.filter((e) => e.erfolg).length / es.length) * 100) / 100 : 0);

// Wie erfolgreich arbeiten die Rollen? Grundlage sind die gemessenen Umsetzer-Versuche der Leiter, dazu die letzten
// Urteile der Vorhaben (bestanden / nicht bestanden / ungeprüft). Eine Zahl, die der Hüter vor und nach einer
// Änderung vergleicht.
export function lage(folder: string): { versuche: number; quote: number; letzte: { id: string; status: string; urteil: string }[]; ideen: string[] } {
  const es = leiter.lies(folder); const s = leiter.summe(es);
  let letzte: { id: string; status: string; urteil: string }[] = [];
  try {
    const pl = plan.loadPlan(folder);
    letzte = pl.items.filter((i) => !i.gruppe && (i.status === 'umgesetzt' || i.status === 'fertig' || i.status === 'verworfen')).slice(-10)
      .map((i) => ({ id: i.id, status: i.status, urteil: i.pruefung?.urteil || 'ohne' }));
  } catch { /* Plan nicht lesbar */ }
  return { versuche: s.versuche, quote: s.quote, letzte, ideen: erfahrung.uebersicht(folder, 8).map((e) => e.text) };
}

export type Haken = { folder: string; post: (t: string) => void; rolle: string; chat: (role: string, messages: any[]) => Promise<string> };

// Nach jedem abgeschlossenen Lauf aufgerufen. Prüft zuerst, ob eine frühere Änderung bewertet werden muss, und
// schlägt sonst nach einer Wartezeit eine neue Änderung vor. Beides höchstens einmal je Lauf und ohne den Lauf zu stören.
export async function nachLauf(h: Haken): Promise<void> {
  try {
    const st = stand(h.folder); st.zaehler += 1;
    if (st.offen) {
      // Bewertung erst nach drei weiteren abgeschlossenen Läufen: eine Änderung braucht Messdaten, keine Vermutung.
      if (st.zaehler - st.seitAenderung >= 3) await bewerten(h, st);
      schreib(h.folder, standDatei(h.folder), JSON.stringify(st, null, 2) + '\n');
      return;
    }
    if (st.zaehler - st.letzterVorschlag < 4) { schreib(h.folder, standDatei(h.folder), JSON.stringify(st, null, 2) + '\n'); return; }
    const l = lage(h.folder);
    if (l.versuche < 3 && l.letzte.length < 2) { schreib(h.folder, standDatei(h.folder), JSON.stringify(st, null, 2) + '\n'); return; }
    st.letzterVorschlag = st.zaehler;
    schreib(h.folder, standDatei(h.folder), JSON.stringify(st, null, 2) + '\n');
    await vorschlagen(h, st);
    // Der Vorschlag kann eine Änderung samt offener Messung hinterlassen haben; ohne diesen Schreibvorgang
    // wäre sie nur im Speicher und die Rücknahme nach drei Läufen würde nie greifen.
    schreib(h.folder, standDatei(h.folder), JSON.stringify(st, null, 2) + '\n');
  } catch { /* Hüter ist Beiwerk, nie ein Grund zum Anhalten */ }
}

async function bewerten(h: Haken, st: Stand) {
  const o = st.offen!; const es = leiter.lies(h.folder);
  const nach = es.filter((e) => String(e.at) >= o.at); const vor = es.filter((e) => String(e.at) < o.at).slice(-12);
  const qn = quote(nach); const qv = vor.length ? quote(vor) : o.quoteVorher;
  // Ohne Messdaten wird nichts behauptet: die Änderung bleibt stehen, die Bewertung wartet auf den nächsten Lauf.
  if (nach.length < 2) { st.seitAenderung = st.zaehler - 1; return; }
  const schlechter = qv > 0 && qn < qv - 0.15;
  if (schlechter) {
    const r = stellen(h.folder, o.schluessel, o.alt, 'Rücknahme durch den Hüter, Erfolg von ' + qv + ' auf ' + qn + ' gefallen');
    zeile(h.folder, { at: new Date().toISOString(), art: 'zurueckgenommen', schluessel: o.schluessel, alt: o.neu, neu: o.alt, grund: r.text, quoteVorher: qv, quoteNachher: qn, versuche: nach.length });
    h.post('↩ Hüter: ' + (REGLER.find((x) => x.schluessel === o.schluessel)?.name || o.schluessel) + ' wieder auf ' + o.alt + ' zurückgenommen. Die Erfolgsquote fiel von ' + Math.round(qv * 100) + ' auf ' + Math.round(qn * 100) + ' Prozent (' + nach.length + ' Versuche nach der Änderung).');
  } else {
    zeile(h.folder, { at: new Date().toISOString(), art: 'behalten', schluessel: o.schluessel, alt: o.alt, neu: o.neu, grund: 'Erfolg hielt oder stieg', quoteVorher: qv, quoteNachher: qn, versuche: nach.length });
    h.post('✓ Hüter: ' + (REGLER.find((x) => x.schluessel === o.schluessel)?.name || o.schluessel) + ' bleibt auf ' + o.neu + '. Erfolgsquote ' + Math.round(qv * 100) + ' → ' + Math.round(qn * 100) + ' Prozent (' + nach.length + ' Versuche).');
  }
  st.offen = null; st.seitAenderung = st.zaehler;
}

async function vorschlagen(h: Haken, st: Stand) {
  const l = lage(h.folder); const reg = werte(h.folder); const es = leiter.lies(h.folder);
  const letzte = erfahrung.eintraege(h.folder).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8);
  const bisher = (() => { try { return fs.readFileSync(evoDatei(h.folder), 'utf8').split(/\r?\n/).filter(Boolean).slice(-6).join('\n'); } catch { return ''; } })();
  const system = 'Du bist der Hüter einer Agentenarchitektur (Planer, Umsetzer, Prüfer). Du arbeitest nicht an Vorhaben, '
    + 'sondern an der Ursache wiederkehrender Fehler. Du bekommst: die Erinnerung an konkrete Fehler, die gemessene '
    + 'Erfolgsquote je Rolle und Modell, die letzten Urteile der Vorhaben und die erlaubten Stellschrauben mit Grenzen. '
    + 'Aufgabe: benenne EINE Ursache, die mehrfach Schaden angerichtet hat, und drehe genau EINE Stellschraube, von der du '
    + 'eine Verbesserung erwartest. Keine Symptomreparatur, keine Änderung ohne erkennbaren Zusammenhang mit den Daten. '
    + 'Passt keine Stellschraube, dann ändere nichts und beschreibe stattdessen einen Vorschlag für den Menschen. '
    + 'Antworte ausschließlich mit JSON: {"beobachtung":"...","hypothese":"...","aenderung":{"schluessel":"...","wert":0,"warum":"..."} oder null,"vorschlag":"..." oder null}. '
    + 'Der Wert muss eine ganze Zahl innerhalb der Grenzen sein und sich vom jetzigen Wert unterscheiden.';
  const user = 'Erlaubte Stellschrauben (schluessel · jetzt · min · max · Zweck):\n'
    + reg.map((r) => r.schluessel + ' · ' + r.wert + ' · ' + r.min + ' · ' + r.max + ' · ' + r.zweck).join('\n')
    + '\n\nErfolgsquote der Umsetzer-Stufen (Versuche, Erfolge, Runden bis Erfolg):\n'
    + (leiter.summe(es).zeilen.map((z) => z.rolle + '/' + z.modell + ': ' + z.versuche + ' Versuche, ' + z.erfolge + ' Erfolge, ' + z.rundenBisErfolg + ' Runden bis Erfolg, ' + z.tokens + ' Tokens je Runde').join('\n') || 'noch keine Messung')
    + '\n\nLetzte Urteile: ' + (l.letzte.map((x) => x.id + ' ' + x.status + ' ' + x.urteil).join('; ') || 'noch keine')
    + '\n\nErinnerung an Fehler:\n' + (letzte.map((e) => '- [' + e.art + (e.mal > 1 ? ' ×' + e.mal : '') + '] ' + (e.regel || e.ursache)).join('\n') || 'keine')
    + (bisher ? '\n\nBisherige Änderungen (neueste zuletzt):\n' + bisher : '');
  let roh = '';
  try { roh = await h.chat(h.rolle, [{ role: 'system', content: system }, { role: 'user', content: user }]); }
  catch { return; }
  const j = (() => { const t = String(roh || '').replace(/```(?:json)?/gi, ''); const a = t.indexOf('{'); const b = t.lastIndexOf('}'); if (a < 0 || b <= a) return null; try { return JSON.parse(t.slice(a, b + 1)); } catch { return null; } })();
  if (!j || typeof j !== 'object') return;
  const beobachtung = String(j.beobachtung || '').slice(0, 400); const hypothese = String(j.hypothese || '').slice(0, 400);
  const a = j.aenderung;
  if (a && typeof a === 'object' && a.schluessel) {
    const r = REGLER.find((x) => x.schluessel === String(a.schluessel));
    if (r) {
      const alt = wert(h.folder, r.schluessel);
      const res = stellen(h.folder, r.schluessel, Number(a.wert), String(a.warum || hypothese || beobachtung).slice(0, 300));
      if (res.ok && res.alt != null && res.neu != null) {
        const vor = es.slice(-12); const qv = quote(vor);
        st.offen = { schluessel: r.schluessel, alt: res.alt, neu: res.neu, at: new Date().toISOString(), quoteVorher: qv, versucheVorher: vor.length };
        st.seitAenderung = st.zaehler;
        zeile(h.folder, { at: new Date().toISOString(), art: 'vorschlag', schluessel: r.schluessel, alt: res.alt, neu: res.neu, grund: res.text, quoteVorher: qv, versuche: vor.length });
        h.post('🔧 Hüter hat nachgesehen und eine Stellschraube gedreht: ' + res.text + '\nBeobachtung: ' + (beobachtung || '—') + '\nErwartung: ' + (hypothese || '—')
          + '\nNach drei weiteren Läufen wird gemessen, ob es besser wurde; wird es schlechter, nimmt der Hüter die Änderung selbst zurück.');
        return;
      }
      zeile(h.folder, { at: new Date().toISOString(), art: 'verworfen', schluessel: r.schluessel, grund: res.text });
    }
  }
  const v = String(j.vorschlag || '').trim();
  if (v) {
    try {
      fs.mkdirSync(ordner(h.folder), { recursive: true });
      fs.appendFileSync(vorschlagDatei(h.folder), '\n## ' + new Date().toISOString().slice(0, 16).replace('T', ' ') + '\n' + (beobachtung ? 'Beobachtung: ' + beobachtung + '\n' : '') + (hypothese ? 'Hypothese: ' + hypothese + '\n' : '') + 'Vorschlag: ' + v.slice(0, 1200) + '\n', 'utf8');
    } catch { /* */ }
    zeile(h.folder, { at: new Date().toISOString(), art: 'vorschlag', grund: v.slice(0, 300) });
    h.post('📝 Hüter: keine Stellschraube passt, deshalb ein Vorschlag für dich (steht in plan/hueter/vorschlaege.md):\n' + v.slice(0, 600));
  }
}
