// Deutung und Einordnung einer Eingabe aus dem Feld im Reiter Stand.
// Reine Rechnung: Was ist es (Frage, Auftrag, Idee), und wohin gehört es (Thema, Gewicht)?
// Der Modellaufruf bleibt beim Aufrufer (routen/register.ts); hier stehen nur die Nachrichten und die Prüfung der Antwort.

export type Deutung = { art: 'frage' | 'auftrag' | 'idee'; sicher: boolean; warum: string };

const FRAGEWORT = /^(was|wie|wo|wohin|woher|wann|warum|wieso|weshalb|wer|wen|wem|welche[rsn]?|haben|hat|gibt|ist|sind|kann|können|soll|sollen|muss|müssen|darf|dürfen|gilt|steht|kommt|braucht|fehlt)\b/i;
const AUFTRAGSWORT = /^(bitte|bearbeite|starte|start|mach|baue|bau|prüfe|pruefe|plane|setz|setze|schreibe|ändere|aendere|nimm|erledige|übernimm|uebernimm|implementiere|ergänze|erganze|repariere|korrigiere|lies|sieh)\b/i;

// Deutung nach der Form des Satzes. Fragen enden mit «?» oder beginnen mit einem Fragewort; Aufträge beginnen mit
// einer Aufforderung. Alles andere ist eine Idee. Unsicher wird es, wenn der Satz sehr kurz ist oder ein Fragezeichen
// mitten im Satz steht und kein Fragewort am Anfang: dann landet er im Eingang, statt falsch einsortiert zu werden.
export function deuten(text: string): Deutung {
  const t = String(text || '').trim();
  if (!t) return { art: 'idee', sicher: false, warum: 'Der Satz ist leer.' };
  const frageZeichen = t.endsWith('?');
  if (frageZeichen || FRAGEWORT.test(t)) {
    return { art: 'frage', sicher: true, warum: frageZeichen ? 'Der Satz endet mit einem Fragezeichen.' : 'Der Satz beginnt mit einem Fragewort.' };
  }
  if (AUFTRAGSWORT.test(t)) return { art: 'auftrag', sicher: true, warum: 'Der Satz beginnt mit einer Aufforderung.' };
  if (t.length < 12) return { art: 'idee', sicher: false, warum: 'Der Satz ist zu kurz, um ihn sicher als Idee zu lesen.' };
  return { art: 'idee', sicher: true, warum: 'Der Satz beschreibt etwas, das noch nicht festgehalten ist.' };
}

// Nachrichten an den Einschätzer: ein knapper Auftrag, nur einordnen, nichts erfinden. Er bekommt die vorhandenen
// Themen und die offenen Einträge als Anhaltspunkte, damit er einordnet statt neue Themen zu erfinden.
export function buildMessages(text: string, themen: string[], offene: { titel: string; thema: string }[]) {
  const sys = 'Du ordnest eine Notiz in das Register eines Softwareprojekts ein. Antworte nur mit einem JSON Objekt. '
    + 'Form: {"thema": "...", "gewicht": "jetzt"|"spaeter"|"ueberholt", "grund": "ein Satz", "sicher": true|false}. '
    + 'Das Thema muss eines der vorhandenen Themen sein, wenn eines passt. Erfinde kein neues Thema, ausser die Notiz '
    + 'passt wirklich zu keinem. "sicher" ist false, wenn du zwischen zwei Themen schwankst.';
  const liste = 'Vorhandene Themen: ' + (themen.length ? themen.join(', ') : 'Allgemein') + '.';
  const offen = offene.length
    ? 'Offene Einträge als Anhaltspunkt: ' + offene.slice(0, 40).map((e) => e.titel + ' (' + e.thema + ')').join('; ') + '.'
    : 'Es gibt noch keine offenen Einträge.';
  return [
    { role: 'system', content: sys },
    { role: 'user', content: liste + '\n' + offen + '\n\nNotiz: ' + text.slice(0, 1500) },
  ];
}

// Antwort prüfen. Ein Thema, das nicht in der Liste steht, wird verworfen (dann gilt «Allgemein»).
export function einordnung(raw: any, themen: string[]): { thema: string; gewicht: 'jetzt' | 'spaeter' | 'ueberholt'; grund: string; sicher: boolean } | null {
  if (!raw || typeof raw !== 'object') return null;
  const gewaehlt = String(raw.thema || '').trim();
  const thema = themen.find((t) => t.toLowerCase() === gewaehlt.toLowerCase()) || (themewahl(gewaehlt, themen) ?? 'Allgemein');
  const g = String(raw.gewicht || '').trim();
  const gewicht = g === 'spaeter' || g === 'ueberholt' ? g : 'jetzt';
  const grund = String(raw.grund || '').replace(/\s+/g, ' ').trim().slice(0, 300) || 'vom Einschätzer eingeordnet';
  return { thema, gewicht, grund, sicher: raw.sicher !== false };
}

// Weiche Zuordnung: enthält ein vorhandenes Thema im Text? Das ist die Rückfallebene ohne Modell.
export function themewahl(text: string, themen: string[]): string | null {
  const t = String(text || '').toLowerCase();
  let best: { th: string; n: number } | null = null;
  for (const th of themen) {
    const worte = th.toLowerCase().split(/[^a-zäöüß0-9]+/).filter((w) => w.length > 3);
    const n = worte.filter((w) => t.includes(w)).length;
    if (n && (!best || n > best.n)) best = { th, n };
  }
  return best ? best.th : null;
}
