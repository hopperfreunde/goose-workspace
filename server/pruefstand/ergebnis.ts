// Was ein Messlauf als Ergebnis liefert und wie mehrere Messungen zu einem Urteil zusammengefasst werden. Hier steht
// nur Rechnung, kein Prozess: wer wissen will, wie aus einzelnen Aufgaben ein Ergebnis und aus mehreren Durchgängen
// ein Mittel wird, liest diese Datei und muss den Sandkasten nicht öffnen.

// «solo» markiert den Einzelgänger: ein Agent, ein Modell, keine Rollenteilung. Er ist der Vergleichsmaßstab für die
// Frage, ob sich die Aufteilung in Planer, Umsetzer und Prüfer überhaupt rechnet – ein Kandidat zur Übernahme ist er
// nie, deshalb steht er außerhalb des Urteils.
export type Variante = { slug: string; name: string; herkunft: 'jetzt' | 'hueter' | 'ablage' | 'rueckprobe' | 'vergleich'; key?: string; dateien: Record<string, string>; solo?: boolean };
export type AufgabeTeil = { id: string; name: string; ok: boolean; punkte: number; dauer: number; versuche: number; pakete: number; fehler?: string; beleg?: string; treffer?: number; modellstand?: string; fehlerklasse?: 'INFRA' | 'MODELL' | 'UNKLAR'; gewertet?: boolean };
// «tokens» ist der Verbrauch während dieses Durchgangs, aus dem LiteLLM-Protokoll gelesen. Er entscheidet nicht über
// den Sieg – das tut die Trefferquote –, sondern hat ein Veto: eine Fassung, die eine Aufgabe häufiger besteht, aber
// dafür ein Vielfaches kostet, ist im Alltag kein Fortschritt.
// «vorab» markiert einen Lauf, der nach dem Fehlschlag der leichtesten Stufe abgebrochen wurde. Er ist fertig
// gemessen und kein Abbruch: die leichteste Stufe ist die Schwelle, wer sie nicht besteht, besteht keine höhere.
// «teilweise» markiert eine Nachmessung, die nur die strittigen Stufen gespielt hat. Sie zählt für das Urteil je
// Aufgabe, aber nicht für die Anzeige des ganzen Laufs: dort fehlten ihr sonst die übrigen Stufen, und die Fassung sähe
// schlechter aus, als sie ist.
export type Ergebnis = {
  variante: string; slug: string; herkunft?: string; ok: boolean; punkte: number; dauer: number; versuche: number;
  pakete: number; fehler?: string; beleg?: string; abgebrochen?: boolean; vorab?: boolean; teilweise?: boolean;
  aufgaben?: AufgabeTeil[]; durchgaenge?: number; treffer?: number; tokens?: number;
  // Die Zahl der geänderten Codezeilen (server/pruefstand/umfang.ts). Sie rauscht nicht wie Tokens und Zeit und ist
  // deshalb der einzige Aufwandswert, der schon nach wenigen Durchgängen einen Unterschied belegen kann.
  umfang?: number;
  // Gleich zu gleich messen (Aufgabe 3): welcher Modellstand in diesem Versuch geantwortet hat, wie ein Fehlschlag
  // einzuordnen ist (INFRA wiederholen und nicht werten, MODELL werten) und ob er als Messwert zählt.
  modellstand?: string; fehlerklasse?: 'INFRA' | 'MODELL' | 'UNKLAR'; gewertet?: boolean;
  // Die Kennung des Prüfstandslaufs, in dem diese Messung entstand. Zwei Fassungen lassen sich nur vergleichen, wenn
  // sie im selben Lauf gemessen wurden; daran hängt das Urteil (server/pruefstand/streuung.ts).
  lauf?: string;
};

// Punkte: bestanden zählt vor allem, dann wenige Versuche, dann Tempo. Die Abstände sind absichtlich klein, damit
// kein Rezept durch bloßes Schnellsein gewinnt.
export function punkte(ok: boolean, versuche: number, dauer: number) {
  return (ok ? 100 : 0) - Math.min(6, versuche) * 6 - Math.min(20, Math.round(dauer / 60000));
}

