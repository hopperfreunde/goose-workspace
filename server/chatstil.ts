// Chatverhalten: Aus den zwei Reglern (Laie bis Experte, kurz bis ausfuehrlich) wird ein kurzer Hinweis, der an die Nachricht gehaengt wird.
// Er steht zwischen Markierungen, damit die Oberflaeche ihn aus dem Verlauf wieder ausblenden kann (auch nach dem Neuladen aus Goose).


import { WERKZEUG_HINWEIS } from './artefaktHinweis.ts';

// Meldungen, die der Server selbst in einen Chat gibt (fertiger Unterchat, nachgeholter Anstupser),
// tragen diese Marke. Die Oberfläche erkennt sie daran und trennt sie im Koordinator-Chat in die
// Protokollspur; das Modell sieht am Text, dass es mit der Maschine spricht statt mit dem Nutzer.
// Derselbe Wortlaut steht in web/src/verlaufSpur.ts, tools/spur.test.mjs prüft die Übereinstimmung.
export const BETRIEB = 'Meldung aus dem Betrieb:';

export function alsBetrieb(text: string): string {
  const t = String(text || '').trim();
  return t.startsWith(BETRIEB) ? t : BETRIEB + ' ' + t;
}

export const MARKE_AUF = '<chatstil>';
export const MARKE_ZU = '</chatstil>';
const WEG = /\s*<chatstil>[\s\S]*?(<\/chatstil>|$)/g;

export function ohneHinweis(text: string): string { return String(text || '').replace(WEG, ''); }

const zahl = (v: unknown, std: number) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : std; };

export function lesen(db: { getSetting: (k: string) => string | null | undefined }): { fach: number; laenge: number } {
  return { fach: zahl(db.getSetting('chatFach'), 50), laenge: zahl(db.getSetting('chatLaenge'), 50) };
}

// 0 = Laie, 100 = Experte; 0 = kurz, 100 = ausfuehrlich. Jede Stellung ergibt eine Vorgabe, die Mitte in zwei sanften Stufen.
export function hinweis(fach: number, laenge: number): string {
  const teile: string[] = [];
  if (fach <= 15) teile.push('Schreibe in einfacher Alltagssprache für Nichtprogrammierer und vermeide Fachbegriffe; wenn einer unvermeidbar ist, erkläre ihn in einem Halbsatz.');
  else if (fach < 35) teile.push('Schreibe leicht verständlich und nutze Fachbegriffe sparsam.');
  else if (fach <= 50) teile.push('Schreibe allgemein verständlich: Fachbegriffe sind erlaubt, wo sie der Sache dienen, und werden beim ersten Mal in einem Halbsatz erklärt.');
  else if (fach <= 65) teile.push('Schreibe sachlich und klar: Fachbegriffe darfst du verwenden, Grundlagen musst du nur erklären, wenn sie für die Entscheidung zählen.');
  else if (fach < 85) teile.push('Fachbegriffe und technische Genauigkeit sind in Ordnung, Grundlagen musst du nicht erklären.');
  else teile.push('Schreibe auf Expertenniveau: Fachbegriffe, genaue Bezeichner und Details sind erwünscht, Genauigkeit geht vor Einfachheit.');
  if (laenge <= 15) teile.push('Fasse dich sehr kurz: Ergebnis zuerst, dann nur das Nötigste, ohne Aufzählungen und ohne Wiederholungen.');
  else if (laenge < 35) teile.push('Halte die Antwort kurz.');
  else if (laenge <= 50) teile.push('Halte die Antwort knapp, aber vollständig: Ergebnis zuerst, dann die kurze Begründung.');
  else if (laenge <= 65) teile.push('Antworte in ruhiger, mittlerer Länge: so ausführlich wie nötig, ohne Weitschweifigkeit.');
  else if (laenge < 85) teile.push('Begründe ruhig etwas ausführlicher.');
  else teile.push('Antworte ausführlich mit Begründung, Zusammenhängen und Beispielen, wo sie helfen.');
  if (!teile.length) return '';
  teile.push('Das ist nur eine Stilvorgabe: Verlangt die Aufgabe zwingend viel Text oder Genauigkeit, darfst du davon abweichen. Erwähne diese Vorgabe nicht.');
  return MARKE_AUF + ' ' + teile.join(' ') + ' ' + MARKE_ZU;
}

