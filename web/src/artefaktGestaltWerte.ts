// Die Änderungsliste der Leinwand: Was im Gestaltungsmodus verschoben oder in der Größe verändert wurde, wird hier
// gesammelt, lesbar beschrieben und dem Auftrag an den Chat beigelegt. Reine Rechnerei ohne Anzeige, damit sie sich
// prüfen lässt (tools/artefakt.test.mjs). Die Anzeige macht ArtefaktWerkzeug.tsx.
export type GestaltAenderung = {
  selector: string;
  tag: string;
  text: string;
  dx: number;
  dy: number;
  breite: number;
  hoehe: number;
  altBreite: number;
  altHoehe: number;
};

// Eine Meldung aus dem Rahmen wird zur Änderung. Fehlende Zahlen werden zu 0, damit nie «NaN» im Auftrag steht.
export function ausMeldung(d: any): GestaltAenderung {
  const n = (v: any) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0);
  return {
    selector: String(d?.selector || ''),
    tag: String(d?.tag || ''),
    text: String(d?.text || ''),
    dx: n(d?.dx), dy: n(d?.dy),
    breite: n(d?.breite), hoehe: n(d?.hoehe),
    altBreite: n(d?.altBreite), altHoehe: n(d?.altHoehe),
  };
}

// Dasselbe Element nur einmal führen: Die letzte Lage gilt, die ursprüngliche Größe bleibt die erste.
export function merkeLage(liste: GestaltAenderung[], neu: GestaltAenderung): GestaltAenderung[] {
  if (!neu.selector) return liste;
  const alt = liste.find((x) => x.selector === neu.selector);
  const eintrag = alt ? { ...neu, altBreite: alt.altBreite || neu.altBreite, altHoehe: alt.altHoehe || neu.altHoehe } : neu;
  return [...liste.filter((x) => x.selector !== neu.selector), eintrag];
}

// «um 24 px nach rechts und 8 px nach unten verschoben», «Größe 320 × 180 statt 1180 × 40 px».
function richtung(v: number, achse: 'x' | 'y'): string {
  const n = Math.abs(v);
  if (!n) return '';
  return n + ' px nach ' + (achse === 'x' ? (v > 0 ? 'rechts' : 'links') : (v > 0 ? 'unten' : 'oben'));
}

export function lageText(a: GestaltAenderung): string {
  const teile: string[] = [];
  const waagerecht = richtung(Number(a.dx) || 0, 'x');
  const senkrecht = richtung(Number(a.dy) || 0, 'y');
  if (waagerecht && senkrecht) teile.push('um ' + waagerecht + ' und ' + senkrecht + ' verschoben');
  else if (waagerecht) teile.push('um ' + waagerecht + ' verschoben');
  else if (senkrecht) teile.push('um ' + senkrecht + ' verschoben');
  const anders = a.breite !== a.altBreite || a.hoehe !== a.altHoehe;
  if (anders) teile.push('Größe ' + a.breite + ' × ' + a.hoehe + ' px statt ' + a.altBreite + ' × ' + a.altHoehe + ' px');
  return teile.length ? teile.join(', ') : 'ohne sichtbare Änderung';
}

// Der Abschnitt für den Auftrag an den Chat. Leere Liste heißt: kein Abschnitt.
export function gestaltAbschnitt(liste: GestaltAenderung[]): string[] {
  const da = (liste || []).filter((a) => a.selector && (a.dx || a.dy || a.breite !== a.altBreite || a.hoehe !== a.altHoehe));
  if (!da.length) return [];
  const z: string[] = ['## Angefasste Elemente', '', 'Diese Elemente wurden in der Vorschau verschoben oder in der Größe verändert:'];
  da.forEach((a) => {
    const art = a.tag ? '<' + a.tag + '>' : 'Element';
    z.push('- ' + art + (a.text ? ' mit der Beschriftung „' + a.text + '“' : '') + ': ' + lageText(a) + '. Stelle im Quelltext: `' + a.selector + '`');
  });
  z.push('');
  return z;
}

// Kurzfassung für den Werkzeugkasten, zum Beispiel «<div> · 24 px rechts · 320 × 180».
export function kurzLage(a: GestaltAenderung): string {
  const t: string[] = [];
  if (a.dx) t.push(Math.abs(a.dx) + ' px ' + (a.dx > 0 ? 'rechts' : 'links'));
  if (a.dy) t.push(Math.abs(a.dy) + ' px ' + (a.dy > 0 ? 'unten' : 'oben'));
  if (a.breite !== a.altBreite || a.hoehe !== a.altHoehe) t.push(a.breite + ' × ' + a.hoehe);
  return t.join(' · ') || 'unverändert';
}

// Die Werte, die der Rahmen nach einem Neuladen wieder auftragen soll.
export function gestaltWerte(liste: GestaltAenderung[]) {
  return (liste || []).map((a) => ({ selector: a.selector, dx: a.dx, dy: a.dy, breite: a.breite, hoehe: a.hoehe }));
}