export const teil = (r: Ergebnis): AufgabeTeil => ({
  id: r.slug, name: r.variante, ok: r.ok, punkte: r.punkte, dauer: r.dauer, versuche: r.versuche, pakete: r.pakete,
  fehler: r.fehler, beleg: r.beleg, modellstand: r.modellstand, fehlerklasse: r.fehlerklasse, gewertet: r.gewertet,
});

// Das Ergebnis eines Laufs aus den gemessenen Aufgaben. Wird an zwei Stellen gebraucht: am Ende des ganzen Laufs und
// beim Vorab-Abbruch nach der leichtesten Stufe. «vorab» markiert den zweiten Fall, damit ein kurzer Lauf in der
// Anzeige nicht wie ein vollständiger aussieht.
export function zusammen(teile: Ergebnis[], v: Variante, vorab = false, teilweise = false): Ergebnis {
  const ok = teile.every((r) => r.ok);
  const dauer = teile.reduce((s, r) => s + r.dauer, 0);
  const versuche = teile.reduce((s, r) => s + r.versuche, 0);
  const schlecht = teile.find((r) => !r.ok);
  return {
    variante: v.name, slug: v.slug, herkunft: v.herkunft, ok,
    // Die Punkte sind die Summe der Aufgaben, nicht eine Neuberechnung über den ganzen Lauf: so bleibt sichtbar, wie
    // nah eine Fassung an der nächsten Aufgabe war, statt dass jeder Fehlschlag gleich aussieht.
    punkte: teile.reduce((s, r) => s + r.punkte, 0), dauer, versuche,
    pakete: teile.reduce((s, r) => s + r.pakete, 0), treffer: teile.filter((t) => t.ok).length,
    tokens: teile.reduce((s, r) => s + (r.tokens || 0), 0),
    ...(teile.some((r) => r.umfang != null) ? { umfang: teile.reduce((s, r) => s + (r.umfang || 0), 0) } : {}),
    ...(vorab ? { vorab: true } : {}),
    ...(teilweise ? { teilweise: true } : {}),
    // Ein Stand gilt nur, wenn ihn alle Versuche des Laufs teilen. Sonst bleibt er weg und der Lauf wird mit nichts
    // verglichen – ein gemittelter Stand würde eine Vergleichbarkeit behaupten, die es nicht gibt.
    modellstand: teile.length && teile.every((r) => r.modellstand && r.modellstand === teile[0].modellstand) ? teile[0].modellstand : undefined,
    // Zählt der ganze Lauf als Messwert? Nur wenn jeder Versuch gewertet wurde; ein nicht gewerteter Versuch (INFRA
    // nach den Wiederholungen) macht die Quote des Laufs unbrauchbar, nicht die des Versuchs.
    gewertet: teile.every((r) => r.gewertet !== false),
    fehler: schlecht ? '[' + schlecht.variante + '] ' + (schlecht.fehler || 'nicht bestanden') : undefined,
    beleg: schlecht?.beleg,
    aufgaben: teile.map(teil),
  };
}

// Wie viele Aufgaben eine Fassung besteht. Das ist die Größe, an der Fortschritt gemessen wird: eine Fassung, die
// eine zusätzliche Aufgabe besteht, ist besser, auch wenn sie langsamer ist.
export function bestanden(r: Ergebnis): number { return (r.aufgaben || []).filter((t) => t.ok).length; }

// Kein Rückfall: die Kandidatin besteht in diesem Durchgang keine Aufgabe seltener als die jetzige Fassung. Damit
// lässt sich ein Gleichstand von einem verdeckten Verlust unterscheiden – zwei Fassungen können dieselbe Anzahl
// Aufgaben bestehen und trotzdem verschiedene. Eine Aufgabe, die nur auf einer Seite gemessen wurde, zählt nicht als
// Rückfall; der Vergleich der Anzahl fängt den Fall auf.
export function keinRueckfall(ist: Ergebnis, kand: Ergebnis): boolean {
  if (bestanden(kand) < bestanden(ist)) return false;
  const a = ist.aufgaben || [];
  const b = kand.aufgaben || [];
  if (!a.length || !b.length) return true;
  return a.every((x) => { const y = b.find((t) => t.id === x.id); return !y || !x.ok || !!y.ok; });
}

