// Reine Hilfen für die Liste der Vorschläge des Einschätzers (ohne Oberfläche, einzeln prüfbar).
// Regeln: Die Liste hat keine Obergrenze. Neue Vorschläge werden der Reihe nach hinten angehängt. Ein Vorschlag, den die neue
// Antwort unter gleichem Titel neu einschätzt, ersetzt den alten. Jeder Eintrag trägt eine feste Kennung (uid), damit
// Übernehmen und Zusammenführen nie auf verrutschte Listenplätze zeigen, auch wenn dazwischen etwas dazukommt.

export type Eintrag = { titel: string; abhaengig: string[]; abhaengigNeu: number[]; uid?: string; zu?: string | null };

const schluessel = (t: unknown) => String(t ?? '').toLowerCase().replace(/[^a-z0-9äöüß]+/g, ' ').trim();
let zaehler = 0;
export const neueUid = () => 'e' + Date.now().toString(36) + (++zaehler).toString(36);

export function mitUid<T extends Eintrag>(liste: T[]): T[] {
  return liste.map((d) => (d.uid ? d : { ...d, uid: neueUid() }));
}

// Streicht Einträge nach Listenplatz und zieht die Verweise «hängt ab von Platz n» nach.
// ersatz: für gestrichene Plätze die Kennung des echten Vorhabens, das daraus geworden ist (Verweis wird zur festen Abhängigkeit).
// umleiten: für gestrichene Plätze der Platz (vor dem Streichen) des Eintrags, der sie ersetzt.
function streiche<T extends Eintrag>(liste: T[], weg: Set<number>, ersatz = new Map<number, string>(), umleiten = new Map<number, number>()): T[] {
  const platz = new Map<number, number>(); let j = 0;
  liste.forEach((_d, i) => { if (!weg.has(i)) platz.set(i, j++); });
  return liste.filter((_d, i) => !weg.has(i)).map((d) => {
    const fest = d.abhaengigNeu.filter((x) => weg.has(x) && !umleiten.has(x)).map((x) => ersatz.get(x)).filter((x): x is string => !!x);
    const neuVerweis = d.abhaengigNeu.map((x) => (umleiten.has(x) ? umleiten.get(x)! : x)).map((x) => platz.get(x)).filter((x): x is number => x != null);
    return { ...d, abhaengig: [...new Set([...d.abhaengig, ...fest])], abhaengigNeu: [...new Set(neuVerweis)] };
  });
}

// Nach dem Übernehmen: die übernommenen Einträge verlassen die Liste. angelegt: Kennung des Eintrags -> Nummer des neuen Vorhabens.
export function entferne<T extends Eintrag>(liste: T[], uids: string[], angelegt: Record<string, string> = {}): T[] {
  const weg = new Set<number>(); const ersatz = new Map<number, string>();
  liste.forEach((d, i) => { if (d.uid && uids.includes(d.uid)) { weg.add(i); if (angelegt[d.uid]) ersatz.set(i, angelegt[d.uid]); } });
  return streiche(liste, weg, ersatz);
}

// Neue Antwort des Einschätzers in die bestehende Liste einarbeiten: alte zuerst (chronologisch), neue danach.
export function mische<T extends Eintrag>(alt: T[], neu: T[]): { liste: T[]; ersetzt: number } {
  const versatz = alt.length;
  const platzNeu = new Map<string, number>(); neu.forEach((d, m) => { const k = schluessel(d.titel); if (!platzNeu.has(k)) platzNeu.set(k, m); });
  const weg = new Set<number>(); const umleiten = new Map<number, number>();
  alt.forEach((d, i) => { const m = platzNeu.get(schluessel(d.titel)); if (m != null) { weg.add(i); umleiten.set(i, versatz + m); } });
  const alle = [...alt, ...mitUid(neu).map((d) => ({ ...d, abhaengigNeu: d.abhaengigNeu.map((x) => x + versatz) }))];
  return { liste: streiche(alle, weg, new Map(), umleiten), ersetzt: weg.size };
}

// Übernehmen in Runden: Eine Runde nimmt alle gewählten Einträge mit demselben Bezug (zu = Nachbesserung zu Nr. x). Die Verweise
// «hängt ab von Platz n» werden auf die Plätze innerhalb der Runde umgerechnet, denn der Server kennt nur die Einträge, die er in
// dieser Runde bekommt. Verweise auf Einträge, die in einer früheren Runde schon angelegt wurden, werden zu festen Abhängigkeiten
// (angelegt: Kennung -> Nummer des neuen Vorhabens). Verweise auf Einträge, die gar nicht übernommen werden, entfallen.
export function naechsteRunde<T extends Eintrag>(liste: T[], uids: string[], angelegt: Record<string, string> = {}): { zu: string | null; uids: string[]; entries: T[] } | null {
  const offen = liste.filter((d) => d.uid && uids.includes(d.uid) && !angelegt[d.uid]);
  if (!offen.length) return null;
  const zu = offen[0].zu || null;
  const runde = offen.filter((d) => (d.zu || null) === zu);
  const platzInRunde = new Map<string, number>(); runde.forEach((d, i) => platzInRunde.set(d.uid!, i));
  const entries = runde.map((d) => {
    const fest = [...d.abhaengig]; const neu: number[] = [];
    for (const x of d.abhaengigNeu) {
      const ziel = liste[x]; if (!ziel?.uid) continue;
      if (angelegt[ziel.uid]) fest.push(angelegt[ziel.uid]);
      else if (platzInRunde.has(ziel.uid)) neu.push(platzInRunde.get(ziel.uid)!);
    }
    return { ...d, abhaengig: [...new Set(fest)], abhaengigNeu: [...new Set(neu)] };
  });
  return { zu, uids: runde.map((d) => d.uid!), entries };
}

// Gespeicherte Listen aus älteren Ständen: Kennungen ergänzen und den früheren Bezug der ganzen Liste auf die Einträge übertragen.
export function normiere<T extends Eintrag>(liste: T[], zuAlt?: string | null): T[] {
  return mitUid(liste).map((d) => (zuAlt && d.zu === undefined ? { ...d, zu: zuAlt } : d));
}
