// Prüfstand: derselbe Auftrag, mehrere Rezeptfassungen, ein Vergleich. Rezepte gelten für alle Projekte; deshalb gibt
// es genau einen Prüfstand, der unabhängig von einem einzelnen Projekt im Leerlauf läuft. Er spielt immer wieder
// dieselbe kleine Aufgabe durch die ganze Architektur, einmal mit dem jetzigen Rezept und einmal mit Vorschlägen des
// Hüters oder Varianten aus der Ablage. Wer die Aufgabe besteht, hat unter gleichen Bedingungen gewonnen; erst dann
// wird aus einem Vorschlag eine Fassung. Damit ist eine Änderung nicht mehr Geschmack, sondern ein gemessenes Ergebnis.
import fs from 'node:fs';
import path from 'node:path';
import * as werkstatt from '../werkstatt.ts';
import * as leiter from '../leiter.ts';
import * as aufgabe from './aufgabe.ts';
import * as diagnose from './diagnose.ts';
import * as versuche from './versuche.ts';
import * as aufwand from './aufwand.ts';
import * as korb from './korb.ts';
import * as ausFall from './ausFall.ts';
import * as bau from './bau.ts';
import * as ablage from './ablage.ts';
import * as offen from './offen.ts';
import * as rueckprobe from './rueckprobe.ts';
import { daten } from './pfade.ts';
import { spiele, mittel, bestanden, type Ergebnis, type Variante } from './lauf.ts';
import * as streuung from './streuung.ts';
import * as hueter from '../hueter.ts';
import { runs } from '../laeufer/zustand.ts';
import type { Haupt } from '../main.ts';

const standDatei = () => path.join(daten(), 'stand.json');
const laeufeDatei = () => path.join(daten(), 'laeufe.jsonl');
const belegeDatei = () => path.join(daten(), 'belege.jsonl');

export type Beleg = { at: string; variante: string; ok: boolean; beleg?: string; fehler?: string };
// Ein Entwurf des Hüters: eine eigene Bauvariante aus mehreren Rezeptdateien, mit Ursache und Erwartung. Er wird
// festgehalten, damit man auch die Verlierer sieht; erst ein bestandener Prüflauf macht daraus eine Fassung.
export type Entwurf = { at: string; name: string; grund: string; dateien: string[] };
export type Stand = { an: boolean; laeuft: boolean; seit?: string; schritt?: string; letzterLauf?: string; key?: string; ergebnisse: Ergebnis[]; gewaehlt?: string; hinweis?: string; belege: Beleg[]; entwuerfe?: Entwurf[] };
const leer = (): Stand => ({ an: true, laeuft: false, ergebnisse: [], belege: [] });
let laeuftJetzt = false;
let bautJetzt = false;

function lies(f: string): any { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; } }
function schreib(f: string, o: any) { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(o, null, 2) + '\n', 'utf8'); } catch { /* Einstellung bleibt */ } }
function anhaengen(f: string, z: any) { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.appendFileSync(f, JSON.stringify(z) + '\n', 'utf8'); } catch { /* Protokoll verloren */ } }

export function stand(): Stand {
  const j = lies(standDatei()); const s: Stand = { ...leer(), ...(j && typeof j === 'object' ? j : {}) };
  s.ergebnisse = Array.isArray(j?.ergebnisse) ? j.ergebnisse : [];
  s.laeuft = laeuftJetzt;
  const b = j?.belege; s.belege = Array.isArray(b) ? b.slice(-12) : [];
  s.an = j?.an !== false;
  return s;
}

// Die jüngsten Belege, neueste zuerst: der konkrete Fehler, an dem sich eine Änderung begründen muss.
export function belege(hoechstens = 12): Beleg[] {
  let roh = ''; try { roh = fs.readFileSync(belegeDatei(), 'utf8'); } catch { return []; }
  return roh.split(/\r?\n/).filter(Boolean).slice(-hoechstens).reverse()
    .map((l) => { try { return JSON.parse(l) as Beleg; } catch { return null; } }).filter(Boolean) as Beleg[];
}

export function setAn(an: boolean) {
  const s = stand(); schreib(standDatei(), { ...s, an: !!an });
}

