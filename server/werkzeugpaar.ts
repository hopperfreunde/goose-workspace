// Werkzeugpaar-Zusammenfassung: Goose fasst dann einzelne Werkzeugpaare (Aufruf und Antwort) zusammen,
// statt bei vollem Kontext das ganze Gespraech zu komprimieren. Das verhindert die grossen Schnitte,
// nach denen der Agent seinen urspruenglichen Auftrag erneut vorgesetzt bekommt.
// Die Einstellung landet als Umgebungsvariable in jedem Goose Kindprozess; Goose liest sie beim Start.
const SCHLUESSEL = 'gooseToolPair';

type Ablage = { getSetting(key: string): string | null };

// Werkseinstellung: an. Nur ein ausdrueckliches "off" schaltet ab.
export function an(db: Ablage): boolean {
  return db.getSetting(SCHLUESSEL) !== 'off';
}

// Schreibt die Einstellung in die Umgebung dieses Prozesses. Kindprozesse erben sie beim Start.
export function umgebungAnwenden(db: Ablage): boolean {
  const wert = an(db);
  process.env.GOOSE_TOOL_PAIR_SUMMARIZATION = wert ? 'true' : 'false';
  return wert;
}

// Was der laufende Goose Prozess tatsaechlich sieht. Weicht vom Wunsch ab, solange noch kein Neustart war.
export function umgebungAktiv(): boolean {
  return process.env.GOOSE_TOOL_PAIR_SUMMARIZATION === 'true';
}
