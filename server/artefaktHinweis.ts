// Was der Agent über den Werkzeugkasten der Vorschau wissen muss. Der Text steht an einer Stelle, weil er
// sowohl im Projektgedächtnis (.goosehints) als auch in der Artefakt-Regel jeder Nachricht vorkommt.
// Kurz halten: Jedes Wort hier kostet bei jeder Antwort Zeichen.
export const WERKZEUG_HINWEIS = [
  'Werkzeugkasten der Vorschau, alles örtlich und ohne Netz:',
  'Symbole von Lucide – in React als <Icon name="search" size={18} />, in HTML als <i data-lucide="search"></i> (englische Namen, z. B. user, shopping-cart, arrow-right).',
  'Diagramme – in React als <Diagramm art="balken" daten={[{ name: "Mo", wert: 3 }]} />, in HTML als <div data-diagramm=\'{"art":"balken","daten":[3,5,2]}\'></div>; Arten: balken, linie, kreis, fortschritt.',
  'Platzhalterbilder – <Muster art="streifen" farbe="#94a3b8" /> bzw. <div data-muster=\'{"art":"punkte"}\'></div>; Arten: streifen, punkte, gitter, wellen.',
  'Schriften: Inter für Text und «Source Serif 4» für Überschriften; den Namen mit Leerzeichen in Anführungszeichen setzen: font-family:\'Source Serif 4\'.',
  'Bausteine zum Einbauen: Karte, Kopfleiste, Tabelle, Formular, Kennzahlen, Reiter, Hinweis, Suche, Liste, Kartenraster, Dialog, Schritte, Zeitleiste, Preise, Leerzustand.',
].join(' ');