// Welche Rezeptdatei antritt: die der schwächsten Rolle im echten Betrieb, über alle Projekte zusammengezählt. Der
// Umsetzer ist die Rolle mit den meisten Versuchen und damit der beste Ort für eine messbare Verbesserung.
export function zielRezept(h: Haupt): string {
  try {
    const keys = werkstatt.dateien().map((d) => d.key);
    const es: leiter.Eintrag[] = [];
    for (const p of h.db.projects()) { try { es.push(...leiter.lies(p.folder)); } catch { /* Projekt ohne Messung */ } }
    const rollen = leiter.summe(es).zeilen.filter((z) => z.versuche >= 2);
    const schlecht = [...rollen].sort((a, b) => a.quote - b.quote)[0];
    if (schlecht) {
      const passend = keys.find((k) => {
        const t = werkstatt.lies(k) || '';
        const m = (/^\s*goose_model:\s*["']?([\w.\-\/]+)/m.exec(t) || [])[1] || '';
        return m.replace(/^rolle-/, '') === schlecht.rolle && !!werkstatt.anweisung(t);
      });
      if (passend) return passend;
    }
    return keys.find((k) => /umsetzer/.test(k)) || keys.find((k) => /standard|quick_fix/.test(k)) || keys[0] || 'subrecipes/umsetzer';
  } catch { return 'subrecipes/umsetzer'; }
}

// Der Hüter entwirft seine Bauvarianten selbst. Er bekommt die jetzigen Rezepte mit ihren Anweisungen und die
// konkreten Fehlschläge der letzten Prüfläufe und darf bis zu zwei Varianten bauen, jede aus ein bis drei
// Rezeptdateien (etwa eine fehlende Prüfregel beim Prüfer und ein fehlender Schritt beim Umsetzer). Damit kommen neue
// Ansätze nicht mehr nur vom Menschen. Jede Variante braucht eine Ursache aus einem Beleg; was die Werkstattprüfung
// nicht durchlässt, fällt still weg, und ein Rezept ohne Ausgangsstand wird nicht angefasst.
async function kandidaten(h: Haupt, key: string, text: string, bisher: Beleg[]): Promise<{ entwurf: Entwurf; dateien: Record<string, string> }[]> {
  const alt = werkstatt.anweisung(text); if (!alt || alt.length < 160) return [];
  // Die letzten Ergebnisse werden gedeutet: Stufe, Fehlerklasse, Ursache und der Ort, an dem ein Rezept ansetzen kann.
  // Das ist der Unterschied zwischen «der Beleg klingt nach Antwortform» und «die Abnahme scheitert an der Rundung».
  const deutung = diagnose.hinweisFuerHueter(stand().ergebnisse || []);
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
    + 'Was in dieser Richtung schon gemessen wurde und gescheitert ist, steht im Nutzertext: formuliere nicht denselben '
    + 'Gedanken neu, sondern probiere eine andere Stelle oder eine andere Ursache. '
    + 'Antworte ausschließlich mit JSON: {"varianten":[{"name":"kurz","hypothese":"Ursache in einem Satz",'
    + '"dateien":[{"key":"subrecipes/umsetzer","anweisung":"vollständiger neuer Anweisungstext"}]}]}. '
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
    + '\n\nRohe Belege der letzten Läufe:\n' + (bisher.length ? bisher.map((b) => '- [' + b.variante + '] ' + (b.beleg || b.fehler || 'ohne Angabe')).join('\n') : 'noch keine')
    + '\n\nIn dieser Richtung wurde schon gemessen (neueste zuerst):\n' + (versuche.hinweis(key) || 'noch nichts')
    + '\n\nBilanz je Fehlerklasse (Versuche / davon bestanden):\n'
    + (versuche.bilanz().map((b) => '- ' + b.klasse + ': ' + b.versuche + ' / ' + b.erfolge).join('\n') || 'noch keine')
    // Was echte Läufe an Fehlern melden, aber noch keine Stufe auf der Leiter hat: der Hüter soll es kennen, damit er
    // nicht nur auf das zielt, was gerade gemessen wird, sondern auch auf das, was in der Arbeit wirklich passiert.
    + '\n\nAus echter Arbeit vorgemerkt (noch keine Stufe auf der Leiter):\n'
    + (korb.vorschlaege(8).filter((v) => v.klasse).map((v) => '- ' + v.klasse + (v.projekt ? ' · ' + v.projekt : '') + ': ' + (v.begruendung || '')).join('\n') || 'noch nichts')
    + '\n\nJetzige Rezepte (Schlüssel · Rolle):\n' + bausteine.map((x) => '- ' + x.key + ' · ' + (x.rolle || 'ohne Rolle')).join('\n')
    + '\n\nAnweisungen:\n' + bausteine.map((x) => '### ' + x.key + '\n' + x.anweisung.slice(0, 1800)).join('\n\n');
  let roh = '';
  try { roh = await h.plannerChat(cx.key, rolle, [{ role: 'system', content: system }, { role: 'user', content: user }]); } catch { return []; }
  const j = (() => { const t = String(roh || '').replace(/```(?:json)?/gi, ''); const a = t.indexOf('{'); const b = t.lastIndexOf('}'); if (a < 0 || b <= a) return null; try { return JSON.parse(t.slice(a, b + 1)); } catch { return null; } })();
  const liste = Array.isArray(j?.varianten) ? j.varianten : [];
  const out: { entwurf: Entwurf; dateien: Record<string, string> }[] = [];
  for (const v of liste.slice(0, 2)) {
    const name = String(v?.name || 'Entwurf ' + (out.length + 1)).slice(0, 60);
    const grund = String(v?.hypothese || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    const rohe = Array.isArray(v?.dateien) ? v.dateien : [];
    const dateien: Record<string, string> = {};
    for (const d of rohe.slice(0, 3)) {
      const k = String(d?.key || '').replace(/\.ya?ml$/i, '');
      const quelle = bausteine.find((x) => x.key === k);
      const anweisung = String(d?.anweisung || '').replace(/\r\n/g, '\n').trim();
      if (!quelle || !anweisung) continue;
      if (anweisung.length < 120 || anweisung.length > 8000 || anweisung === quelle.anweisung) continue;
      if (anweisung.length > quelle.anweisung.length * 1.6) continue;
      const neu = werkstatt.setzeAnweisung(quelle.text, anweisung);
      if (!werkstatt.pruefenText(quelle.text, neu).ok) continue;
      dateien[k] = neu;
    }
    if (!Object.keys(dateien).length) continue;
    // Ein wortgleicher Fehlversuch wird nicht noch einmal gemessen: ein Lauf kostet Stunden, ein Textvergleich nichts.
    if (versuche.schonVersucht(dateien)) continue;
    if (!out.some((x) => JSON.stringify(x.dateien) === JSON.stringify(dateien))) {
      out.push({ entwurf: { at: new Date().toISOString(), name, grund, dateien: Object.keys(dateien) }, dateien });
    }
  }
  return out;
}

// Welche Aufgaben in jedem Lauf gespielt werden, für die Anzeige. «quelle» sagt, ob die Stufe im Code steht (fester
// Maßstab) oder als JSON im Korb liegt (gewachsen, ohne Codeänderung).
export function aufgabenListe() {
  const fest = new Set(aufgabe.feste().map((a) => a.id));
  return aufgabe.aufgaben().map((a) => ({
    id: a.id, name: a.name, kurz: a.kurz, herkunft: a.herkunft, klasse: a.klasse || '',
    quelle: fest.has(a.id) ? 'fest' : 'datei', beweis: fest.has(a.id) ? true : !!a.beweis,
  }));
}

// ---------- Aufgabenkorb: die Leiter wächst aus echter Arbeit ----------
// Vorschläge sammeln sich von selbst, sobald ein Vorhaben an einer Eskalation scheitert (server/pruefstand/ausFall.ts).
// Aus einem Vorschlag entsteht auf Knopfdruck ein Entwurf; gespielt wird er erst, wenn ein Mensch Aufgabe, Hüllen und
// Prüfdatei geschrieben und «entwurf» entfernt hat. Ein kaputter Eintrag hält nie einen Lauf an, er wird genannt.
export function korbStand() {
  const k = korb.laden();
  return {
    aufgaben: aufgabenListe(), entwuerfe: k.entwuerfe, abgelehnt: k.abgelehnt,
    vorschlaege: korb.vorschlaege(20), ordner: korb.pfad(),
    // Was noch keine Stufe hat und was der letzte Bauversuch ergeben hat: der Mensch soll sehen, woran die Leiter
    // gerade wächst und warum eine Aufgabe nicht durch die Gegenprobe kam.
    offen: bau.offene().map((o) => ({ klasse: o.klasse, anzahl: o.anzahl })),
    versuche: bau.versuche(6),
  };
}

// Eine neue Stufe bauen – von Hand (Werkstatt) oder im Leerlauf. Der Vorgang endet immer mit einer Antwort; ein
// Fehlschlag wird vermerkt, damit derselbe Versuch nicht im nächsten Leerlauf wiederholt wird.
export function neueAufgabe(h: Haupt, o?: { klasse?: string }) { return bau.baue(h, o); }

export function entwurfAusVorschlag(at: string): { ok: boolean; text: string; datei?: string } {
  const v = korb.vorschlaege(200).find((x) => String(x.at || '') === String(at || ''));
  if (!v) return { ok: false, text: 'Diesen Vorschlag gibt es nicht mehr.' };
  return korb.entwurfAnlegen(ausFall.slugFuer(v), v);
}

export function entwurfWeg(slug: string): { ok: boolean; text: string } { return korb.entwurfEntfernen(slug); }

// Was gerade unter Bewährung steht: eine im Prüfstand gewonnene Fassung gilt erst als Fortschritt, wenn sie sich in
// echter Arbeit hält. Die Anzeige nennt beides nebeneinander, damit ein Prüfstandssieg nicht mit Fortschritt
// verwechselt wird.
export function bewaehrung() { return hueter.bewaehrung(); }

// Die zuletzt vom Hüter entworfenen Varianten (mit ihrem vollen Text), damit der Lauf sie spielen kann und die
// Anzeige zeigt, was er sich ausgedacht hat – auch die Verlierer.
let letzteEntwuerfe: { entwurf: Entwurf; dateien: Record<string, string> }[] = [];
export function entwuerfe(): Entwurf[] {
  return letzteEntwuerfe.length ? letzteEntwuerfe.map((x) => x.entwurf) : (stand().entwuerfe || []);
}

// Varianten aus der Ablage: ganze Rezeptsätze, die dort abgelegt wurden. Sie treten immer mit an, auch wenn der
// Hüter gerade nichts vorschlägt. Was die Werkstattprüfung nicht durchlässt, leer ist oder den Rahmen sprengt,
// fällt still weg – ein unbrauchbares Angebot darf den Lauf nicht aufhalten.
function ablageVarianten(hoechstens = 3): { varianten: Variante[]; abgelehnt: string[] } {
  const out: Variante[] = []; const abgelehnt: string[] = [];
  for (const e of ablage.liste()) {
    if (out.length >= hoechstens) { abgelehnt.push(e.name + ': höchstens ' + hoechstens + ' Ablagevarianten je Lauf'); break; }
    const inhalt = ablage.lesen(e.slug);
    if (!inhalt || !Object.keys(inhalt.dateien).length) { abgelehnt.push(e.name + ': leer'); continue; }
    let grund = '';
    for (const [rel, text] of Object.entries(inhalt.dateien)) {
      if (!/\.ya?ml$/i.test(rel)) continue;
      const alt = werkstatt.lies(rel.replace(/\.ya?ml$/i, ''));
      if (alt == null) continue; // neue Datei: im Sandkasten erlaubt, übernommen wird sie nicht
      const p = werkstatt.pruefenText(alt, text);
      if (!p.ok) { grund = rel + ': ' + (p.grund || 'unzulässig'); break; }
    }
    if (grund) { abgelehnt.push(e.name + ' — ' + grund); continue; }
    out.push({ slug: 'a' + (out.length + 1), name: inhalt.name, herkunft: 'ablage', dateien: inhalt.dateien });
  }
  return { varianten: out, abgelehnt };
}

// Um wie viele Zeichen eine Variante die betroffenen Rezepte kürzer macht, sonst 0. Das ist der Maßstab für einen
// Gleichstand: gleich gut, aber deutlich knapper ist ein Zwischenschritt, den die Messung selbst nicht sehen kann.
// «Deutlich» heißt mindestens ein Zehntel – eine kürzere Formulierung ohne Verlust, nicht bloß ein anderes Wort.
function kuerzer(v: Variante): number {
  let alt = 0, neu = 0;
  for (const [rel, text] of Object.entries(v.dateien || {})) {
    const key = rel.replace(/\.ya?ml$/i, '');
    const a = werkstatt.lies(key);
    if (a == null) return 0; // neue Datei: nicht vergleichbar
    alt += a.length; neu += text.length;
  }
  if (!alt || neu > alt * 0.9) return 0;
  return alt - neu;
}

// Einen gewinnenden Rezeptsatz in die Werkstatt übernehmen: Rezepte werden zu Fassungen. Werkzeugdateien und neue
// Dateien bleiben draußen, weil die Werkstatt nur Rezepte verwaltet und der Prüfstand kein Programm ersetzt.
function uebernehmeSatz(v: Variante, grund: string): { uebernommen: string[]; abgelehnt: string[]; fassungen: { key: string; von?: number; nach: number }[] } {
  const uebernommen: string[] = []; const abgelehnt: string[] = []; const fassungen: { key: string; von?: number; nach: number }[] = [];
  for (const [rel, text] of Object.entries(v.dateien)) {
    if (!/\.ya?ml$/i.test(rel)) { abgelehnt.push(rel + ' (kein Rezept)'); continue; }
    const key = rel.replace(/\.ya?ml$/i, '');
    if (!werkstatt.lies(key)) { abgelehnt.push(rel + ' (neu)'); continue; }
    const w = werkstatt.schreiben(key, text, { grund, art: 'pruefstand' });
    if (w.ok) { uebernommen.push(key + ' Fassung ' + w.nach); fassungen.push({ key, von: w.von == null ? undefined : Number(w.von), nach: Number(w.nach) }); }
    else if (/unveraendert/i.test(String(w.grund || ''))) continue;
    else abgelehnt.push(key + ': ' + (w.grund || 'nicht übernehmbar'));
  }
  return { uebernommen, abgelehnt, fassungen };
}

// Ein Durchlauf: jetzige Fassung gegen die Kandidaten, nacheinander und unter gleichen Bedingungen.
async function durchlauf(h: Haupt, key: string, automatisch: boolean) {
  const s0 = stand();
  const setze = (x: Partial<Stand>) => { const s = { ...stand(), ...x }; schreib(standDatei(), s); };
  laeuftJetzt = true;
  try {
    const meta = werkstatt.oeffnen(h.templatePath());
    const text = werkstatt.lies(key);
    if (text == null) { setze({ laeuft: false, letzterLauf: new Date().toISOString(), hinweis: 'Die Rezeptdatei ' + key + ' gibt es nicht' }); return; }
    const quelle = werkstatt.rezeptordnerVon();
    const bisher = belege(8);
    // Ein voriger Lauf brach ab, weil wieder Arbeit kam. Dann wird nicht neu überlegt, sondern derselbe Entwurfssatz
    // von vorne gemessen: eine angefangene Messung wird nicht verworfen, und der Hüter muss nicht jede Runde neue
    // Vorschläge machen, von denen keiner je zu Ende geprüft wurde.
    const gemerkt = offen.lies(key);
    const notizVorher = gemerkt ? 'Der letzte Lauf brach ab (Anlauf ' + (gemerkt.male + 1) + '); seine Entwürfe werden noch einmal gemessen.' : '';
    setze({ laeuft: true, seit: new Date().toISOString(), schritt: gemerkt ? 'Misst die gemerkten Entwürfe noch einmal' : 'Der Hüter überlegt Varianten', key, hinweis: notizVorher, entwuerfe: stand().entwuerfe || [] });
    const kand = gemerkt
      ? gemerkt.entwuerfe.map((e) => ({ entwurf: { at: gemerkt.at, name: e.name, grund: e.grund, dateien: Object.keys(e.dateien) }, dateien: e.dateien }))
      : (automatisch || s0.an ? await kandidaten(h, key, text, bisher) : []);
    letzteEntwuerfe = kand;
    // Die Entwürfe kommen in den Stand: so bleiben sie nach einem Neustart sichtbar, auch die Verlierer.
    setze({ entwuerfe: kand.map((k) => k.entwurf) });
    const eigen = ablageVarianten(3);
    const jetzige: Variante = { slug: 'ist', name: 'Jetzige Fassung', herkunft: 'jetzt', key, dateien: {} };
    // Jede Variante des Hüters ist ein kleiner Rezeptsatz: eine bis drei Dateien, die zusammen wirken sollen.
    const vomHueter: Variante[] = kand.map((k, i) => ({
      slug: 'v' + (i + 1), name: k.entwurf.name, herkunft: 'hueter' as const, key,
      dateien: Object.fromEntries(Object.entries(k.dateien).map(([kk, t]) => [kk + '.yaml', t])),
    }));
    const varianten: Variante[] = [jetzige, ...vomHueter, ...eigen.varianten];
    // Rückprobe: wenn eine Übernahme im letzten Lauf passiert ist, tritt der Vorgänger an.
    const probe = rueckprobe.lies();
    const rueck = probe ? rueckprobe.variant(probe) : null;
    if (probe && !rueck) rueckprobe.loesche(); // der Stand hat sich weiterbewegt, die Probe ist erledigt
    if (rueck) varianten.push(rueck);
    const notiz = eigen.abgelehnt.length ? 'Ablage: ' + eigen.abgelehnt.join(' · ') : '';
    const laufId = new Date().toISOString().replace(/[:.]/g, '-');
    const ergebnisse: Ergebnis[] = [];
    // Alle Messungen je Fassung, damit eine Nachmessung das Ergebnis mitteln kann statt es zu überschreiben.
    const messungen = new Map<string, Ergebnis[]>();
    // Der Lauf ist Gast: sobald wieder ein Vorhaben oder Chat arbeitet, macht er beim nächsten Schritt Platz. Seine
    // Entwürfe gehen dabei nicht verloren: sie werden gemerkt und beim nächsten Leerlauf von vorne gemessen.
    const abbruch = () => {
      offen.merke(key, kand.map((k) => ({ name: k.entwurf.name, grund: k.entwurf.grund, dateien: k.dateien })), (gemerkt?.male || 0) + 1);
      const ende = automatisch ? 'Abgebrochen, weil wieder Arbeit da ist' : 'Abgebrochen, weil ein Vorhabenlauf dazwischenkam';
      const dazu = kand.length ? ' · Entwürfe für den nächsten Leerlauf gemerkt' : '';
      const s = { ...stand(), laeuft: false, schritt: '', ergebnisse, gewaehlt: ende + dazu, key,
        hinweis: automatisch ? 'Der Prüfstand hat Platz gemacht und misst beim nächsten Leerlauf weiter.' : 'Von Hand gestartete Läufe machen Vorhabenläufen und Einschätzungen Platz, nicht aber einem Chat.' };
      schreib(standDatei(), s);
      anhaengen(laeufeDatei(), { at: new Date().toISOString(), key, quelle: meta.basis, automatisch, abgebrochen: true, ergebnisse, gewaehlt: ende + dazu });
    };
    // Eine Messung, die auch als Nachmessung laufen kann. null heißt: unterbrochen, der Lauf endet hier.
    const messe = async (v: Variante, runde: number): Promise<Ergebnis | null> => {
      setze({ schritt: 'Spielt «' + v.name + '» durch die Architektur' + (runde > 1 ? ' (Nachmessung ' + runde + ')' : '') });
      const ordner = path.join(daten(), 'laeufe', laufId, v.slug + (runde > 1 ? '-w' + runde : ''));
      const r = await spiele(h, v, ordner, quelle, () => !arbeitFremd(h, automatisch));
      if (r.abgebrochen) return null;
      const bisherHier = messungen.get(v.slug) || [];
      bisherHier.push(r); messungen.set(v.slug, bisherHier);
      anhaengen(belegeDatei(), { at: new Date().toISOString(), variante: v.name, ok: r.ok, beleg: r.beleg, fehler: r.fehler });
      return r;
    };
    for (const v of varianten) {
      const r = await messe(v, 1);
      if (!r) { abbruch(); return; }
      ergebnisse.push(r);
    }
    // Verdacht: ein Kandidat besteht in der ersten Messung mehr Aufgaben als die jetzige Fassung. Nur dann wird
    // nachgemessen. Ein Punktevorsprung allein ist kein Verdacht: die Punkte schwanken mit jedem Versuch, und genau
    // daraus sind in einer Nacht fünf Siege geworden, die keiner war.
    const stellung = (a: Ergebnis, b: Ergebnis) => bestanden(b) - bestanden(a) || b.punkte - a.punkte;
    const istErst = ergebnisse.find((r) => r.slug === 'ist');
    const kandidatErst = ergebnisse.filter((r) => r.slug !== 'ist').sort((a, b) => stellung(a, b))[0];
    const verdacht = !!istErst && !!kandidatErst && bestanden(kandidatErst) > bestanden(istErst);
    // Das Urteil entsteht aus den Einzelmessungen (server/pruefstand/streuung.ts), nicht aus dem Mittelwert: erst
    // zählt, wie oft eine Aufgabe in mehreren Durchgängen bestand, und ein Rückfall wiegt schwerer als ein Vorsprung.
    // Reicht der Vorsprung nach drei Durchgängen nicht, kommen zwei weitere dazu – nur dann, nicht bei jedem Lauf.
    let befund: { slug: string; art: string; grund: string; vorsprung: number } | null = null;
    if (verdacht && kandidatErst) {
      const gegen = varianten.find((x) => x.slug === kandidatErst.slug)!;
      const runde = async (n: number) => {
        for (const x of [jetzige, gegen]) { const r = await messe(x, n); if (!r) return false; }
        return true;
      };
      const fasse = (x: Variante) => {
        const zusammen = mittel(messungen.get(x.slug) || []);
        const i = ergebnisse.findIndex((y) => y.slug === x.slug);
        if (i >= 0) ergebnisse[i] = zusammen;
      };
      for (const n of [2, 3]) if (!(await runde(n))) { abbruch(); return; }
      let u = streuung.urteil(messungen.get('ist') || [], messungen.get(gegen.slug) || []);
      if (u.art === 'nachmessen') {
        for (const n of [4, 5]) if (!(await runde(n))) { abbruch(); return; }
        u = streuung.urteil(messungen.get('ist') || [], messungen.get(gegen.slug) || []);
      }
      fasse(jetzige); fasse(gegen);
      befund = { slug: gegen.slug, art: u.art, grund: u.grund, vorsprung: u.vorsprung };
    }
    // Auswahl: übernommen wird nur, was das Urteil als häufiger bestanden ausweist. Ein Gleichstand zählt
    // zusätzlich, wenn die Fassung dabei deutlich kürzer wird: kürzere Anweisungen sind der eine Fortschritt, den
    // diese Messung nicht sehen kann, und ohne solche Zwischenschritte kann sich nichts aufbauen.
    const ist = ergebnisse.find((r) => r.slug === 'ist');
    let wahl: Variante | null = null;
    let grund: string | null = null;
    if (befund && befund.art === 'uebernehmen') {
      const v = varianten.find((x) => x.slug === befund!.slug);
      if (v) { wahl = v; grund = 'Prüfstand: «' + v.name + '» besteht häufiger: ' + befund.grund; }
    }
    if (!wahl && ist && ist.ok) {
      const gleich = ergebnisse.filter((r) => r.slug !== 'ist' && r.slug !== 'rueck' && r.ok && r.punkte >= (ist.punkte || 0))
        .sort((a, b) => b.punkte - a.punkte)[0];
      if (gleich) {
        const kandidat = varianten.find((x) => x.slug === gleich.slug)!;
        const ersparnis = kuerzer(kandidat);
        if (ersparnis) { wahl = kandidat; grund = 'Prüfstand: «' + kandidat.name + '» ist gleich gut und ' + ersparnis + ' Zeichen kürzer'; }
      }
      // Zweite Achse: gleiche Trefferlage, aber deutlich weniger Tokens und Zeit. Ohne diesen Schritt bliebe eine
      // sparsame Fassung ewig liegen, weil die Trefferquote allein gleich aussieht. Der Aufwand war bisher nur ein
      // Veto gegen teure Fassungen; hier wird er zum Grund für eine Übernahme.
      if (!wahl) {
        const sparend = ergebnisse
          .filter((r) => r.slug !== 'ist' && r.slug !== 'rueck' && r.ok && bestanden(r) >= bestanden(ist))
          .map((r) => ({ r, s: aufwand.sparsamer(aufwand.aus(ist), aufwand.aus(r)) }))
          .filter((x) => x.s.sparsam)
          .sort((a, b) => (a.s.faktor || 9) - (b.s.faktor || 9))[0];
        if (sparend) {
          const v = varianten.find((x) => x.slug === sparend.r.slug);
          if (v) { wahl = v; grund = 'Prüfstand: «' + v.name + '» besteht genauso oft und ' + sparend.s.grund; }
        }
      }
    }
    let gewaehlt = 'Jetzige Fassung bleibt';
    // Zuerst die Rückprobe: schlägt der Vorgänger die übernommene Fassung, wird die Übernahme zurückgenommen. Damit
    // wird ein Glückstreffer spätestens einen Leerlauf später sichtbar, statt sich als Fortschritt festzusetzen.
    if (rueck && befund && befund.slug === rueck.slug) {
      if (befund.art === 'uebernehmen') {
        const u = rueckprobe.zuruecknehmen(probe!, befund.grund);
        gewaehlt = 'Rückprobe: «' + probe!.name + '» zurückgenommen (jetzt Fassung ' + (u?.nach ?? '?') + '), weil der Vorgänger ' + befund.grund;
      } else {
        gewaehlt = 'Rückprobe bestanden: «' + probe!.name + '» hält sich gegen ihren Vorgänger' + (befund.grund ? ' — ' + befund.grund : '');
      }
      rueckprobe.loesche();
      befund = null; // in diesem Lauf ist die Probe entschieden, ein weiterer Sieg zählt nicht
    } else if (probe && !rueck) {
      rueckprobe.loesche(); // der Stand hat sich weiterbewegt, die Probe ist erledigt
    }
    if (befund && !wahl) gewaehlt += ' — ' + befund.grund;
    if (wahl && grund) {
      const v = wahl;
      // Ein gewonnener Satz wird Datei für Datei zur Fassung, gleich ob er vom Hüter oder aus der Ablage kommt: der
      // Hüter ändert oft ein anderes Rezept als das gemessene, und eine Prüfregel ohne den passenden Schritt beim
      // Umsetzer bleibt wirkungslos. Nur eine Datei zu übernehmen hiesse, den halben Vorschlag zu nehmen.
      const u = uebernehmeSatz(v, grund);
      // Ein Prüfstandssieg ist ein Verdacht, kein Beweis: Die Fassung kommt in Bewährung und wird nach drei echten
      // Läufen gegen die echte Erfolgsquote ihrer Rolle nachgemessen. Fällt sie dort, nimmt der Hüter sie von selbst
      // zurück. Ohne diesen Schritt würde sich die Evolution nur noch an der Prüfstandsaufgabe ausrichten und nicht
      // mehr an deiner Arbeit – deshalb steht der Haken hier und nicht in der Anzeige.
      const projekte = h.db.projects().map((p) => p.folder).filter(Boolean);
      for (const f of u.fassungen) {
        werkstatt.beurteilen(f.key, f.nach, { urteil: 'pruefstand' });
        if (f.von == null) continue; // ohne Vorgängerfassung gibt es nichts zu vergleichen
        hueter.merkeFassung({ folders: projekte, key: f.key, von: f.von, nach: f.nach, rolle: hueter.rolleVon(f.key) || 'umsetzer', grund: 'Prüfstand: ' + v.name });
      }
      const art = v.herkunft === 'ablage' ? 'Satz' : 'Entwurf';
      gewaehlt = u.uebernommen.length
        ? art + ' «' + v.name + '» übernommen: ' + u.uebernommen.join(', ') + (u.abgelehnt.length ? ' · nicht übernommen: ' + u.abgelehnt.join(', ') : '')
        : art + ' «' + v.name + '» verworfen: ' + (u.abgelehnt.join(', ') || 'keine übernehmbare Änderung');
      // Die nächste Rückprobe: die frische Fassung muss sich im nächsten Leerlauf gegen ihren Vorgänger behaupten.
      const frisch = u.fassungen.find((f) => f.von != null);
      if (frisch) rueckprobe.merke({ at: new Date().toISOString(), key: frisch.key, name: v.name, von: frisch.von, nach: frisch.nach });
    }
    // Der Satz ist durchgemessen und entschieden, gleich wie das Urteil ausfällt. Ab jetzt darf der Hüter wieder
    // selbst überlegen, statt dass derselbe Entwurf noch einmal an die Reihe kommt.
    offen.vergiss();
    const s = { ...stand(), laeuft: false, schritt: '', letzterLauf: new Date().toISOString(), ergebnisse, gewaehlt, key, belege: belege(12), hinweis: notiz };
    schreib(standDatei(), s);
    anhaengen(laeufeDatei(), { at: new Date().toISOString(), key, quelle: meta.basis, automatisch, ergebnisse, gewaehlt });
  } catch (e: any) {
    // Auch ein Fehlschlag zählt als Lauf, sonst versucht es der Takt alle zwei Minuten wieder.
    setze({ laeuft: false, schritt: '', letzterLauf: new Date().toISOString(), hinweis: String(e?.message || e).slice(0, 300) });
  } finally { laeuftJetzt = false; }
}

export function starten(h: Haupt, o?: { key?: string; automatisch?: boolean }): { ok: boolean; text: string } {
  if (laeuftJetzt) return { ok: false, text: 'Der Prüfstand läuft schon' };
  try { werkstatt.oeffnen(h.templatePath()); } catch { /* Werkstatt fehlt weiterhin */ }
  const key = o?.key || zielRezept(h);
  if (!werkstatt.lies(key)) return { ok: false, text: 'Diese Rezeptdatei gibt es im Prüfstand nicht: ' + key };
  laeuftJetzt = true;
  setTimeout(() => { durchlauf(h, key, !!o?.automatisch).catch(() => { laeuftJetzt = false; }); }, 10);
  return { ok: true, text: 'Der Prüfstand spielt die feste Aufgabe mit ' + key + ' durch' };
}

// Ist außerhalb des Prüfstands etwas in Arbeit? Vorhabenläufe und Einschätzungen zählen immer, Chats nur wenn der
// Prüfstand von selbst startet: ein von Hand gestarteter Lauf darf zu Ende messen, auch wenn jemand daneben tippt.
// Wichtig: Der eigene Lauf (laeuftJetzt) zählt hier nicht mit, sonst bricht sich der Prüfstand selbst ab.
function arbeitFremd(h: Haupt, mitChats: boolean): boolean {
  if (h.goose.status !== 'ready') return true;
  for (const r of runs.values()) if (r.active || r.cur || r.starting) return true;
  if (mitChats) for (const [, x] of (h.live as Map<string, any>)) if (x?.prompting || x?.runId) return true;
  for (const p of h.db.projects()) if (h.planerLaufOffen(p.id)) return true; // Einschätzer arbeitet gerade
  return false;
}

// Ist gerade Ruhe? Kein Vorhaben, kein Chat, kein Prüfstand. Nur dann darf die Simulation laufen; sie soll niemandem
// das Modell oder die Zugänge wegnehmen.
function ruhe(h: Haupt): boolean {
  if (laeuftJetzt) return false;
  return !arbeitFremd(h, true);
}

// Der Takt läuft wie ein Wächter im Hintergrund: alle zwei Minuten nachsehen, ob gerade wirklich niemand ein Modell
// beansprucht. Erst wenn es eine Zeitlang still ist, startet ein Prüflauf – so nimmt die Simulation niemandem den
// Platz weg und nutzt einfach die Pausen. Nach einem Lauf bleibt eine kurze Pause, damit nicht lückenlos gerechnet
// wird; sie ist kürzer als früher, weil ein Lauf jetzt alle vier Aufgaben spielt und in einer Nacht mehr Messungen
// zusammenkommen sollen – nur so kann sich überhaupt zeigen, ob eine Änderung etwas bringt.
const ABSTAND_MINUTEN = 15;
const STILLE_MINUTEN = 3;
let stillSeit = Date.now();

// Für die Anzeige: ist gerade Ruhe, und wie lange schon? So sieht man, warum der Prüfstand noch wartet.
export function leerlauf(h: Haupt): { ruhe: boolean; stilleSek: number } {
  try { return { ruhe: ruhe(h), stilleSek: Math.max(0, Math.round((Date.now() - stillSeit) / 1000)) }; }
  catch { return { ruhe: false, stilleSek: 0 }; }
}

// ---------- Ablage: ganze Rezeptsätze als Varianten ----------
// Ansehen, ablegen und entfernen. Abgelegt wird immer der jetzige Werkstattstand, damit eine Variante von etwas
// Bekanntem ausgeht und ein Mensch sie danach im Ordner ändern kann.
export function varianten() { return ablage.liste(); }
export function ablagePfad(): string { return ablage.pfad(); }

export function varianteAblegen(h: Haupt, o?: { name?: string; slug?: string }): { ok: boolean; text: string; slug?: string } {
  try { werkstatt.oeffnen(h.templatePath()); } catch { /* Werkstatt fehlt weiterhin */ }
  const nummer = ablage.liste().length + 1;
  const slug = String(o?.slug || '').trim() || 'variante-' + nummer;
  const name = String(o?.name || '').trim() || 'Variante ' + nummer;
  const r = ablage.ablegen(slug, name, werkstatt.rezeptordnerVon());
  if (!r.ok) return { ok: false, text: r.grund || 'Ablegen fehlgeschlagen' };
  return { ok: true, slug, text: 'Als Variante «' + name + '» abgelegt (' + (r.dateien?.length || 0) + ' Dateien). Ändern kannst du sie in ' + path.join(ablage.pfad(), slug) };
}

export function varianteEntfernen(slug: string): { ok: boolean; text: string } {
  const r = ablage.entfernen(slug);
  return { ok: r.ok, text: r.ok ? 'Variante «' + slug + '» entfernt' : (r.grund || 'Die Variante liess sich nicht entfernen') };
}

export function takt(h: Haupt) {
  const pruefe = async () => {
    try {
      if (!ruhe(h)) { stillSeit = Date.now(); return; }
      if (Date.now() - stillSeit < STILLE_MINUTEN * 60000) return;
      if (!werkstatt.angelegt()) { try { werkstatt.oeffnen(h.templatePath()); } catch { /* ohne Vorlage kein Lauf */ } }
      if (!werkstatt.angelegt()) return;
      const s = stand();
      if (!s.an || laeuftJetzt) return;
      const letzter = s.letzterLauf ? Date.parse(s.letzterLauf) : 0;
      if (Date.now() - letzter < ABSTAND_MINUTEN * 60000) return;
      // Zuerst wächst die Leiter: für einen echten Fehlschlag, den noch keine Stufe misst, baut der Hüter eine Aufgabe
      // und die Gegenprobe prüft sie. Das kostet einen Modellaufruf, deshalb nur im Leerlauf und höchstens eine Stufe
      // je Durchgang. Erst danach wird gemessen, damit der Lauf schon auf der gewachsenen Leiter spielt.
      if (!bautJetzt && bau.offene().length && ruhe(h)) {
        bautJetzt = true;
        try { const b = await bau.baue(h); console.log('Prüfstand: ' + b.text); }
        catch (e: any) { console.log('Prüfstand: Aufgabe nicht gebaut (' + String(e?.message || e).slice(0, 120) + ')'); }
        finally { bautJetzt = false; }
      }
      const r = starten(h, { automatisch: true });
      if (r.ok) { stillSeit = Date.now(); console.log('Prüfstand: gemessen im Leerlauf (' + r.text + ')'); return; }
      // Ein verweigerter Start wird vermerkt, sonst versucht es der Takt alle zwei Minuten wieder.
      schreib(standDatei(), { ...stand(), letzterLauf: new Date().toISOString(), hinweis: r.text });
    } catch { /* Prüfstand ist Beiwerk */ }
  };
  const t = setInterval(() => { void pruefe(); }, 2 * 60 * 1000); (t as any).unref?.();
  setTimeout(() => { void pruefe(); }, 3 * 60 * 1000).unref?.();
}
