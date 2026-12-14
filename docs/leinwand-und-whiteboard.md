# Leinwand, Whiteboard und Folien — Plan für den Ausbau der Artefakte

Stand: 14. Dezember 2026. Dieses Dokument hält fest, wohin der Artefakt-Bereich wachsen soll,
was dabei bewusst außen vor bleibt und in welcher Reihenfolge gebaut wird.

## 1. Zweck

Die Artefakt-Leinwand ist heute ein Durchstich: Sie zeigt eine vom Chat geschriebene Seite,
kann zoomen (mit Zusatztaste) und schieben (über einen Knopf). Sie soll sich so bedienen wie
Photoshop oder Figma, ein Whiteboard bekommen und Folien mit PowerPoint-Ausgabe erzeugen.
Der Maßstab ist der Funktionsumfang von Claude Design — ohne dessen Zusammenarbeitsteil.

## 2. Vorbilder und Abgrenzung

Drei Vorbilder, drei verschiedene Rollen:

- **Photoshop / Figma** liefern die *Bedienung*: Mausrad zoomt um den Zeiger, Leertaste schiebt,
  Werkzeuge mit Tastenkürzeln, Griffe zum Skalieren, Hilfslinien, Ebenenliste, Rückgängig.
- **Claude Design** liefert den *Ablauf*: beschreiben, entwerfen, am Element nachjustieren,
  exportieren.
- **Miro / Mural** liefern die *Denkfläche*: Zettel, Formen, Pfeile, Bereiche, Rahmen.

**Entscheidung: kein Bildbearbeitungsprogramm.** Wir bauen keinen Ersatz für Photoshop.
Nicht gebaut werden: Pixelbearbeitung, Filter, Ebenen mit Mischmodi, Masken, Gradationskurven,
Druckfarben, Rohdaten-Entwicklung. Diese Arbeit ist ein eigenes Programm und würde den Nutzen
der Artefakte nicht erhöhen, weil Artefakte lebendige Seiten sind, keine Bilddateien.

**Übernommen wird dagegen alles, was das Skizzieren und Aufräumen trägt:** Stift, Formen,
Text, Zettel, Ebenenliste, Rückgängig, Ausrichten, Export als Bild. Der eigentliche Gewinn
liegt im Übergang von der Skizze zum fertigen Entwurf: zeichnen, dann den Agenten aufräumen
lassen. Dieser Übergang ist der Kern des Ausbaus, nicht die Pinselvielfalt.

## 3. Was Claude Design kann (Recherchestand)

Aus den offiziellen Seiten (claude.com/de/design, Änderungsprotokoll 16. September 2026,
Ankündigung der Whiteboards 10. November 2026):

- Entwurf aus Beschreibung, gebunden an ein eigenes Designsystem (GitHub, Designdateien, Codebasis)
- Feinkontrolle: Kommentare an jedem Element, Text ändern, Schieberegler, Ziehen, Skalieren, Ausrichten
- Export als PDF, PowerPoint und HTML; Weitergabe an Canva, Miro, Adobe über Konnektoren
- Claude Slides (Folien mit Vorlagen), Claude Docs, Claude Whiteboards, Claude Sheets, Claude Motion
- Whiteboards: Claude zeichnet Formen, Pfeile, Abschnitte; Diktat; Rahmen aufziehen und nur dazu
  fragen; Board in Dokument oder Präsentation umwandeln; Ausgabe nach Miro, Lucid, Vani; kein Import
- Zusammenarbeit: geteilte Links, mehrere Personen live, jemandem folgen

## 4. Realisierbarkeit

| Funktion | Machbar | Aufwand | Risiko |
|---|---|---|---|
| Elemente ziehen, skalieren, ausrichten | ja | mittel | mittel: Rahmen ist abgeschottet, alles läuft im eingebetteten Skript |
| Kommentare an Elementen | ja, Nadeln vorhanden | klein | klein |
| Schieberegler für Abstände, Farben, Schrift | ja | klein | klein |
| Designsystem aus dem Projekt lesen | ja | mittel | mittel |
| Folien als eigene Artefaktart | ja | mittel | klein |
| PowerPoint-Ausgabe | ja, über pptxgenjs | mittel | mittel: HTML lässt sich nicht eins zu eins übersetzen |
| PDF- und Bildausgabe | ja, Chromium ist vorhanden | klein | klein |
| Whiteboard mit Formen, Pfeilen, Bereichen | ja, eigene Fläche statt Rahmen | mittel | mittel |
| Stift und Freihand | ja | klein | klein |
| Rahmen aufziehen und dazu fragen | ja | klein | klein |
| Board in Dokument oder Folien wandeln | ja, über den Auftragsweg | klein | klein |
| Diktat | ja, Spracherkennung des Browsers | klein | klein |
| Geteilte Links, Live-Zusammenarbeit | nein | – | ohne Konten nicht sinnvoll |
| Konnektoren zu Canva, Miro, Figma, Adobe | nein | – | fremde Konten und Schnittstellen |
| Sheets, Data, Motion | nein | – | außerhalb des Themas |

## 5. Arbeitspakete

Die Nummern sind die Reihenfolge der Umsetzung. Jedes Paket ist einzeln prüfbar.

### Paket 1 — Kameraführung und Tasten
Mausrad zoomt ohne Zusatztaste um den Mauszeiger, Leertaste und mittlere Maustaste schieben,
Tasten für Passend, 100 % und feste Stufen, Pfeiltasten verschieben die Ansicht.
Abnahme: Der Punkt unter dem Zeiger bleibt beim Zoomen stehen; Leertaste schieben und Loslassen
stellt den vorigen Modus wieder her; Strg+0 und Strg+1 wirken; Tippen in ein Feld löst nichts aus.

