// Gate-Schalter (Meta-Harness, Aufgabe 8).
// Warum: Die vier Gates sollen einzeln ein- und ausgeschaltet werden können, ohne dass ein alter Stand bricht.
// Fehlt der Schlüssel `gates` oder ein einzelner Wert, gilt das Gate als AUS (Review Focus 5). Die Einstellung liegt
// als JSON-Text in der Tabelle settings (Befund 8), deshalb arbeitet diese Datei nur mit Text, nie mit der Datenbank.

export type Gates = {
  schleifenbremse: boolean;
  jsonReparatur: boolean;
  abschluss: boolean;
  schnappschuss: boolean;
};

export const ALLES_AUS: Gates = {
  schleifenbremse: false,
  jsonReparatur: false,
  abschluss: false,
  schnappschuss: false,
};

const NAMEN: (keyof Gates)[] = ['schleifenbremse', 'jsonReparatur', 'abschluss', 'schnappschuss'];

// Nur ein ausdrückliches `true` schaltet ein. Alles andere (fehlend, "ja", 1, kaputtes JSON) bleibt aus.
export function leseGates(roh: string | null | undefined): Gates {
  const aus: Gates = { ...ALLES_AUS };
  if (!roh) return aus;
  let o: unknown;
  try {
    o = JSON.parse(roh);
  } catch {
    return aus;
  }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return aus;
  for (const name of NAMEN) aus[name] = (o as Record<string, unknown>)[name] === true;
  return aus;
}

// Voreinstellung als Text, falls die Einstellung einmal angelegt werden soll: alle vier aus.
export function gatesAlsText(): string {
  return JSON.stringify(ALLES_AUS);
}