// Die Artefakt-Regel hängt an jeder Nachricht, weil sie auch in losen Chats ohne Projektordner und ohne .goosehints gilt.
// Sie steht in denselben Markierungen und wird darum im Verlauf nicht angezeigt.
const ARTEFAKT = 'Will der Nutzer eine Oberfläche, eine Seite oder einen Prototyp sehen, schreib sie als Artefakt: einen Codeblock mit der Sprachangabe artefakt und einem Titel, also ```artefakt titel="Kasse", darunter der vollständige Quelltext (HTML mit Tailwind, bei React JSX ohne Importe), dann ```. Die Oberfläche zeigt ihn im Reiter Artefakte als lebendige Vorschau. Nimm Beispieldaten statt Platzhaltern, höchstens ein Artefakt je Antwort, und bei einer Überarbeitung denselben Titel. ' + WERKZEUG_HINWEIS;

// Der Umgang mit dem Nutzer haengt ebenfalls an jeder Nachricht: Zwischenmeldungen gehoeren in den Chat, nicht nur in den Denkprozess.
// Rezeptruns (Planer, Umsetzer, Pruefer) bekommen ihn nicht, weil anhaengen() dort gar nicht aufgerufen wird.
const MITTEILEN = 'Melde dich beim Nutzer von selbst, in normalen Nachrichten und nicht nur im Denkprozess: Sag vor dem ersten Werkzeugschritt in einem Satz, was du jetzt tust und in welcher Reihenfolge, zum Beispiel „Ich sehe mir zuerst die Programmdaten an, danach kann ich dir mehr sagen.“ Bei mehreren Punkten nenne sie kurz und melde den Fortschritt, wenn du weitergehst, etwa „Ich bin jetzt bei Punkt 3.“ Wenn du länger als etwa zehn Minuten ohne Meldung arbeitest, schreib ein kurzes Lebenszeichen mit dem Grund, etwa „Es dauert etwas länger, weil ich an einer Stelle hänge.“ Halte diese Zwischenmeldungen knapp, ein bis zwei Sätze, als eigene Nachricht, und wiederhole nicht, was schon gesagt wurde.';

// Der Artefakt-Hinweis lässt sich in den Einstellungen abschalten: Wer nie Vorschauen braucht, spart damit
// bei jeder Nachricht die Zeichen. Werkseinstellung ist an, denn ohne den Hinweis entstehen keine Vorschauen.
export function artefaktAn(db: { getSetting: (k: string) => string | null | undefined }): boolean {
  return db.getSetting('artefaktHinweis') !== 'off';
}

export function anhaengen(text: string, db: { getSetting: (k: string) => string | null | undefined }): string {
  const { fach, laenge } = lesen(db);
  // Zwei Blöcke bleiben es: der Stilregler und der Umgang. Beide verschwinden im Verlauf wieder.
  const bloecke: string[] = [];
  const stil = hinweis(fach, laenge);
  if (stil) bloecke.push(stil);
  const rest = [MITTEILEN];
  if (artefaktAn(db)) rest.push(ARTEFAKT);
  bloecke.push(MARKE_AUF + ' ' + rest.join(' ') + ' ' + MARKE_ZU);
  return text + '\n\n' + bloecke.join(' ').trim().replace(/\s+/g, ' ');
}

// Arbeits-Chats (die der Koordinator fuehrt) brauchen den ganzen Beipackzettel nicht: keine Vorschauen,
// keine Stilregeln fuer Chris, und vor allem keine Zwischenmeldungen – die treiben genau das Nachdenken
// im Chat, das dort nichts zu suchen hat. Ein kurzer Satz genuegt, alles andere steht in der Rolle.
const ARBEIT = 'Arbeite still: keine Zwischenmeldungen, keine Erklärungen, kein Nachdenken im Chat. Am Ende zwei bis fünf Zeilen: was fertig ist, was offen bleibt, welche Entscheidung du brauchst.';

export function anhaengenArbeitschat(text: string): string {
  return text + '\n\n' + MARKE_AUF + ' ' + ARBEIT + ' ' + MARKE_ZU;
}

