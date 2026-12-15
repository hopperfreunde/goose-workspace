---
name: "design-artifact-pflegen"
description: "Beim Ändern eines Design Artifacts (Boards als .dc.html): lesen, patchen, einzeln neu veröffentlichen, ohne Handänderungen des Nutzers zu überschreiben."
---

# Design Artifact pflegen

1. list_files liefert die aktuelle Version. Der Nutzer ändert Boards auch von Hand, deshalb die Datei immer frisch mit read_file lesen, bevor sie geändert wird (Pfade liegen unter project/, zum Beispiel project/Main.dc.html).
2. Größere Änderungen: Datei mit read_file paths lokal speichern lassen, kopieren, patchen. Kleine Änderungen: edit_version mit exakten Ersetzungen.
3. Veröffentlichen mit publish_files, mode patch, base_version gleich der live Version, eine Datei pro Aufruf, as gleich dem gelisteten Pfad. Danach die neue Version merken.
4. Vor dem Bauen im Code das Board lesen: Reihenfolge und Beschriftung der Elemente stehen dort (zum Beispiel Eingabeleiste: Anhängen, Modell, Erweiterungen, Modus, Kontext, rechts Diktieren und Senden).
5. Die Antwort nennt eine Zeile zum Ergebnis, nicht den Link, die Karte zeigt ihn.