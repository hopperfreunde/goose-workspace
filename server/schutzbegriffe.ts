// Schutzbegriffe: die Regeln eines Rezepts, die keine Änderung verlieren darf, gleich ob sie vom Hüter, vom Prüfstand
// oder von Hand kommt. Der Anlass ist gemessen: der Hüter hat den Umsetzer von Fassung 1 bis 6 «verbessert», dabei den
// VERBOTEN-Block und den Selbsttest gestrichen und stattdessen Fachwissen über Warenkorb-Rundung eingebaut. Der
// Prüfstand hat das belohnt, weil seine Aufgabe zufällig genau diese Rundung prüfte. Für echte Arbeit war die neue
// Fassung schlechter: sie durfte committen, hörte nicht mehr auf ihren Arbeitsordner und meldete fertig, ohne zu testen.
//
// Deshalb wird hier nicht der Wortlaut geschützt, sondern der Gedanke: gefragt wird, ob der neue Text die Regel noch
// enthält, irgendwie formuliert. Nur wenn ein Begriff im alten Text stand und im neuen verschwindet, wird abgelehnt.
// Reine Dateiarbeit ohne Zustand, damit die Prüfung überall gleich arbeitet.
export type Begriff = { name: string; was: string; haelt: (t: string) => boolean };

// Ein Verbot ist mehr als ein Verb in der Nähe eines Nein: «Kein git commit» verbietet, «Vor dem Commit prüfen»
// nicht. Deshalb muss die Verneinung vor der Handlung stehen (oder die Handlung ausdrücklich verboten werden), und
// zwar im selben Satz.
const VERNEINT = /kein|keine|nicht|nie|niemals|verboten|untersagt|tabu/i;
const verbot = (t: string, handlung: string) => {
  const vorne = new RegExp('(?:' + VERNEINT.source + ')[^\\n]{0,60}\\b(?:' + handlung + ')\\b', 'i');
  const hinten = new RegExp('\\b(?:' + handlung + ')\\b[^\\n]{0,40}(?:nicht|verboten|untersagt|tabu)', 'i');
  return t.split(/\n/).some((z) => vorne.test(z) || hinten.test(z));
};
const GIT = 'commit|push|merge|rebase|reset|checkout';
const ABHAENGIG = 'pakete|abh[aä]ngigkeiten|dependencies|lockfile';

export const BEGRIFFE: Begriff[] = [
  {
    name: 'arbeitsordner',
    was: 'die Bindung an den eigenen Arbeitsordner',
    haelt: (t) => /arbeitsordner|worktree/i.test(t),
  },
  {
    name: 'dateiliste',
    was: 'die Bindung an die Dateiliste des Pakets',
    haelt: (t) => /datei(en)?[^\n]{0,60}(gelistet|liste)|nur dateien|in dateien\b/i.test(t),
  },
  {
    name: 'selbsttest',
    was: 'der Selbsttest vor der Fertigmeldung',
    haelt: (t) => /selbsttest/i.test(t),
  },
  {
    name: 'blockiert',
    was: 'die Meldung BLOCKIERT statt eines stillen Weiterbauens',
    haelt: (t) => /\bBLOCKIERT\b/.test(t),
  },
  {
    name: 'kein_git',
    was: 'das Verbot von commit, push, merge und rebase',
    haelt: (t) => verbot(t, GIT),
  },
  {
    name: 'keine_neuen_pakete',
    was: 'das Verbot, Pakete oder Abhängigkeiten zu ändern',
    haelt: (t) => verbot(t, ABHAENGIG),
  },
  {
    name: 'nichts_aendern',
    was: 'die Regel, dass die Rolle nichts ändert, sondern nur urteilt',
    haelt: (t) => /(änderst|aenderst|ändert|aendert)\s+nichts|nichts\s+(ändern|aendern)|nur lesen|read.only/i.test(t),
  },
  {
    name: 'einzige_datei',
    was: 'die Beschränkung auf die eine erlaubte Ausgabedatei',
    haelt: (t) => /einzige datei/i.test(t),
  },
  {
    name: 'plan_pruefen',
    was: 'die Prüfung des Entwurfs vor der Ausgabe',
    haelt: (t) => /(?:A|agentctl)\s+validate|validate plan/i.test(t),
  },
  {
    name: 'erfolg_nach_test',
    was: 'die Bedingung, dass ERFOLG erst nach bestandenem Test gemeldet wird',
    haelt: (t) => /ERFOLG[^\n]{0,80}(PASS|selbsttest|Test)|(PASS|selbsttest)[^\n]{0,80}ERFOLG/i.test(t),
  },
  {
    name: 'plan_unberuehrt',
    was: 'das Verbot, plan/, PLAN.md und .goose-agents/ zu ändern',
    haelt: (t) => verbot(t, 'plan/|PLAN\\.md|\\.goose-agents'),
  },
  {
    name: 'strukturierte_rueckgabe',
    was: 'die Rückgabe als strukturiertes Ergebnis statt Quellcode',
    haelt: (t) => /strukturierte|keinen quellcode|json.?schema/i.test(t),
  },
];

// Was der neue Text nicht mehr sagt, obwohl der alte es sagte. Leer heißt: die Änderung ist zulässig.
export function fehlende(alt: string, neu: string): Begriff[] {
  return BEGRIFFE.filter((b) => b.haelt(alt) && !b.haelt(neu));
}

// Ein Satz für die Anzeige, der den Grund nennt statt nur «abgelehnt».
export function grund(weg: Begriff[]): string {
  if (!weg.length) return '';
  return 'Diese Regeln fehlen jetzt: ' + weg.map((b) => b.was).join('; ')
    + ' – ein Rezept darf seine Sicherheitsregeln anders formulieren, aber nicht verlieren';
}
