// Wer sich die Varianten ausdenkt: der Hüter. Er bekommt die jetzigen Rezepte mit ihren Anweisungen und die konkreten
// Fehlschläge der letzten Prüfläufe und darf bis zu zwei Varianten bauen, jede aus ein bis drei Rezeptdateien (etwa eine
// fehlende Prüfregel beim Prüfer und ein fehlender Schritt beim Umsetzer). Jede Variante braucht eine Ursache aus einem
// Beleg; was die Werkstattprüfung nicht durchlässt, wird abgelehnt und mit Grund festgehalten, und ein Rezept ohne
// Ausgangsstand wird nicht angefasst.
//
// Zwei Wege stehen offen: die ganze Anweisung neu schreiben, oder nur eine zitierte Stelle ersetzen (Bausteinwechsel,
// server/pruefstand/baustein.ts). Der zweite ist der sichere, weil alles Unzitierte stehen bleibt.
//
// Hier liegt auch, was aus dem Vorschlag geworden ist: die letzten Entwürfe und die Ablehnungen. Das ist Zustand des
// Hüters, nicht des Laufs, deshalb gehört es in dieses Modul und nicht in die Laufsteuerung.
import * as werkstatt from '../werkstatt.ts';
import * as diagnose from './diagnose.ts';
import * as versuche from './versuche.ts';
import * as baustein from './baustein.ts';
import * as korb from './korb.ts';
import * as front from './front.ts';
import * as aufgabe from './aufgabe.ts';
import * as hueter from '../hueter.ts';
import type { Ergebnis } from './lauf.ts';
import type { Haupt } from '../main.ts';

export type Entwurf = { at: string; name: string; grund: string; dateien: string[]; art?: string; stellen?: string[] };
export type Kandidat = { entwurf: Entwurf; dateien: Record<string, string> };
// Nur das, was für die Begründung gebraucht wird: der Beleg eines Fehlschlags.
export type Beleg = { variante: string; beleg?: string; fehler?: string };

// Ein Beleg als eine Zeile für den Hüter. Bisher wurde nur der Beleg gezeigt; der enthielt bei einem gescheiterten
// Prüfbefehl bloss «node pruefen.mjs (exit 1)», während die Stufe und die Ursache im Feld «fehler» standen. Der Hüter
// bekam damit genau die nichtssagende Hälfte und riet, welche Anweisung fehlt. Jetzt steht beides da, die Ausgabe des
// Prüfbefehls dahinter.
export function belegText(b: Beleg): string {
  const fehler = String(b.fehler || '').trim();
  const beleg = String(b.beleg || '').trim();
  if (fehler && beleg && beleg !== fehler) return fehler + ' → ' + beleg;
  return fehler || beleg || 'ohne Angabe';
}

// Die beiden Ergebnisse der letzten Anfrage: was angenommen wurde und was warum nicht. Beides gehört in die Anzeige,
// damit «der Hüter hat nichts geschickt» nicht mit «seine Idee wurde abgelehnt» verwechselt wird.
let letzte: Kandidat[] = [];
let abgelehnt: { name: string; grund: string }[] = [];
export function zuletzt(): Kandidat[] { return letzte; }
export function ablehnungen(): { name: string; grund: string }[] { return abgelehnt; }

