// Kurzzeile für einen Verbund: die erste inhaltliche Zeile eines Textes, ohne Überschrift, Aufzählungszeichen und Code.
// Eigene Datei, weil plan.ts dadurch unter seiner Größengrenze bleibt und die Regel nur an einer Stelle steht.
export function kurzAusText(text: string, max = 240): string {
  for (const roh of String(text || '').split(/\r?\n/)) {
    const z = roh.trim();
    if (!z || z.startsWith('#') || z.startsWith('```') || z.startsWith('|')) continue;
    return z.replace(/^[-*+–]\s*/, '').slice(0, max);
  }
  return '';
}
