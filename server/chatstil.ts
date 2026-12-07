// Chatverhalten: Aus den zwei Reglern (Laie bis Experte, kurz bis ausfuehrlich) wird ein kurzer Hinweis, der an die Nachricht gehaengt wird.
// Er steht zwischen Markierungen, damit die Oberflaeche ihn aus dem Verlauf wieder ausblenden kann (auch nach dem Neuladen aus Goose).


export const MARKE_AUF = '<chatstil>';
export const MARKE_ZU = '</chatstil>';
const WEG = /\s*<chatstil>[\s\S]*?<\/chatstil>/g;

export function ohneHinweis(text: string): string { return String(text || '').replace(WEG, ''); }

const zahl = (v: unknown, std: number) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : std; };

export function lesen(db: { getSetting: (k: string) => string | null | undefined }): { fach: number; laenge: number } {
  return { fach: zahl(db.getSetting('chatFach'), 50), laenge: zahl(db.getSetting('chatLaenge'), 50) };
}

// 0 = Laie, 100 = Experte; 0 = kurz, 100 = ausfuehrlich. Die Mitte (35 bis 65) aendert nichts.
export function hinweis(fach: number, laenge: number): string {
  const teile: string[] = [];
  if (fach <= 15) teile.push('Schreibe in einfacher Alltagssprache für Nichtprogrammierer und vermeide Fachbegriffe; wenn einer unvermeidbar ist, erkläre ihn in einem Halbsatz.');
  else if (fach < 35) teile.push('Schreibe leicht verständlich und nutze Fachbegriffe sparsam.');
  else if (fach >= 85) teile.push('Schreibe auf Expertenniveau: Fachbegriffe, genaue Bezeichner und Details sind erwünscht, Genauigkeit geht vor Einfachheit.');
  else if (fach > 65) teile.push('Fachbegriffe und technische Genauigkeit sind in Ordnung, Grundlagen musst du nicht erklären.');
  if (laenge <= 15) teile.push('Fasse dich sehr kurz: Ergebnis zuerst, dann nur das Nötigste, ohne Aufzählungen und ohne Wiederholungen.');
  else if (laenge < 35) teile.push('Halte die Antwort kurz.');
  else if (laenge >= 85) teile.push('Antworte ausführlich mit Begründung, Zusammenhängen und Beispielen, wo sie helfen.');
  else if (laenge > 65) teile.push('Begründe ruhig etwas ausführlicher.');
  if (!teile.length) return '';
  teile.push('Das ist nur eine Stilvorgabe: Verlangt die Aufgabe zwingend viel Text oder Genauigkeit, darfst du davon abweichen. Erwähne diese Vorgabe nicht.');
  return MARKE_AUF + ' ' + teile.join(' ') + ' ' + MARKE_ZU;
}

// Die Artefakt-Regel hängt an jeder Nachricht, weil sie auch in losen Chats ohne Projektordner und ohne .goosehints gilt.
// Sie steht in denselben Markierungen und wird darum im Verlauf nicht angezeigt.
const ARTEFAKT = 'Will der Nutzer eine Oberfläche, eine Seite oder einen Prototyp sehen, schreib sie als Artefakt: einen Codeblock mit der Sprachangabe artefakt und einem Titel, also ```artefakt titel="Kasse", darunter der vollständige Quelltext (HTML mit Tailwind, bei React JSX ohne Importe), dann ```. Die Oberfläche zeigt ihn im Reiter Artefakte als lebendige Vorschau. Nimm Beispieldaten statt Platzhaltern, höchstens ein Artefakt je Antwort, und bei einer Überarbeitung denselben Titel.';

export function anhaengen(text: string, db: { getSetting: (k: string) => string | null | undefined }): string {
  const { fach, laenge } = lesen(db);
  const h = hinweis(fach, laenge) + ' ' + MARKE_AUF + ' ' + ARTEFAKT + ' ' + MARKE_ZU;
  return text + '\n\n' + h.trim().replace(/\s+/g, ' ');
}