// Mehrere Messungen derselben Fassung zu einem Ergebnis zusammenfassen: Punkte und Zeiten als Mittel, «bestanden»
// nur, wenn jeder Durchgang bestanden wurde. Ein einzelner Glückstreffer wird damit kein Fortschritt. Ein Lauf, der
// vorab nach der leichtesten Stufe endete, zählt für die nicht gemessenen Aufgaben als nicht bestanden.
export function mittel(rs: Ergebnis[]): Ergebnis {
  if (!rs.length) throw new Error('keine Messung');
  if (rs.length === 1) return rs[0];
  const n = rs.length;
  const m = (f: (r: Ergebnis) => number) => Math.round(rs.reduce((s, r) => s + f(r), 0) / n);
  // Die Aufgabenliste der längsten Messung gibt die Reihenfolge vor. Ein Lauf, der nach dem Fehlschlag der leichtesten
  // Stufe vorab endete, darf die übrigen Aufgaben nicht aus dem Mittelwert drücken: was er nicht gemessen hat, ist
  // nicht bestanden, und das steht dann als «nicht in jedem Durchgang bestanden» da. Nachgeschlagen wird über die id
  // der Aufgabe und nicht über die Stelle, damit ein kurzer Lauf die Reihenfolge nicht verschiebt.
  const jeAufgabe = (r: Ergebnis, id: string) => (r.aufgaben || []).find((x) => x.id === id);
  const lang = rs.reduce((b, r) => ((r.aufgaben || []).length > (b.aufgaben || []).length ? r : b), rs[0]);
  const teile: AufgabeTeil[] = (lang.aufgaben || []).map((t) => {
    const je = rs.map((r) => jeAufgabe(r, t.id)).filter(Boolean) as AufgabeTeil[];
    const schlecht = je.find((x) => !x.ok);
    const alle = je.length === n && je.every((x) => x.ok);
    return {
      ...t,
      ok: alle,
      punkte: m((r) => jeAufgabe(r, t.id)?.punkte || 0),
      dauer: m((r) => jeAufgabe(r, t.id)?.dauer || 0),
      versuche: m((r) => jeAufgabe(r, t.id)?.versuche || 0),
      pakete: je.length ? Math.max(...je.map((x) => x.pakete)) : t.pakete,
      treffer: je.filter((x) => x.ok).length,
      fehler: alle ? undefined : (schlecht?.fehler || 'in einem Durchgang nicht bestanden'),
      beleg: alle ? undefined : schlecht?.beleg,
    };
  });
  const schlecht = teile.find((t) => !t.ok);
  return {
    ...rs[0],
    ok: rs.every((r) => r.ok),
    punkte: m((r) => r.punkte),
    dauer: m((r) => r.dauer),
    versuche: m((r) => r.versuche),
    pakete: m((r) => r.pakete),
    tokens: m((r) => r.tokens || 0),
    fehler: schlecht ? '[' + schlecht.name + '] ' + (schlecht.fehler || 'nicht bestanden') : undefined,
    beleg: schlecht?.beleg,
    abgebrochen: undefined,
    // Nur wenn jede Messung vorab endete, ist auch das Mittel ein Vorab-Ergebnis.
    vorab: rs.every((r) => !!r.vorab) || undefined,
    aufgaben: teile,
    durchgaenge: n,
    // Wie viele Aufgaben im Mittel je Durchgang bestanden wurden: das Maß, an dem das Urteil hängt, damit es in der
    // Anzeige neben den Punkten steht.
    treffer: m((r) => bestanden(r)),
  };
}
