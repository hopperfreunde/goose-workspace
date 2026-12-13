// Register eines Projekts (plan/register.json): alles, was je gewollt wurde, mit Thema, Zustand, Gewicht und Ausführer.
// Diese Datei ist rein: Typen, Bereinigung, Erstbefüllung aus der Vorhabenliste und die Gruppierung für die Ansicht.
// Der Dateizugriff liegt in server/routen/register.ts, die Anzeige in web/src/Stand.tsx.
// Ein Eintrag verweist auf sein Vorhaben (Feld vorhaben), er kopiert es nicht: Status und Teile bleiben dort führend.

export type Zustand = 'idee' | 'geplant' | 'inArbeit' | 'wartet' | 'abgenommen' | 'zurueckgestellt' | 'verworfen' | 'ersetzt';
export type Gewicht = 'jetzt' | 'spaeter' | 'ueberholt';
export type SchrittZustand = 'offen' | 'laeuft' | 'fertig' | 'verworfen';

// Wo der Text eines Schritts steht: Datei im Projektordner und Überschrift; marke benennt den Absatz darin (etwa H2).
// Nichts wird abgeschrieben. Die Ansicht liest den Text bei jedem Aufruf aus der Datei.
export type Quelle = { datei: string; ueberschrift: string; marke?: string };

export type Schritt = { id: string; titel: string; quelle: Quelle | null; zustand: SchrittZustand };

// Der Ausführer ist genau einer: Vorhabenliste, ein Chat oder der Koordinator. Vergeben wird er vom Server.
export type Ausfuehrer = { art: 'vorhaben' | 'chat' | 'koordinator'; id: string } | null;

export type Eintrag = {
  id: string; bereich: string; thema: string; titel: string; text: string;
  zustand: Zustand; gewicht: Gewicht; gewichtGrund: string;
  ausfuehrer: Ausfuehrer; vorhaben: string | null; schritte: Schritt[];
  erstellt: string; geaendert: string;
  // Rang innerhalb des Zustands: die Reihenfolge in «Als Nächstes» ist ziehbar. Fehlt er, gilt 0.
  rang?: number;
};

export type Register = { version: 1; eintraege: Eintrag[] };

export const ZUSTAENDE: Zustand[] = ['idee', 'geplant', 'inArbeit', 'wartet', 'abgenommen', 'zurueckgestellt', 'verworfen', 'ersetzt'];
export const GEWICHTE: Gewicht[] = ['jetzt', 'spaeter', 'ueberholt'];
export const MAX_EINTRAEGE = 1000;

export const leer = (): Register => ({ version: 1, eintraege: [] });

export const s = (v: unknown, n: number) => String(v ?? '').replace(/\r/g, '').trim().replace(/\s+/g, ' ').slice(0, n);
const zeit = (v: unknown, ersatz: string) => { const d = new Date(String(v || '')); return isNaN(d.getTime()) ? ersatz : d.toISOString(); };
const einer = <T extends string>(v: unknown, liste: T[], ersatz: T): T => (liste.includes(String(v) as T) ? (String(v) as T) : ersatz);

// Ein Verweis auf eine Textstelle: Datei und Überschrift müssen da sein, die Marke ist freiwillig.
export function cleanQuelle(raw: any): Quelle | null {
  if (!raw || typeof raw !== 'object') return null;
  const datei = s(raw.datei, 300).replace(/\\/g, '/').replace(/^\/+/, '');
  const ueberschrift = s(raw.ueberschrift, 200);
  if (!datei || !ueberschrift || datei.includes('..')) return null;
  const marke = s(raw.marke, 20);
  return marke ? { datei, ueberschrift, marke } : { datei, ueberschrift };
}

export function cleanSchritt(raw: any, i: number): Schritt | null {
  if (!raw || typeof raw !== 'object') return null;
  const titel = s(raw.titel, 200);
  if (!titel) return null;
  return {
    id: s(raw.id, 20) || 'S' + (i + 1),
    titel,
    quelle: cleanQuelle(raw.quelle),
    zustand: einer<SchrittZustand>(raw.zustand, ['offen', 'laeuft', 'fertig', 'verworfen'], 'offen'),
  };
}

export function cleanEintrag(raw: any, jetzt: string): Eintrag | null {
  if (!raw || typeof raw !== 'object') return null;
  const titel = s(raw.titel, 200);
  if (!titel) return null;
  const id = s(raw.id, 40) || 'e-' + Math.random().toString(36).slice(2, 8);
  const art = s(raw.ausfuehrer?.art, 20); const aid = s(raw.ausfuehrer?.id, 60);
  const schritte = (Array.isArray(raw.schritte) ? raw.schritte : []).map(cleanSchritt).filter(Boolean).slice(0, 60) as Schritt[];
  return {
    id, bereich: s(raw.bereich, 80) || 'Allgemein', thema: s(raw.thema, 80) || 'Allgemein',
    titel, text: String(raw.text ?? '').replace(/\r/g, '').slice(0, 4000),
    zustand: einer<Zustand>(raw.zustand, ZUSTAENDE, 'idee'),
    gewicht: einer<Gewicht>(raw.gewicht, GEWICHTE, 'jetzt'),
    gewichtGrund: s(raw.gewichtGrund, 300),
    ausfuehrer: (art === 'vorhaben' || art === 'chat' || art === 'koordinator') && aid
      ? { art: art as 'vorhaben' | 'chat' | 'koordinator', id: aid } : null,
    vorhaben: s(raw.vorhaben, 40) || null,
    schritte, erstellt: zeit(raw.erstellt, jetzt), geaendert: zeit(raw.geaendert, jetzt),
    ...(Number.isFinite(Number(raw.rang)) ? { rang: Math.max(0, Math.trunc(Number(raw.rang))) } : {}),
  };
}