### Paket 2 — Werkzeuge und Auswahl
Modi Zeiger, Hand, Nadel, Text mit Tastenkürzeln; gewähltes Element bleibt umrandet; Escape hebt
auf; Umschalttaste sammelt mehrere Elemente.
Abnahme: H und V schalten die Werkzeuge; Klick wählt und umrandet; Escape räumt auf, ohne die
Seite zu verändern.

### Paket 3 — Elemente anfassen
Ziehen verschiebt, acht Griffe skalieren, Raster rastet in Acht-Pixel-Schritten, Hilfslinien zeigen
die Mitte anderer Elemente, Doppelklick ändert Text. Änderungen erscheinen sofort in der Vorschau,
sind als „noch nicht im Code“ markiert, sammeln sich in einer Liste und gehen auf Knopfdruck als
Auftrag in den Chat. Verwerfen stellt den vorigen Stand her.
Abnahme: Gezogenes Element bleibt an seiner Stelle; die Liste nennt jedes Element mit alter und
neuer Lage; der Auftrag ist ohne Nachfrage verständlich; Verwerfen stellt alles zurück.

### Paket 4 — Eigenschaften-Panel
Abstand innen und außen, Ecke, Rahmen, Schatten, Schriftgröße, Schriftstärke, Farbe, Ausrichtung,
Breite und Höhe. Ohne Auswahl erklärt das Panel, was zu tun ist.
Abnahme: Regler zeigen die tatsächlichen Werte; jede Änderung wirkt sofort und steht in der Liste.

### Paket 5 — Whiteboard
Eigene Fläche mit Zoom und Verschieben, Werkzeugen für Zettel, Text, Rechteck, Ellipse, Pfeil,
Rahmen und Verbindungslinie, Ebenenliste, Rückgängig. Boards liegen in der Datenbank, mit Fassungen
wie die Artefakte, und erscheinen in der Bibliothek.
Abnahme: Ein Board entsteht, lässt sich schließen und wieder öffnen, ohne dass etwas verloren geht;
Ziehen, Skalieren und Rückgängig arbeiten wie erwartet.

### Paket 6 — Stift, Freihand und Aufräumen
Freihandzeichnen mit geglättetem Linienzug, Radierer, Farbe und Stärke. Ein Knopf schickt die Skizze
als Bild und als Daten an den Chat, mit dem Auftrag, daraus einen sauberen Entwurf zu machen.
Abnahme: Eine gezeichnete Skizze erzeugt auf Knopfdruck einen Auftrag, der ohne Nachfrage
verständlich ist; das Ergebnis erscheint als neues Artefakt.

### Paket 7 — Ausschnitt und Umbau
Rahmen aufziehen, um einen Ausschnitt auszuwählen, und nur dazu fragen. Ein Knopf wandelt ein Board
in ein Dokument oder in Folien um.
Abnahme: Die Frage bezieht sich nur auf den gewählten Ausschnitt; aus einem Board entsteht ein
Folienartefakt mit mehreren Seiten.

### Paket 8 — Folien
Artefaktart „Folien“ mit mehreren Seiten, Blättern, Seitenzahl und Vorlagen. Der Agent liefert die
Folien als Block mit Trennmarken, die Vorschau zeigt ein Blatt nach dem anderen.
Abnahme: Ein Auftrag „fünf Folien zu Thema X“ erzeugt fünf Seiten; Blättern funktioniert; jede Seite
lässt sich einzeln ansehen.

### Paket 9 — Ausgabe
PDF und PNG über den vorhandenen Chromium, PowerPoint über pptxgenjs. Bevorzugt echte, in PowerPoint
weiter bearbeitbare Folien aus einer Folienbeschreibung; das Abbild der Seite nur als Notlösung.
Abnahme: Eine Folienvorschau ergibt eine PPTX-Datei, die PowerPoint ohne Reparaturhinweis öffnet und
deren Texte sich bearbeiten lassen.

### Paket 10 — Werkzeugkasten für den Agenten
React und Babel örtlich ablegen, lucide-Symbole, ein kleines Diagramm-Hilfsmittel, zwei Schriften und
erzeugte Bildmuster ergänzen; Bausteine von sieben auf etwa fünfzehn erweitern; der Chat-Hinweis nennt
den Werkzeugkasten in wenigen Zeilen.
Abnahme: Eine Vorschau mit Symbolen und Diagramm rendert ohne Netzverbindung; der Hinweis bleibt unter
etwa 130 zusätzlichen Wörtern.

### Paket 11 — Feinschliff
Vollbild, Navigator-Kästchen, Rückgängig für Ansichtsänderungen, Lineale, Diktat per Mikrofon.
Abnahme: Vollbild lässt sich mit Escape verlassen; Rückgängig stellt die letzte Ansichtsänderung her.

## 6. Nicht geplant

Bildbearbeitung im Sinne von Photoshop (Pixel, Filter, Masken, Mischmodi, Druckfarben),
Live-Zusammenarbeit mehrerer Personen, geteilte Links, Konnektoren zu fremden Werkzeugen,
Tabellenkalkulation und Datenanbindung, Videoartefakte.

## 7. Offene Fragen

- Sollen Änderungen aus dem Gestalten auch ohne Chatweg direkt in den Quelltext geschrieben werden?
- Reicht ein eigenes Farbfeld, oder sollen nur die Themenfarben gelten?
- Wie viele Bausteine sind erwünscht, bevor die Werkzeugleiste unübersichtlich wird?
- Soll die Skizze zusätzlich als Bild in der Bibliothek liegen, oder nur als Daten?
