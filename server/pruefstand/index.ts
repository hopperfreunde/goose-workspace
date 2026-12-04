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
import * as entwurf from './entwurf.ts';
import * as aufwand from './aufwand.ts';
import * as korb from './korb.ts';
import * as ausFall from './ausFall.ts';
import * as bau from './bau.ts';
import * as ablage from './ablage.ts';
import * as offen from './offen.ts';
import * as fortsetzung from './fortsetzung.ts';
import * as rueckprobe from './rueckprobe.ts';
import * as reihe from './reihe.ts';
import * as gegner from './gegner.ts';
import * as front from './front.ts';
import { daten } from './pfade.ts';
import { spiele, mittel, bestanden, keinRueckfall, type Ergebnis, type Variante } from './lauf.ts';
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
import type { Entwurf } from './entwurf.ts';
export type { Entwurf };
export type Stand = { an: boolean; laeuft: boolean; seit?: string; schritt?: string; letzterLauf?: string; key?: string; ergebnisse: Ergebnis[]; gewaehlt?: string; hinweis?: string; belege: Beleg[]; entwuerfe?: Entwurf[]; ablehnungen?: { name: string; grund: string }[] };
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

// Wie oft die jetzige Fassung jede Stufe in den letzten Läufen bestanden hat. Grundlage sind die festgehaltenen
// Läufe; eine Stufe, die ein Lauf nicht gespielt hat, zählt dort nicht mit. Damit lässt sich eine einzelne Stufe
// danach befragen, ob ein Treffer heute etwas Besonderes ist oder ob sie ohnehin meist gelingt – nur dann lohnt
// die Nachmessung genau dieser Stufe.
export function stufenverlauf(hoechstens = 12): Map<string, number> {
  let zeilen: string[] = [];
  try { zeilen = fs.readFileSync(laeufeDatei(), 'utf8').split(/\r?\n/).filter(Boolean).slice(-hoechstens); } catch { return new Map(); }
  const zaehler = new Map<string, { t: number; n: number }>();
  for (const z of zeilen) {
    let r: any; try { r = JSON.parse(z); } catch { continue; }
    const ist = (r?.ergebnisse || []).find((e: any) => e?.slug === 'ist');
    for (const a of ist?.aufgaben || []) {
      if (!a?.id) continue;
      const s = zaehler.get(a.id) || { t: 0, n: 0 };
      s.n += 1; if (a.ok) s.t += 1;
      zaehler.set(a.id, s);
    }
  }
  return new Map([...zaehler].map(([id, s]) => [id, s.t / s.n] as [string, number]));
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

// Welche Aufgaben in jedem Lauf gespielt werden. «quelle» sagt, ob die Stufe im Code steht oder als JSON im Korb liegt.
export function aufgabenListe() {
  const fest = new Set(aufgabe.feste().map((a) => a.id));
  const l = aufgabe.leiter();
  return l.aufgaben.map((a) => ({
    id: a.id, name: a.name, kurz: a.kurz, herkunft: a.herkunft, klasse: a.klasse || '',
    quelle: fest.has(a.id) ? 'fest' : 'datei', beweis: fest.has(a.id) ? true : !!a.beweis,
    oben: a.id === l.oben.id, platzhalter: a.id === l.oben.id && fest.has(a.id), // die Sprosse für echte Fälle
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
    // Woran die Leiter wächst und warum eine Aufgabe nicht durch die Gegenprobe kam.
    offen: bau.offene().map((o) => ({ klasse: o.klasse, anzahl: o.anzahl })),
    versuche: bau.versuche(6),
    // Fälle im Korb, die in diesem Lauf nicht mitspielen: die oberste Sprosse ist besetzt, die Leiter wächst nicht.
    wartet: aufgabe.leiter().wartet,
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

// Was im Archiv der Gleichstände liegt (Pareto-Front): Fassungen mit mindestens so vielen Treffern, die aber
// günstiger sind als eine andere. Sie sind die Vorlagen für den nächsten Entwurf und stehen in der Anzeige.
export function frontStand(key?: string) { return front.stand(key || stand().key || ''); }

// Die zuletzt vom Hüter entworfenen Varianten (mit ihrem vollen Text), damit der Lauf sie spielen kann und die
// Anzeige zeigt, was er sich ausgedacht hat – auch die Verlierer.
export function entwuerfe(): Entwurf[] {
  const jetzt = entwurf.zuletzt();
  return jetzt.length ? jetzt.map((x) => x.entwurf) : (stand().entwuerfe || []);
}

// Warum aus einem Vorschlag des Hüters keine Variante wurde. Die Liste gehört neben die Entwürfe in die Anzeige:
// «der Hüter hat nichts geschickt» und «der Hüter hat etwas geschickt, das die Prüfung nicht durchlässt» sind zwei
// verschiedene Lagen, und nur die zweite kann man beheben.
export function ablehnungen(): { name: string; grund: string }[] {
  const jetzt = entwurf.ablehnungen();
  return jetzt.length ? jetzt : (stand().ablehnungen || []);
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
    // Ein voriger Lauf brach ab, weil wieder Arbeit kam. Dann wird nicht neu überlegt, sondern derselbe Lauf
    // fortgesetzt: Der Entwurfssatz bleibt, und was darin schon durchgemessen ist, wird nicht wiederholt. Sonst
    // beginsst jeder Anlauf wieder bei der jetzigen Fassung, und der Kandidat kommt im kurzen Leerlauf nie an die
    // Reihe (43 von 53 Läufen endeten so).
    let gemerkt = offen.lies(key);
    // Ein Entwurf, der sechsmal nur angefangen und nie durchgemessen wurde, blockiert den Hüter nicht länger: Im
    // Tagesbetrieb bricht fast jeder Lauf ab, und dann käme nie ein neuer Vorschlag an die Reihe. Weggeworfen wird ein Satz aber erst, wenn er nie eine Fassung
    // vollständig durchgebracht hat – sonst fiele eine Messung, die schon halb fertig ist, nur wegen der Uhr weg.
    const imMerkerFertig = !!gemerkt && Object.values(gemerkt.messungen || {}).some((rs) => fortsetzung.istFertig(rs, gemerkt!.lauf));
    if (gemerkt && gemerkt.male >= 6 && !imMerkerFertig) { offen.vergiss(); gemerkt = null; }
    const notizVorher = gemerkt ? 'Der letzte Lauf brach ab (Anlauf ' + (gemerkt.male + 1) + '); er wird fortgesetzt, schon Gemessenes bleibt.' : '';
    setze({ laeuft: true, seit: new Date().toISOString(), schritt: gemerkt ? 'Setzt den gemerkten Lauf fort' : 'Der Hüter überlegt Varianten', key, hinweis: notizVorher, entwuerfe: stand().entwuerfe || [] });
    const kand = gemerkt
      ? gemerkt.entwuerfe.map((e) => ({ entwurf: { at: gemerkt.at, name: e.name, grund: e.grund, dateien: Object.keys(e.dateien) }, dateien: e.dateien }))
      : (automatisch || s0.an ? await entwurf.kandidaten(h, { key, text, bisher, ergebnisse: stand().ergebnisse || [] }) : []);
    // Die Entwürfe kommen in den Stand: so bleiben sie nach einem Neustart sichtbar, auch die Verlierer.
    setze({ entwuerfe: kand.map((k) => k.entwurf), ablehnungen: entwurf.ablehnungen() });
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
    // Ohne Gegner gibt es kein Urteil: die jetzige Fassung allein ergibt keines, und ihre Laufkennung paart zu keinem
    // späteren Kandidaten. Dann wird nicht gemessen, sondern begründet (gegner.ts).
    if (gegner.ohneGegner(varianten)) return gegner.beenden({ key, abgelehnt: entwurf.ablehnungen(), merker: gemerkt, stand: stand(), schreib: (x) => schreib(standDatei(), x) });
    // Ein angefangener Lauf wird fortgesetzt, nicht neu begonnen: Die Kennung bleibt, damit seine schon vollständigen
    // Messungen gültig bleiben und mit den neuen gepaart werden (server/pruefstand/fortsetzung.ts).
    const basisJetzt = offen.basis(text);
    const ergebnisse: Ergebnis[] = [];
    // Alle Messungen je Fassung, damit eine Nachmessung das Ergebnis mitteln kann statt es zu überschreiben. Dazu
    // kommen die Durchgänge aus früheren Leerläufen: derselbe Entwurf tritt wieder an, also zählt seine Reihe weiter.
    // Nur so kommt ein Kandidat bei einer schwankenden Aufgabe über einen Glückstreffer hinaus.
    const messungen = reihe.ausMerker(varianten, gemerkt && gemerkt.basis === basisJetzt ? gemerkt.messungen : undefined);
    // Ist der angefangene Lauf unter seiner Kennung schon fertig gemessen, bekommt dieser Durchgang eine neue: sonst
    // fände er nichts mehr zu messen und würde nur den alten Satz beurteilen (server/pruefstand/fortsetzung.ts).
    const laufId = fortsetzung.kennungFuer(varianten.map((v) => v.slug), messungen, gemerkt && gemerkt.basis === basisJetzt ? gemerkt : null, basisJetzt);
    // Was in diesem Lauf schon durchgemessen ist, wird nicht noch einmal gespielt. Ein Abbruch kostet dann nur die
    // Fassung, an der er passiert ist, und nicht den ganzen Lauf.
    const fertig = fortsetzung.fertige(messungen, laufId);
    // Der Lauf ist Gast: sobald wieder ein Vorhaben oder Chat arbeitet, macht er beim nächsten Schritt Platz. Seine
    // Entwürfe und die schon fertigen Messungen gehen dabei nicht verloren: sie werden gemerkt, und der nächste
    // Leerlauf setzt denselben Lauf unter derselben Kennung fort (server/pruefstand/fortsetzung.ts).
    const abbruch = () => {
      offen.merke(key, kand.map((k) => ({ name: k.entwurf.name, grund: k.entwurf.grund, dateien: k.dateien })), (gemerkt?.male || 0) + 1, text, reihe.reihen(messungen, varianten), laufId);
      const ende = automatisch ? 'Abgebrochen, weil wieder Arbeit da ist' : 'Abgebrochen, weil ein Vorhabenlauf dazwischenkam';
      const dazu = kand.length ? ' · Entwürfe für den nächsten Leerlauf gemerkt' : '';
      const s = { ...stand(), laeuft: false, schritt: '', ergebnisse, gewaehlt: ende + dazu, key,
        hinweis: automatisch ? 'Der Prüfstand hat Platz gemacht und misst beim nächsten Leerlauf weiter.' : 'Von Hand gestartete Läufe machen Vorhabenläufen und Einschätzungen Platz, nicht aber einem Chat.' };
      schreib(standDatei(), s);
      anhaengen(laeufeDatei(), { at: new Date().toISOString(), key, quelle: meta.basis, automatisch, abgebrochen: true, ergebnisse, gewaehlt: ende + dazu });
    };
    // Eine Messung, die auch als Nachmessung laufen kann. null heißt: unterbrochen, der Lauf endet hier.
    const messe = async (v: Variante, runde: number, nur?: string[]): Promise<Ergebnis | null> => {
      setze({ schritt: 'Spielt «' + v.name + '» ' + (nur?.length ? 'nur ' + nur.join(', ') : 'durch die Architektur') + (runde > 1 ? ' (Nachmessung ' + runde + ')' : '') });
      const ordner = path.join(daten(), 'laeufe', laufId, v.slug + (runde > 1 ? '-w' + runde : ''));
      const r = await spiele(h, v, ordner, quelle, () => !arbeitFremd(h, automatisch), nur);
      if (r.abgebrochen) return null;
      // Die Laufkennung macht die Messung mit jeder anderen desselben Laufs vergleichbar (server/pruefstand/streuung.ts).
      r.lauf = laufId;
      const bisherHier = messungen.get(v.slug) || [];
      bisherHier.push(r); messungen.set(v.slug, bisherHier);
      // Nur vollständige Messungen kommen in die Belegliste: ein Teillauf würde dort einen Fehlschlag zeigen, den die
      // Fassung in den übrigen Stufen gar nicht hatte.
      if (!r.teilweise) anhaengen(belegeDatei(), { at: new Date().toISOString(), variante: v.name, ok: r.ok, beleg: r.beleg, fehler: r.fehler });
      return r;
    };
    for (const v of varianten) {
      // Schon durchgemessen: Die Zeile aus demselben Lauf zählt weiter, statt eine halbe Stunde erneut zu kosten.
      const alt = (messungen.get(v.slug) || []).find((r) => r.lauf === laufId && !r.teilweise);
      if (fertig.has(v.slug) && alt) { ergebnisse.push(alt); continue; }
      const r = await messe(v, 1);
      if (!r) { abbruch(); return; }
      ergebnisse.push(r);
    }
    // Verdacht: ein Kandidat besteht in der ersten Messung mehr Aufgaben als die jetzige Fassung, oder er besteht
    // eine Stufe, die die jetzige Fassung in den letzten Läufen meist verfehlt hat. Ein Punktevorsprung allein ist
    // kein Verdacht: die Punkte schwanken mit jedem Versuch, und genau daraus sind in einer Nacht fünf Siege geworden,
    // die keiner war.
    const stellung = (a: Ergebnis, b: Ergebnis) => bestanden(b) - bestanden(a) || b.punkte - a.punkte;
    const istErst = ergebnisse.find((r) => r.slug === 'ist');
    const kandidatErst = ergebnisse.filter((r) => r.slug !== 'ist').sort((a, b) => stellung(a, b))[0];
    // Wie oft die jetzige Fassung jede Stufe in den letzten Läufen bestanden hat. Damit zählt auch ein Treffer, der
    // heute zufällig auch der jetzigen Fassung gelang, als Verdacht: «Schwer» gelingt ihr nur in 38 Prozent der Läufe.
    const verlauf = stufenverlauf(12);
    const neuGeschafft = (kandidatErst?.aufgaben || []).some((t) => t.ok && (verlauf.get(t.id) ?? 1) < 0.5);
    const verdacht = !!istErst && !!kandidatErst && (bestanden(kandidatErst) > bestanden(istErst) || neuGeschafft);
    // Strittig sind die Stufen, in denen sich die erste Messung unterscheidet, und die, die eine der beiden Fassungen
    // nicht bestand. Nur die werden nachgemessen: die sicheren Stufen bringen keinen Aufschluss und kosten je einen
    // vollen Modellaufruf. In der Nacht vom 1. auf den 2. Dezember schwankte dieselbe Fassung bei drei von vier
    // Stufen; mit je drei Durchgängen für beide Fassungen war ein Unterschied dort nicht messbar.
    const strittig = (a: Ergebnis, b: Ergebnis): string[] => {
      const ids = new Set([...(a.aufgaben || []).map((t) => t.id), ...(b.aufgaben || []).map((t) => t.id)]);
      return [...ids].filter((id) => {
        const x = (a.aufgaben || []).find((t) => t.id === id);
        const y = (b.aufgaben || []).find((t) => t.id === id);
        return !x || !y || !x.ok || !y.ok;
      });
    };
    // Das Urteil entsteht aus den Einzelmessungen (server/pruefstand/streuung.ts), nicht aus dem Mittelwert: erst
    // zählt, wie oft eine Aufgabe in mehreren Durchgängen bestand, und ein Rückfall wiegt schwerer als ein Vorsprung.
    // Reicht der Vorsprung nach drei Durchgängen nicht, kommen weitere dazu – nur dann, nicht bei jedem Lauf.
    let befund: { slug: string; art: string; grund: string; vorsprung: number } | null = null;
    // Nur eine Fassung, die in diesem Lauf wirklich antritt, lässt sich nachmessen. Eine Zeile aus einem früheren
    // Lauf kann einen Namen tragen, den es hier nicht mehr gibt.
    const gegen = kandidatErst ? varianten.find((x) => x.slug === kandidatErst.slug) : undefined;
    if (verdacht && kandidatErst && gegen && istErst) {
      const thema = strittig(istErst, kandidatErst);
      const runde = async (n: number) => {
        for (const x of [jetzige, gegen]) { const r = await messe(x, n, thema); if (!r) return false; }
        return true;
      };
      const fasse = (x: Variante) => {
        // Für die Anzeige zählen nur vollständige Messungen: ein Teillauf würde die übrigen Stufen als «nicht
        // bestanden» darstellen, obwohl sie gar nicht gespielt wurden.
        const voll = (messungen.get(x.slug) || []).filter((r) => !r.teilweise);
        if (!voll.length) return;
        const zusammen = mittel(voll);
        const i = ergebnisse.findIndex((y) => y.slug === x.slug);
        if (i >= 0) ergebnisse[i] = zusammen;
      };
      for (const n of [2, 3]) if (!(await runde(n))) { abbruch(); return; }
      let u = streuung.urteil(messungen.get('ist') || [], messungen.get(gegen.slug) || []);
      if (u.art === 'nachmessen') {
        for (const n of [4, 5, 6]) if (!(await runde(n))) { abbruch(); return; }
        u = streuung.urteil(messungen.get('ist') || [], messungen.get(gegen.slug) || [], 6);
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
    // Noch nicht entschieden heisst nicht verloren. Ein Entwurf, der über mehrere Leerläufe gemessen wird, wird über
    // diese ganze Reihe beurteilt: dasselbe Rezept, dieselbe Aufgabe, mehr Durchgänge – derselbe Maßstab wie im
    // Einzellauf (server/pruefstand/streuung.ts), nur mit einer Messreihe, die ein einzelner Lauf nicht hergibt. Ohne
    // das begann in jedem Lauf ein neuer Text bei null Messungen, und ein Unterschied war nie zu belegen.
    const reiheBefund = wahl
      ? { wahl: null as Variante | null, grund: null as string | null, durchgaenge: 0, nachmessbar: [] as Variante[], gesaettigt: undefined as string | undefined }
      : reihe.beurteile(messungen, varianten);
    if (!wahl && reiheBefund.wahl) { wahl = reiheBefund.wahl; grund = reiheBefund.grund; }
    if (!wahl && ist) {
      // Ein Gleichstand ist ein Schritt zur Seite, kein Sieg. Er wird zugelassen, wenn die Fassung keine bisher
      // bestandene Aufgabe verliert und dabei kürzer oder sparsamer ist: ohne solche Zwischenschritte kommt die Suche
      // aus einer Ecke nicht heraus. Früher hing das an einem Durchgang, in dem die jetzige Fassung alles bestand –
      // das gelang in 53 Läufen genau einmal, und jede andere Messung war damit wertlos. Der Schutz gegen Drift ist
      // nicht der perfekte Durchgang, sondern die Bewährung: was hier übernommen wird, muss sich in den nächsten
      // echten Läufen behaupten und wird sonst vom Hüter zurückgenommen.
      const gleich = ergebnisse.filter((r) => r.slug !== 'ist' && r.slug !== 'rueck' && keinRueckfall(ist, r))
        .sort((a, b) => b.punkte - a.punkte)[0];
      // Die Fassung muss es in diesem Lauf auch geben: eine Messzeile aus einem früheren Lauf kann einen Namen
      // tragen, der hier nicht mehr antritt. Dann gibt es nichts zu vergleichen, und der Lauf läuft weiter.
      const kandidat = gleich ? varianten.find((x) => x.slug === gleich.slug) : undefined;
      if (kandidat) {
        const ersparnis = kuerzer(kandidat);
        if (ersparnis) { wahl = kandidat; grund = 'Prüfstand: «' + kandidat.name + '» ist gleich gut und ' + ersparnis + ' Zeichen kürzer'; }
      }
      // Zweite Achse: gleiche Trefferlage, aber deutlich weniger Tokens und Zeit. Ohne diesen Schritt bliebe eine
      // sparsame Fassung ewig liegen, weil die Trefferquote allein gleich aussieht. Der Aufwand war bisher nur ein
      // Veto gegen teure Fassungen; hier wird er zum Grund für eine Übernahme.
      if (!wahl) {
        const sparend = ergebnisse
          .filter((r) => r.slug !== 'ist' && r.slug !== 'rueck' && keinRueckfall(ist, r))
          .map((r) => ({ r, s: aufwand.sparsamer(aufwand.aus(ist), aufwand.aus(r)) }))
          .filter((x) => x.s.sparsam)
          .sort((a, b) => (a.s.faktor || 9) - (b.s.faktor || 9))[0];
        if (sparend) {
          const v = varianten.find((x) => x.slug === sparend.r.slug);
          if (v) { wahl = v; grund = 'Prüfstand: «' + v.name + '» besteht genauso oft und ' + sparend.s.grund; }
        }
      }
    }
    // Das Archiv der Gleichstände: jede gemessene Fassung, die so oft besteht wie die jetzige, wird angeboten. Was
    // danach in keiner Richtung schlechter ist als eine andere, bleibt als Vorlage liegen (server/pruefstand/front.ts)
    // – sonst ginge der sparsamste Zwischenschritt verloren, nur weil er nicht der Sieger war. Die übernommene Fassung
    // kommt nicht hinein: sie ist ab jetzt der Maßstab, und ihr Nachfolger muss sich an ihr messen.
    const istJetzt = ergebnisse.find((r) => r.slug === 'ist');
    const schwelle = istJetzt ? Math.round(Number(istJetzt.treffer ?? bestanden(istJetzt))) : 0;
    for (const v of varianten) {
      if (v.slug === 'ist' || v.slug === 'rueck' || v.slug === wahl?.slug) continue;
      const r = ergebnisse.find((x) => x.slug === v.slug);
      if (!r || r.abgebrochen) continue;
      front.merke({
        key, name: v.name, herkunft: v.herkunft,
        masse: { treffer: Math.round(Number(r.treffer ?? bestanden(r))), tokens: Number(r.tokens) || 0, dauer: Number(r.dauer) || 0 },
        dateien: v.dateien,
      }, { mindestens: schwelle });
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
    // Eine gesättigte Leiter wird benannt, nicht verschwiegen: der Entwurf ist nicht widerlegt, die Aufgabe reicht nur
    // nicht, ihn zu beurteilen. Ohne diesen Satz sähe es aus, als sei der Vorschlag achtlos verworfen worden.
    if (!wahl && reiheBefund.gesaettigt) gewaehlt = reiheBefund.gesaettigt;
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
    // Entscheiden heisst: übernommen oder endgültig verworfen. Ein Entwurf, der noch nicht zu beurteilen war, bleibt
    // dagegen samt seiner Messreihe liegen und wird im nächsten Leerlauf weiter gemessen – ein einzelner Lauf ist bei
    // einer schwankenden Aufgabe kein Urteil. Erst danach darf der Hüter wieder selbst überlegen.
    if (wahl || !reiheBefund.nachmessbar.length) offen.vergiss();
    else {
      const bleibt = kand.filter((k) => reiheBefund.nachmessbar.some((v) => v.name === k.entwurf.name));
      if (bleibt.length) {
        offen.fortsetzen(key, bleibt.map((k) => ({ name: k.entwurf.name, grund: k.entwurf.grund, dateien: k.dateien })), reihe.reihen(messungen, varianten), text, laufId);
        gewaehlt = reihe.weiterText(reiheBefund.nachmessbar, messungen);
      } else offen.vergiss();
    }
    const s = { ...stand(), laeuft: false, schritt: '', letzterLauf: new Date().toISOString(), ergebnisse, gewaehlt, key, belege: belege(12), hinweis: notiz };
    schreib(standDatei(), s);
    anhaengen(laeufeDatei(), { at: new Date().toISOString(), key, quelle: meta.basis, automatisch, ergebnisse, gewaehlt });
  } catch (e: any) {
    // Auch ein Fehlschlag zählt als Lauf, sonst versucht es der Takt alle zwei Minuten wieder.
    // Die Meldung allein reicht nicht: «Cannot read properties of undefined» sagt nicht, wo. Ohne die Stelle im
    // Protokoll sucht man den Fehler in einem 2700-Zeilen-Lauf, während der Prüfstand die Nacht über nicht misst.
    console.error('Prüfstand: Durchlauf gescheitert: ' + String(e?.stack || e).split('\n').slice(0, 4).join(' | '));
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