export function clean(raw: any, jetzt = new Date().toISOString()): Register {
  const liste = Array.isArray(raw?.eintraege) ? raw.eintraege : [];
  const gesehen = new Set<string>();
  const eintraege: Eintrag[] = [];
  for (const x of liste) {
    const e = cleanEintrag(x, jetzt);
    if (!e || gesehen.has(e.id)) continue;
    gesehen.add(e.id); eintraege.push(e);
    if (eintraege.length >= MAX_EINTRAEGE) break;
  }
  return { version: 1, eintraege };
}

// Zustand aus dem Status eines Vorhabens. Die Vorhabenliste bleibt führend; das Register zeigt nur, was dort steht.
const ausStatus = (st: string): Zustand =>
  st === 'bearbeitung' ? 'inArbeit' : st === 'umgesetzt' ? 'wartet' : st === 'fertig' ? 'abgenommen' : st === 'verworfen' ? 'verworfen' : 'geplant';

// Erstbefüllung: je Vorhaben ein Eintrag, der darauf verweist, plus die Starteinträge aus plan/register-start.json
// (dort stehen Dinge, die nie ein Vorhaben waren oder deren Beschreibung in einem Dokument liegt).
export function ausPlan(items: any[], start: any, jetzt = new Date().toISOString()): Register {
  const out: Register = leer();
  const gesehen = new Set<string>();
  for (const it of Array.isArray(items) ? items : []) {
    const id = s(it?.id, 40); if (!id || gesehen.has(id)) continue;
    if (!it.gruppe && it.status === 'verworfen' && !it.eltern) { /* verworfene Einzelne bleiben draußen */ continue; }
    if (it.gruppe) continue; // Sammelköpfe kommen unten als Verbund mit ihren Teilen
    gesehen.add(id);
    out.eintraege.push({
      id, bereich: s(it.bereich, 80) || 'Allgemein', thema: s(it.bereich, 80) || 'Allgemein',
      titel: s(it.titel, 200) || id, text: '',
      zustand: ausStatus(String(it.status || '')),
      gewicht: it.status === 'offen' ? 'jetzt' : 'spaeter',
      gewichtGrund: 'aus dem Status des Vorhabens übernommen',
      ausfuehrer: { art: 'vorhaben', id }, vorhaben: id,
      schritte: [], erstellt: zeit(it.erstellt, jetzt), geaendert: jetzt,
    });
  }
  for (const g of (Array.isArray(start?.eintraege) ? start.eintraege : [])) {
    const e = cleanEintrag(g, jetzt); if (!e || gesehen.has(e.id)) continue;
    gesehen.add(e.id); out.eintraege.push(e);
  }
  return out;
}

// Sichtbare Ordnung: wartet, läuft, als Nächstes. Alles andere ist eingeklappt, aber nicht weg.
export const WARTET: Zustand[] = ['wartet'];
export const LAEUFT: Zustand[] = ['inArbeit'];
export const NAECHSTES: Zustand[] = ['geplant'];

export function gruppen(reg: Register) {
  const e = reg.eintraege;
  const in_ = (liste: Zustand[]) => e.filter((x) => liste.includes(x.zustand));
  return {
    wartet: in_(WARTET),
    laeuft: in_(LAEUFT),
    naechstes: in_(NAECHSTES),
    eingeklappt: e.filter((x) => !WARTET.includes(x.zustand) && !LAEUFT.includes(x.zustand) && !NAECHSTES.includes(x.zustand)),
  };
}

// Gewicht zählt quer zu den Gruppen: was «jetzt» wiegt, steht vor dem, was «später» kommt.
const rang = (g: Gewicht) => (g === 'jetzt' ? 0 : g === 'spaeter' ? 1 : 2);
// Die vom Nutzer gezogene Reihenfolge (rang) schlägt das Gewicht, innerhalb derselben rang-Stufe entscheidet das Gewicht,
// danach der Titel. Damit bleibt «Als Nächstes» genau so, wie sie es gezogen hat, und neue Einträge kommen hinten an.
export const sortiert = (liste: Eintrag[]) => [...liste].sort((a, b) =>
  (a.rang ?? 1e6) - (b.rang ?? 1e6) || rang(a.gewicht) - rang(b.gewicht) || a.titel.localeCompare(b.titel, 'de'));

// Welle aus dem Titel, etwa «Welle 8: Wegfindung» → «8». Wellen sind ein Filter quer zu den Themen,
// kein eigenes Feld: sie stehen im Titel des Vorhabens und werden hier nur gelesen.
export function welle(e: { titel: string }): string {
  const m = /Welle\s*(\d{1,2})\b/i.exec(String(e?.titel || ''));
  return m ? m[1] : '';
}

// Alle Wellen, die im Register vorkommen, aufsteigend nach Zahl.
export function wellen(reg: Register): string[] {
  const set = new Set<string>();
  for (const e of reg.eintraege) { const w = welle(e); if (w) set.add(w); }
  return [...set].sort((a, b) => Number(a) - Number(b));
}

// Fehler in der Registerdatei als lesbarer Satz, oder null.
export function pruefen(reg: Register): string | null {
  const ids = new Set<string>();
  for (const e of reg.eintraege) {
    if (ids.has(e.id)) return 'Der Eintrag «' + e.id + '» kommt doppelt vor.';
    ids.add(e.id);
    if (e.vorhaben && !/^v-\d+$/.test(e.vorhaben)) return 'Der Eintrag «' + e.titel + '» verweist auf ein Vorhaben, das es so nicht geben kann: ' + e.vorhaben;
  }
  return null;
}