// Der Hüter entwirft seine Bauvarianten selbst. Er bekommt die jetzigen Rezepte mit ihren Anweisungen und die
// konkreten Fehlschläge der letzten Prüfläufe und darf bis zu zwei Varianten bauen, jede aus ein bis drei
// Rezeptdateien (etwa eine fehlende Prüfregel beim Prüfer und ein fehlender Schritt beim Umsetzer). Damit kommen neue
// Ansätze nicht mehr nur vom Menschen. Jede Variante braucht eine Ursache aus einem Beleg; was die Werkstattprüfung
// nicht durchlässt, fällt still weg, und ein Rezept ohne Ausgangsstand wird nicht angefasst.
export async function kandidaten(h: Haupt, o: { key: string; text: string; bisher: Beleg[]; ergebnisse: Ergebnis[] }): Promise<Kandidat[]> {
  const { key, text, bisher } = o;
  const alt = werkstatt.anweisung(text); if (!alt || alt.length < 160) return [];
  // Die letzten Ergebnisse werden gedeutet: Stufe, Fehlerklasse, Ursache und der Ort, an dem ein Rezept ansetzen kann.
  // Das ist der Unterschied zwischen «der Beleg klingt nach Antwortform» und «die Abnahme scheitert an der Rundung».
  const deutung = diagnose.hinweisFuerHueter(o.ergebnisse || []);
  // Das Archiv der Gleichstände: Fassungen, die genauso oft bestehen und dabei günstiger sind. Der Hüter soll nicht
  // jedes Mal bei null anfangen, sondern sehen, an welcher Stelle eine frühere Variante schon gespart hat.
  const saat = front.saat(key, (k) => { const t = werkstatt.lies(k); return t == null ? undefined : (werkstatt.anweisung(t) || ''); });
  const cx = await h.plannerContext();
  const rollen = cx.roles.map((r) => r.name);
  const rolle = ['rolle-hueter', 'rolle-pruefer', 'rolle-planer'].find((n) => rollen.includes(n)) || rollen[0];
  if (!rolle) return [];
  // Bausteine: alle Rezepte mit Anweisungsblock, je Datei die Rolle und ein Auszug. Mehr passt nicht in eine Anfrage,
  // und der Hüter soll aus dem lesen, was wirklich existiert.
  const bausteine = werkstatt.dateien().filter((d) => !!werkstatt.anweisung(d.text))
    .map((d) => ({ key: d.key, rolle: hueter.rolleVon(d.key), text: d.text, anweisung: werkstatt.anweisung(d.text) || '' }))
    .filter((x) => x.anweisung.length >= 120);
  const system = 'Du bist der Hüter einer Agentenarchitektur (Planer, Umsetzer, Prüfer) und baust für einen Prüfstand '
    + 'eigene Bauvarianten der Rezepte. Du bekommst die jetzigen Rezepte mit ihren Anweisungen, die konkreten '
    + 'Fehlschläge der letzten Prüfläufe und die Aufgaben, an denen gemessen wird. Es sind mehrere Aufgaben von '
    + 'leicht bis sehr schwer; eine Fassung besteht nur, wenn sie alle besteht, und wer eine zusätzliche Aufgabe '
    + 'besteht, hat echten Fortschritt gemacht. Aufgabe: entwirf höchstens zwei '
    + 'Varianten, die genau diese Fehlschläge verhindern. Eine Variante darf ein bis drei Rezeptdateien zugleich '
    + 'ändern, wenn die Änderungen zusammenwirken (zum Beispiel eine Prüfregel beim Prüfer und der dazu passende '
    + 'Schritt beim Umsetzer). Ändere nur, was mit den Belegen zu tun hat; keine neuen Werkzeuge, keine Aufweichung '
    + 'der Regeln, keine längeren Texte als nötig. Der Satz zu Commit und Push muss stehen bleiben, wenn er im '
    + 'Ausgangstext steht. Gib zu jeder Variante in einem Satz die Ursache an. '
    + 'Die Form der Antwort steht nicht zur Debatte: Jedes Rezept hat einen Antwortblock mit Pflichtfeldern und gibt am '
    + 'Ende ein kleines JSON mit diesen Feldern zurück; der eigentliche Inhalt (Plan, Code) gehört in die Dateien. Eine '
    + 'Anweisung, die das Modell auffordert, statt dessen den Plan oder Code als Antwort auszugeben, macht die Rolle '
    + 'unbrauchbar. Ändere nur den Arbeitsteil, nie die Antwortform. Steht im Beleg «Antwort ohne die Pflichtfelder», '
    + '«Zeitgrenze» oder «ohne Aktivität», dann ändere die Ursache (zu viele Schritte, zu großer Umfang) und nicht den '
    + 'Wortlaut der Ausgabe; «antwortet nur mit JSON» ist keine Ursache, wenn das Rezept den Antwortblock schon hat. '
    + 'Platzhalter wie {{ auftrag }}, {{ repo }} oder {{ revision_hinweis }} gehören zum Rezept: sie müssen im neuen '
    + 'Anweisungstext erhalten bleiben, sonst startet goose das Rezept überhaupt nicht. '
    + 'Jeder Fehlschlag ist eingeteilt: welche Stufe ihn verursacht hat und zu welcher Fehlerklasse er gehört. Ziele auf '
    + 'die Fehlerklasse und nicht auf den einzelnen Testfall; eine Änderung, die nur den Beispielwert trifft, ist wertlos. '
    + 'Im Nutzertext steht auch, was im Archiv liegt: Fassungen, die genauso oft bestehen und teils weniger Zeit oder '
    + 'Tokens brauchen. Du darfst eine geänderte Stelle von dort übernehmen (als Bausteinwechsel zitiert) oder sie '
    + 'weiter verbessern; ein Rückschritt in der Zahl der bestandenen Aufgaben ist aber kein Fortschritt. '
    + 'Was in dieser Richtung schon gemessen wurde und gescheitert ist, steht im Nutzertext: formuliere nicht denselben '
    + 'Gedanken neu, sondern probiere eine andere Stelle oder eine andere Ursache. '
    + 'Für eine gezielte Korrektur genügt ein Bausteinwechsel: Statt die ganze Anweisung neu zu schreiben, zitierst du '
    + 'genau die Stelle, die falsch ist, und legst den neuen Wortlaut daneben: {"key":"…","ersetzungen":[{"alt":'
    + '"wörtliches Zitat","neu":"neuer Wortlaut"}]}. Das Zitat muss genau so im Rezept stehen und darf nur einmal '
    + 'vorkommen; höchstens vier Stellen je Datei. Das ist der bessere Weg für einen einzelnen Fehlschlag, weil alles '
    + 'andere unverändert bleibt und keine Regel verloren geht. Der neue Wortlaut darf höchstens doppelt so lang sein '
    + 'wie das Zitat und nie mehr als 1400 Zeichen: die Werkstatt lehnt längere Ersetzungen ab, und dann ist der '
    + 'Vorschlag verloren, obwohl der Gedanke stimmte. Wer mehr Platz braucht, beschreibt eine neue Aufgabe und keine '
    + 'Korrektur. Schreibe die ganze Anweisung nur neu, wenn sich der Aufbau ändert. '
    + 'Antworte ausschließlich mit JSON: {"varianten":[{"name":"kurz","hypothese":"Ursache in einem Satz",'
    + '"dateien":[{"key":"subrecipes/umsetzer","anweisung":"vollständiger neuer Anweisungstext"}]}]} – oder je Datei '
    + 'statt «anweisung» den Bausteinwechsel «ersetzungen». '
    + 'Ohne überzeugende Ursache antworte mit {"varianten":[]}.';
  // Beide Aufgaben, denn ein Lauf muss beide bestehen: was bei der schweren scheitert, ist die Ursache, an der der
  // Hüter ansetzen soll.
  // Mit Herkunft: der Hüter soll auf die Fehlerklasse zielen, die dahintersteht, und nicht auf die Besonderheit der
  // Aufgabe. Eine Änderung, die nur den Testfall trifft, ist wertlos.
  const aufgabentexte = aufgabe.aufgaben().map((a) => '### ' + a.name + '\nHerkunft: ' + a.herkunft + '\n' + a.text.slice(0, 900)).join('\n\n');
  const user = 'Aufgaben des Prüfstands:\n' + aufgabentexte
    + '\n\nSo läuft der Lauf: Der Planer zerlegt die Aufgabe, der Umsetzer setzt Pakete um, der Prüfer urteilt, danach wird zusammengeführt. '
    + 'Geprüft wird am Ende mit node pruefen.mjs; nur dieses Ergebnis zählt.\n\n'
    + 'Deutung der letzten Fehlschläge (Stufe · Klasse — Ursache · Hebel):\n' + (deutung || 'noch keine Messung, die sich deuten lässt')
    + '\n\nRohe Belege der letzten Läufe (Stufe und Ursache; «→» ist die Ausgabe des Prüfbefehls):\n'
    + (bisher.length ? bisher.map((b) => '- [' + b.variante + '] ' + belegText(b)).join('\n') : 'noch keine')
    + '\n\nIn dieser Richtung wurde schon gemessen (neueste zuerst):\n' + (versuche.hinweis(key) || 'noch nichts')
    + '\n\nIm Archiv (besteht genauso oft wie die jetzige Fassung, teils günstiger – Vorlagen zum Weiterbauen):\n'
    + (front.alsText(saat) || 'noch nichts')
    + '\n\nBilanz je Fehlerklasse (Versuche / davon bestanden):\n'
    + (versuche.bilanz().map((b) => '- ' + b.klasse + ': ' + b.versuche + ' / ' + b.erfolge).join('\n') || 'noch keine')
    // Was echte Läufe an Fehlern melden, aber noch keine Stufe auf der Leiter hat: der Hüter soll es kennen, damit er
    // nicht nur auf das zielt, was gerade gemessen wird, sondern auch auf das, was in der Arbeit wirklich passiert.
    + '\n\nAus echter Arbeit vorgemerkt (noch keine Stufe auf der Leiter):\n'
    + (korb.vorschlaege(8).filter((v) => v.klasse).map((v) => '- ' + v.klasse + (v.projekt ? ' · ' + v.projekt : '') + ': ' + (v.begruendung || '')).join('\n') || 'noch nichts')
    + '\n\nJetzige Rezepte (Schlüssel · Rolle):\n' + bausteine.map((x) => '- ' + x.key + ' · ' + (x.rolle || 'ohne Rolle')).join('\n')
    + '\n\nAnweisungen:\n' + bausteine.map((x) => '### ' + x.key + '\n' + x.anweisung.slice(0, 1800)).join('\n\n');
  let roh = '';
  // Was schiefging, wird ab jetzt mitgeschrieben. Bisher fiel ein unbrauchbarer Vorschlag still weg, und in der
  // Anzeige stand dann nur «wartet» – es sah aus, als habe der Hüter nichts versucht, statt dass die Werkstattprüfung
  // seine Idee abgelehnt hätte. Ohne diesen Grund kann niemand nachjustieren, weder Mensch noch Hüter.
  const weg: { name: string; grund: string }[] = [];
  try { roh = await h.plannerChat(cx.key, rolle, [{ role: 'system', content: system }, { role: 'user', content: user }]); }
  catch (e: any) { weg.push({ name: 'Anfrage', grund: 'Die Anfrage an den Hüter ist gescheitert: ' + String(e?.message || e).slice(0, 160) }); abgelehnt = weg; return []; }
  const j = (() => { const t = String(roh || '').replace(/```(?:json)?/gi, ''); const a = t.indexOf('{'); const b = t.lastIndexOf('}'); if (a < 0 || b <= a) return null; try { return JSON.parse(t.slice(a, b + 1)); } catch { return null; } })();
  if (!j) { weg.push({ name: 'Antwort', grund: 'Die Antwort des Hüters war kein auswertbares JSON' }); abgelehnt = weg; return []; }
  const liste = Array.isArray(j?.varianten) ? j.varianten : [];
  if (!liste.length) weg.push({ name: 'Antwort', grund: 'Der Hüter hat keine Variante vorgeschlagen ({"varianten":[]})' });
  const out: Kandidat[] = [];
  for (const v of liste.slice(0, 2)) {
    const name = String(v?.name || 'Entwurf ' + (out.length + 1)).slice(0, 60);
    const grund = String(v?.hypothese || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    const rohe = Array.isArray(v?.dateien) ? v.dateien : [];
    const dateien: Record<string, string> = {};
    const stellen: string[] = [];
    let art = '';
    for (const d of rohe.slice(0, 3)) {
      const r = dateiAus(bausteine, d);
      if (!r.ok) { weg.push({ name, grund: r.grund || 'unbrauchbar' }); continue; }
      dateien[r.key] = r.text;
      if (r.stellen?.length) stellen.push(...r.stellen.map((s) => r.key + ': ' + s));
      if (r.art) art = art && art !== r.art ? 'gemischt' : r.art;
    }
    if (!Object.keys(dateien).length) continue;
    // Ein wortgleicher Fehlversuch wird nicht noch einmal gemessen: ein Lauf kostet Stunden, ein Textvergleich nichts.
    if (versuche.schonVersucht(dateien)) { weg.push({ name, grund: 'genau diese Änderung wurde schon gemessen' }); continue; }
    if (!out.some((x) => JSON.stringify(x.dateien) === JSON.stringify(dateien))) {
      out.push({ entwurf: { at: new Date().toISOString(), name, grund, dateien: Object.keys(dateien), ...(art ? { art } : {}), ...(stellen.length ? { stellen: stellen.slice(0, 6) } : {}) }, dateien });
    }
  }
  abgelehnt = weg;
  return out;
}

// Eine Datei eines Hütervorschlags: entweder die ganze Anweisung neu, oder nur eine zitierte Stelle. Der zweite Weg
// ist der sichere: alles, was nicht zitiert wurde, bleibt Zeichen für Zeichen stehen, samt Platzhaltern und Regeln,
// die mit dem Fehlschlag nichts zu tun haben. Geprüft wird am Ende in beiden Fällen gleich (werkstatt.pruefenText).
function dateiAus(bausteine: { key: string; text: string; anweisung: string }[], d: any): { ok: boolean; key: string; text: string; art?: string; stellen?: string[]; grund?: string } {
  const key = String(d?.key || '').replace(/\.ya?ml$/i, '');
  const quelle = bausteine.find((x) => x.key === key);
  if (!quelle) return { ok: false, key, text: '', grund: 'diese Rezeptdatei kennt der Prüfstand nicht: ' + (key || 'ohne Schlüssel') };
  const ganz = String(d?.anweisung || '').replace(/\r\n/g, '\n').trim();
  let anweisung = ganz; let art = 'fassung'; let stellen: string[] | undefined;
  if (!ganz) {
    const roh = Array.isArray(d?.ersetzungen) ? d.ersetzungen : [];
    if (!roh.length) return { ok: false, key, text: '', grund: key + ': weder «anweisung» noch «ersetzungen» genannt' };
    const e = baustein.ersetze(quelle.anweisung, roh);
    if (!e.ok) return { ok: false, key, text: '', grund: key + ': ' + e.grund };
    anweisung = e.text; art = 'baustein'; stellen = e.stellen;
  }
  if (anweisung.length < 120 || anweisung.length > 8000) return { ok: false, key, text: '', grund: key + ': die Anweisung hat eine unbrauchbare Länge (' + anweisung.length + ' Zeichen)' };
  if (anweisung === quelle.anweisung) return { ok: false, key, text: '', grund: key + ': der Text ist unverändert' };
  if (anweisung.length > quelle.anweisung.length * 1.6) return { ok: false, key, text: '', grund: key + ': der neue Text ist mehr als 60 % länger als der alte' };
  const neu = werkstatt.setzeAnweisung(quelle.text, anweisung);
  const p = werkstatt.pruefenText(quelle.text, neu);
  if (!p.ok) return { ok: false, key, text: '', grund: key + ': ' + (p.grund || 'die Werkstattprüfung hat den Text abgelehnt') };
  return { ok: true, key, text: neu, art, ...(stellen ? { stellen } : {}) };
}

