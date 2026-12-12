// Abschlussgate (Meta-Harness, Aufgabe 6).
// Warum: Der Abschlussbericht eines Umsetzers behauptet manchmal Änderungen, die im Diff nicht auftauchen. Dieses
// Gate vergleicht nur, was als Änderung behauptet wird, mit dem tatsächlichen Diff. Es ist bewusst vorsichtig: ein
// blosser Beispielpfad, ein verneinter Satz oder eine ausdrücklich unveränderte Datei ist keine Behauptung. Und es
// korrigiert höchstens einmal, es bricht nie ab (Review Focus 4).

// Dateiendungen, die als Code- oder Textdatei gelten.
const PFAD_MUSTER = /[A-Za-z0-9._/\-\\]+\.(?:ts|tsx|js|mjs|json|md|css|html|yml|yaml)(?![A-Za-z0-9_])/g;

// Verben, mit denen eine Änderung behauptet wird (deutsch und englisch).
const AENDERUNGSVERB =
  /\b(geändert|angepasst|erstellt|hinzugefügt|aktualisiert|entfernt|ersetzt|changed|updated|created|added|modified|removed)\b/i;

// Wörter, die eine Behauptung aufheben. Wortgrenzen, damit «notwendig» nicht als «not» gilt.
const VERNEINUNG = /\b(nicht|kein|keine|keinen|keinem|keiner|not|unchanged|unverändert)\b/i;

function normalisiere(pfad: string): string {
  return pfad.replace(/\\/g, '/').replace(/^\.\//, '');
}

// Zerlegt den Bericht in Sätze, damit ein verneinter Satz nicht die Behauptung im Nachbarsatz aufhebt.
function saetze(bericht: string): string[] {
  return bericht
    .split(/(?<=[.!?])\s+/)
    .flatMap((s) => s.split(/\r?\n/))
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

// Pfade, die in einem Satz mit Änderungsverb stehen und nicht verneint sind.
export function behaupteteDateien(bericht: string): string[] {
  const gefunden: string[] = [];
  for (const satz of saetze(bericht)) {
    if (!AENDERUNGSVERB.test(satz)) continue;
    if (VERNEINUNG.test(satz)) continue;
    const treffer = satz.match(PFAD_MUSTER) || [];
    for (const t of treffer) gefunden.push(normalisiere(t));
  }
  return [...new Set(gefunden)];
}

// Vergleicht die behaupteten Dateien mit dem Diff. Fehlt eine, entsteht ein Korrekturtext; sonst bleibt er leer.
export function pruefeAbschluss(
  bericht: string,
  diffDateien: string[],
): { fehlend: string[]; korrektur: string | null } {
  const diff = diffDateien.map(normalisiere);
  const fehlend = behaupteteDateien(bericht).filter(
    (behauptet) => !diff.some((d) => d === behauptet || d.endsWith('/' + behauptet)),
  );

  if (fehlend.length === 0) return { fehlend: [], korrektur: null };

  const liste = fehlend.join(', ');
  const korrektur =
    `Der Bericht nennt Dateien, die im Diff fehlen: ${liste}. ` +
    `Bitte diese Dateien tatsächlich ändern oder den Bericht berichtigen, damit Bericht und Änderung übereinstimmen.`;
  return { fehlend, korrektur };
}
