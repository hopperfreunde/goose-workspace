// Folien: Ein Artefakt der Art «slides» beschreibt einen Foliensatz, die Vorschau zeigt ein Blatt nach dem anderen.
// Hier steht nur das Lesen und Rechnen; die Anzeige machen ArtefaktFolien.tsx und ArtefaktFolienBlatt.tsx.
// Aufbau des Blocks ist JSON: { "titel": "…", "folien": [ { "titel": "…", "punkte": ["…"] } ] }.
// Ohne JSON wird der Inhalt an Zeilen mit «---» in Seiten geteilt; das hält einfache Foliensätze am Leben.

export type FolienVorlage = 'titel' | 'inhalt' | 'zwei' | 'zitat' | 'bild' | 'trenn';

export type Folie = {
  titel: string;
  untertitel: string;
  punkte: string[];
  notiz: string;
  bild: string;
  vorlage: FolienVorlage;
  // Gesetzt, wenn die Seite ein fertiges HTML-Stück ist: Sie läuft dann in einem eigenen Rahmen.
  html?: string;
};

export type Foliensatz = { titel: string; untertitel: string; fuss: string; folien: Folie[] };

// Die Vorlagen, die der Agent verwenden darf, und was sie zeigen. Der Auswahlkasten in der Leinwand liest hier mit.
export const VORLAGEN: { key: FolienVorlage; name: string; zweck: string }[] = [
  { key: 'titel', name: 'Deckblatt', zweck: 'Großer Titel mit Untertitel, dunkel hinterlegt' },
  { key: 'inhalt', name: 'Stichpunkte', zweck: 'Überschrift mit bis zu sechs Punkten' },
  { key: 'zwei', name: 'Zwei Spalten', zweck: 'Zwei Listen nebeneinander vergleichen' },
  { key: 'zitat', name: 'Zitat', zweck: 'Ein großer Satz, Quelle darunter' },
  { key: 'bild', name: 'Bild', zweck: 'Überschrift und Platz für ein Bild' },
  { key: 'trenn', name: 'Abschnitt', zweck: 'Trenner zwischen zwei Kapiteln' },
];

const VORLAGE_KEYS = VORLAGEN.map((v) => v.key);

export function istFolienArt(art: string): boolean {
  const a = String(art || '').toLowerCase();
  return a === 'slides' || a === 'folien' || a === 'praesentation' || a === 'präsentation';
}

const saeubere = (t: unknown) => String(t == null ? '' : t).replace(/\r/g, '').trim();
const liste = (t: unknown): string[] => (Array.isArray(t) ? t : [])
  .map(saeubere).filter((x) => x.length > 0);

