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

export function anhaengen(text: string, db: { getSetting: (k: string) => string | null | undefined }): string {
  const { fach, laenge } = lesen(db);
  const h = hinweis(fach, laenge);
  return h ? text + '\n\n' + h : text;
}

// Nutzernachrichten aus dem geladenen Verlauf, je messageId zusammengefasst, mit Goose Zeitstempel (Sekunden).
// Der Stilhintergrund wird dabei entfernt, er gehoert nicht zur Nachricht des Nutzers.
export function nutzernachrichten(events: any[]): { text: string; created: number | null }[] {
  const out: { id: string; text: string; created: number | null }[] = [];
  for (const ev of events) {
    if (ev?.sessionUpdate !== 'user_message_chunk') continue;
    const id = ev.messageId || 'x' + out.length;
    let m = out[out.length - 1];
    if (!m || m.id !== id) { m = { id, text: '', created: ev._meta?.goose?.created ?? null }; out.push(m); }
    if (ev.content?.type === 'text') m.text += ev.content.text;
  }
  for (const m of out) m.text = ohneHinweis(m.text);
  return out;
}
