// Regeln für Planerentwürfe (plan/entwurf.json), bevor agentctl sie importiert.
// Reine Prüfpakete («P04: Prüfung des gesamten Vorhabens») verdoppeln die Arbeit des Prüfers, der nach dem Ablauf ohnehin jedes
// Abnahmekriterium bestätigt. Sie werden hier entfernt; Abhängigkeiten auf sie fallen weg. Tests schreiben ist Codeänderung und bleibt.
// Konzept: plan/konzepte/planung-umbau-teil2.md, Abschnitt 4 (Zusatzbefund); Fahrplan S2.
import fs from 'node:fs';

const PRUEF_ANFANG = /^\s*(?:P\d+\s*[:.\-]\s*)?(?:abschlie(?:ß|ss)ende\s+|finale\s+|gesamt\w*\s+)?(prüf|pruef|überprüf|ueberpruef|verifi|kontroll|validier|abnahme|bestätig|bestaetig|test(?:en|lauf|s)?\b|qualitätssicherung|qs\b|review|sichtprüfung|end[- ]?to[- ]?end)/i;
const BAU = /\b(implementier|ergänz|ergaenz|anleg|erstell|schreib|füge|fuege|hinzufüg|hinzufueg|bau|änder|aender|behebe|beheb|korrigier|entfern|ersetz|refaktor|umbau|anpass|neue[nrs]?\s+test)/i;

export type Entwurfspaket = { id: string; ziel?: string; dateien?: string[]; abhaengig_von?: string[]; [k: string]: unknown };

// true, wenn das Paket nur prüfen soll und keine Codeänderung vorsieht.
export function istReinesPruefpaket(p: Entwurfspaket): boolean {
  const ziel = String(p?.ziel || '');
  if (!PRUEF_ANFANG.test(ziel)) return false;
  // «Tests für X schreiben», «Prüfung ergänzen» sind Arbeit am Code
  const rest = ziel.replace(PRUEF_ANFANG, '');
  return !BAU.test(rest);
}

// Entfernt reine Prüfpakete und bereinigt Abhängigkeiten. Bleibt nichts übrig, ist der Entwurf abzuweisen (fehler gesetzt).
export function bereinigen(entwurf: { pakete?: Entwurfspaket[] }): { pakete: Entwurfspaket[]; entfernt: Entwurfspaket[]; fehler: string } {
  const alle = Array.isArray(entwurf?.pakete) ? entwurf.pakete : [];
  const entfernt = alle.filter(istReinesPruefpaket);
  if (!entfernt.length) return { pakete: alle, entfernt, fehler: '' };
  const weg = new Set(entfernt.map((p) => p.id));
  const pakete = alle.filter((p) => !weg.has(p.id)).map((p) => {
    const ab = Array.isArray(p.abhaengig_von) ? p.abhaengig_von : [];
    // Hing ein Paket an einem Prüfpaket, erbt es dessen Abhängigkeiten, damit die Reihenfolge erhalten bleibt.
    const neu = new Set<string>();
    const erben = (id: string, tiefe = 0) => {
      if (!weg.has(id)) { neu.add(id); return; }
      if (tiefe > 20) return;
      const q = alle.find((x) => x.id === id); for (const d of (Array.isArray(q?.abhaengig_von) ? q!.abhaengig_von! : [])) erben(d, tiefe + 1);
    };
    for (const d of ab) erben(d);
    return { ...p, abhaengig_von: [...neu] };
  });
  return { pakete, entfernt, fehler: pakete.length ? '' : 'Der Plan enthält nur Pakete, die prüfen, und keines, das etwas ändert. Plane Pakete mit Codeänderungen; die Prüfung der Abnahmekriterien übernimmt der Prüfer nach dem Ablauf.' };
}

// Bereinigt plan/entwurf.json an Ort und Stelle. Liefert, was entfernt wurde, und einen Fehler, wenn nichts Bauendes bleibt.
export function bereinigeDatei(datei: string): { entfernt: Entwurfspaket[]; fehler: string } {
  let j: any; try { j = JSON.parse(fs.readFileSync(datei, 'utf8').replace(/^\uFEFF/, '')); } catch { return { entfernt: [], fehler: '' }; } // unlesbar: agentctl meldet das selbst
  const r = bereinigen(j);
  if (r.entfernt.length && !r.fehler) fs.writeFileSync(datei, JSON.stringify({ ...j, pakete: r.pakete }, null, 2) + '\n', 'utf8');
  return { entfernt: r.entfernt, fehler: r.fehler };
}

// Satz für den Revisionshinweis an den Planer und für die Planerregel im Rezept.
export const REGEL = 'Lege kein Paket an, das nur prüft, testet oder Abnahmekriterien bestätigt, ohne Code zu ändern. Die Prüfung aller Abnahmekriterien übernimmt der Prüfer nach dem Ablauf. Tests zu schreiben ist erlaubt und gehört in das Paket, das den Code ändert.';