// Markdown-Reste, die im Foliensatz nichts zu suchen haben: Aufzählungszeichen und Fettschreibung.
const schmuck = (t: string) => t
  .replace(/^\s*[-*•]\s+/, '')
  .replace(/^\s*\d+[.)]\s+/, '')
  .replace(/\*\*(.+?)\*\*/g, '$1')
  .replace(/^#+\s*/, '')
  .trim();

function vorlageVon(t: unknown, i: number, anzahl: number): FolienVorlage {
  const k = String(t || '').toLowerCase() as FolienVorlage;
  if (VORLAGE_KEYS.includes(k)) return k;
  if (i === 0) return 'titel';
  return 'inhalt';
}

function normaleFolie(o: any, i: number, anzahl: number): Folie {
  const punkte = liste(o && (o.punkte ?? o.bullets ?? o.stichpunkte)).map(schmuck).filter(Boolean);
  return {
    titel: saeubere(o && (o.titel ?? o.title ?? o.ueberschrift)),
    untertitel: saeubere(o && (o.untertitel ?? o.subtitle)),
    punkte,
    notiz: saeubere(o && (o.notiz ?? o.notes)),
    bild: saeubere(o && (o.bild ?? o.image)),
    vorlage: vorlageVon(o && (o.vorlage ?? o.layout), i, anzahl),
  };
}

// Text ohne JSON: jede Seite fängt mit einer Überschrift an, der Rest sind Punkte.
function ausText(text: string): Foliensatz {
  const bloecke = text.split(/^\s*-{3,}\s*$/m).map((b) => b.trim()).filter(Boolean);
  const folien: Folie[] = bloecke.map((block, i) => {
    if (/^</.test(block)) {
      return { titel: '', untertitel: '', punkte: [], notiz: '', bild: '', vorlage: 'inhalt', html: block };
    }
    const zeilen = block.split('\n').map((z) => z.trim()).filter(Boolean);
    const kopf = zeilen.length ? schmuck(zeilen[0]) : '';
    const punkte = zeilen.slice(1).map(schmuck).filter(Boolean);
    return {
      titel: kopf, untertitel: '', punkte, notiz: '', bild: '',
      vorlage: i === 0 ? 'titel' : 'inhalt',
    };
  });
  return { titel: folien[0]?.titel || 'Foliensatz', untertitel: '', fuss: '', folien };
}

// Ein Foliensatz aus dem Quelltext des Artefakts. Zäune und erklärender Text davor stören nicht:
// gelesen wird das erste vollständige JSON-Objekt, sonst der Text mit «---» als Trenner.
export function leseFolien(code: string): Foliensatz {
  const roh = String(code || '').replace(/\r/g, '').trim();
  const ohne = roh.replace(/^```[a-z]*\n?/i, '').replace(/```\s*$/, '').trim();
  const start = ohne.indexOf('{');
  const ende = ohne.lastIndexOf('}');
  if (start >= 0 && ende > start) {
    try {
      const j = JSON.parse(ohne.slice(start, ende + 1));
      const hatListe = Array.isArray(j?.folien) || Array.isArray(j?.slides);
      const rohe: any[] = Array.isArray(j?.folien) ? j.folien : Array.isArray(j?.slides) ? j.slides : [];
      if (hatListe) {
        const folien = rohe.map((o, i) => normaleFolie(o, i, rohe.length));
        return {
          titel: saeubere(j.titel ?? j.title) || folien[0]?.titel || 'Foliensatz',
          untertitel: saeubere(j.untertitel ?? j.subtitle),
          fuss: saeubere(j.fuss ?? j.footer),
          folien,
        };
      }
    } catch {
      // Kein gültiges JSON: unten als Text lesen, damit trotzdem etwas zu sehen ist.
    }
  }
  return ausText(ohne);
}

// Blättern: bleibt am Anfang und am Ende stehen, statt im Nichts zu landen.
export function blaettern(i: number, richtung: number, anzahl: number): number {
  const n = Math.max(1, Math.floor(anzahl) || 1);
  const z = (Math.floor(Number(i) || 0) || 0) + (richtung < 0 ? -1 : richtung > 0 ? 1 : 0);
  return Math.max(0, Math.min(n - 1, z));
}

export function zaehlText(i: number, anzahl: number): string {
  const n = Math.max(1, Math.floor(anzahl) || 1);
  const k = Math.max(0, Math.min(n - 1, Math.floor(Number(i) || 0)));
  return 'Folie ' + (k + 1) + ' von ' + n;
}

// Was der Agent tun soll, wenn eine Folie nach einer Vorlage dazukommen soll. Wie überall gilt:
// Die Vorschau ändert sich nicht still, sondern über einen Auftrag im Chat.
export function vorlagenAuftrag(titel: string, stelle: number, anzahl: number, vorlage: FolienVorlage): string {
  const v = VORLAGEN.find((x) => x.key === vorlage) || VORLAGEN[1];
  return [
    'Bitte ergänze den Foliensatz „' + (titel || 'Foliensatz') + '“ um eine Folie nach der Vorlage „' + v.name + '“ (' + v.zweck + ').',
    'Sie soll an Stelle ' + (stelle + 2) + ' von ' + (anzahl + 1) + ' stehen, also direkt nach der Folie, die gerade zu sehen ist.',
    'Gib den ganzen Foliensatz neu als Artefakt-Block aus, mit art="slides" und demselben Titel, damit er hier als neue Fassung erscheint.',
    'Inhalt: erfinde passende Stichpunkte zum bisherigen Thema, höchstens sechs Zeilen.',
  ].join(' ');
}

// Ein leerer Foliensatz als Startpunkt, wenn jemand ohne Chat einen Entwurf anlegen möchte.
export function leererSatz(titel = 'Präsentation'): Foliensatz {
  return {
    titel,
    untertitel: '',
    fuss: '',
    folien: [
      { titel, untertitel: 'Ein Deckblatt als Anfang', punkte: [], notiz: '', bild: '', vorlage: 'titel' },
      { titel: 'Worum es geht', untertitel: '', punkte: ['Erster Punkt', 'Zweiter Punkt', 'Dritter Punkt'], notiz: '', bild: '', vorlage: 'inhalt' },
    ],
  };
}
