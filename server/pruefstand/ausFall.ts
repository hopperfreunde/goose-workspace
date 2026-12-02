// Aus echter Arbeit in die Messlatte. Scheitert ein Vorhaben an einer Eskalation, ist das ein Fall, den der Prüfstand
// noch nicht messen kann; genau dort soll die Leiter aber wachsen. Deshalb landet jede Eskalation als Vorschlag im
// Korb (data/pruefstand/vorschlaege.jsonl), aus dem später eine feste Aufgabe wird.
//
// Nicht jeder Fall gehört dorthin: eine fehlende Umgebung oder eine unklare Anforderung sagt nichts über das Rezept.
// Solche Fälle werden genannt, aber nicht vorgemerkt – sonst füllt Rauschen die Liste und die Leiter wächst an den
// falschen Stellen. Doppelte Fälle (gleiches Projekt, gleiche Klasse, kurz hintereinander) werden nicht wiederholt.
import * as korb from './korb.ts';

// Was agentctl als Kategorie liefert, in der Sprache der Messlatte. «null» heißt: kein Fall für den Prüfstand.
export const KLASSEN: { kategorie: string; klasse: string | null; warum: string }[] = [
  { kategorie: 'paket_zu_gross', klasse: 'zerlegung', warum: 'ein Paket war zu groß für einen Durchgang' },
  { kategorie: 'dateiliste_falsch', klasse: 'pfad', warum: 'der Umsetzer brauchte Dateien außerhalb seiner Liste' },
  { kategorie: 'abnahme_falsch', klasse: 'abnahme', warum: 'der Prüfbefehl prüfte etwas anderes als das Ziel' },
  { kategorie: 'modell_ueberfordert', klasse: 'schwere', warum: 'die Aufgabe war richtig geschnitten, aber zu schwer' },
  { kategorie: 'umgebung', klasse: null, warum: 'fehlendes Werkzeug – davon hängt kein Rezept ab' },
  { kategorie: 'anforderung_unklar', klasse: null, warum: 'die Anforderung war mehrdeutig – das ist keine Frage an das Rezept' },
];

export type Fall = { projekt?: string; paket?: string; kategorie?: string; begruendung?: string; vorschlagstext?: string };

// Gleiche Klasse im gleichen Projekt innerhalb dieses Fensters zählt einmal. Eine Eskalation wird oft mehrfach
// gemeldet (Paket, Lauf, Wiederholung); der Korb soll sagen «diese Fehlerklasse kommt vor», nicht «wie oft».
const FENSTER_MS = 12 * 60 * 60 * 1000;

export function klasseVon(kategorie: string): string | null {
  const k = KLASSEN.find((x) => x.kategorie === String(kategorie || '').trim());
  return k ? k.klasse : null;
}

// Den Fall merken. Gibt zurück, was geschehen ist – für Protokoll und Prüfung, ohne dass ein Fehler den Lauf stört.
export function ausEskalation(f: Fall, jetzt = Date.now()): { ok: boolean; grund: string; klasse?: string } {
  const kategorie = String(f.kategorie || '').trim();
  const eintrag = KLASSEN.find((x) => x.kategorie === kategorie);
  if (!eintrag) return { ok: false, grund: 'unbekannte Kategorie: ' + (kategorie || '(leer)') };
  if (!eintrag.klasse) return { ok: false, grund: eintrag.warum };
  const grund = String(f.begruendung || '').replace(/\s+/g, ' ').trim();
  if (grund.length < 10) return { ok: false, grund: 'ohne Begründung ist der Fall nicht nachvollziehbar' };
  const projekt = String(f.projekt || '').trim() || undefined;
  if (schonDa(projekt, eintrag.klasse, jetzt)) return { ok: false, grund: 'diese Fehlerklasse liegt schon im Korb', klasse: eintrag.klasse };
  korb.vorschlagMerken({
    at: new Date(jetzt).toISOString(), projekt, paket: String(f.paket || '').trim() || undefined, kategorie,
    klasse: eintrag.klasse, begruendung: grund, vorschlagstext: String(f.vorschlagstext || '').replace(/\s+/g, ' ').trim() || undefined,
  });
  return { ok: true, grund: eintrag.warum, klasse: eintrag.klasse };
}

function schonDa(projekt: string | undefined, klasse: string, jetzt: number): boolean {
  for (const v of korb.vorschlaege(200)) {
    if (String(v.klasse || '') !== klasse) continue;
    if ((v.projekt || undefined) !== projekt) continue;
    const at = Date.parse(String(v.at || ''));
    if (Number.isFinite(at) && Math.abs(jetzt - at) < FENSTER_MS) return true;
  }
  return false;
}

// Ein Name für den Entwurf, der aus einem Vorschlag entsteht: Klasse und Projekt, lesbar und stabil.
export function slugFuer(v: korb.Vorschlag): string {
  const roh = (String(v.klasse || 'fall') + '-' + String(v.projekt || 'allgemein')).toLowerCase();
  return roh.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'fall';
}
