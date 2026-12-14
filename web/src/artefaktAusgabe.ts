// Ausgabe einer Vorschau als Datei: PDF, PNG oder PowerPoint. Der Server rendert im Wegwerf-Browser,
// die Oberfläche bekommt nur die fertige Datei. Hier steht, was jeweils mitgeschickt wird.
import { baueAusgabeseite } from './artefaktModell.ts';
import { istFolienArt, leseFolien, type Foliensatz } from './artefaktFolienDaten.ts';
import { folienHtml } from './artefaktFolienHtml.ts';

export type AusgabeFormat = 'pdf' | 'png' | 'pptx';

// Das Token steht in der vom Server ausgelieferten Seite. Erst beim Abruf lesen, damit dieses Modul auch
// ohne Fenster (in Prüfungen) geladen werden kann.
const token = () => (document.querySelector('meta[name="app-token"]') as HTMLMetaElement | null)?.content || '';

// Wo die Oberfläche läuft: Damit holt sich der Wegwerf-Browser des Servers Schriften und React aus dem
// eigenen Ordner statt aus dem Netz. Ohne Fenster (in Prüfungen) bleibt es leer, dann gilt der Netzweg.
const basis = () => (typeof location !== 'undefined' ? String(location.origin || '') : '');

export type Anfrage = {
  titel: string;
  art: string;
  code: string;
  // Bei Foliensätzen: welche Seite als Bild ausgegeben wird (0-basiert).
  folie?: number;
};

// Dateiname wie auf dem Server: Umlaute ausschreiben, Sonderzeichen zu Bindestrichen, Länge begrenzt.
export function dateiname(titel: string, endung: string, zusatz = ''): string {
  const s = String(titel || 'Vorschau')
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/Ä/g, 'Ae').replace(/Ö/g, 'Oe').replace(/Ü/g, 'Ue').replace(/ß/g, 'ss')
    .replace(/[^A-Za-z0-9 _-]+/g, ' ').trim().replace(/\s+/g, '-').slice(0, 60).replace(/^-+|-+$/g, '');
  return (s || 'Vorschau') + (zusatz ? '-' + zusatz : '') + '.' + endung;
}

// Den Auftrag für den Server bauen. Foliensätze gehen als Folien (eine Seite je Blatt, randlos) raus,
// alles andere als Seite: PDF auf A4, PNG als ganzes Bild.
export function baueAnfrage(format: AusgabeFormat, a: Anfrage): { pfad: string; koerper: any; name: string } {
  const folien = istFolienArt(a.art);
  const satz: Foliensatz | null = folien ? leseFolien(a.code) : null;
  const seite = satz ? Math.max(0, Math.min(satz.folien.length - 1, Math.round(a.folie || 0))) : 0;

  if (format === 'pptx') {
    const name = dateiname(a.titel, 'pptx');
    return { pfad: '/api/ausgabe', koerper: { format, titel: a.titel, satz }, name };
  }

  if (format === 'pdf') {
    if (satz) return { pfad: '/api/ausgabe', name: dateiname(a.titel, 'pdf'), koerper: { format, titel: a.titel, papier: 'folien', html: folienHtml(satz, a.titel, { druck: true }) } };
    return { pfad: '/api/ausgabe', name: dateiname(a.titel, 'pdf'), koerper: { format, titel: a.titel, papier: 'a4', html: baueAusgabeseite(a.code, a.art, basis()) } };
  }

  if (satz) {
    // Ein Bild zeigt die gerade offene Folie, doppelt so scharf wie das Blatt in der Vorschau.
    const eine: Foliensatz = { ...satz, folien: satz.folien.slice(seite, seite + 1) };
    return {
      pfad: '/api/ausgabe', name: dateiname(a.titel, 'png', 'Folie-' + (seite + 1)),
      koerper: { format, titel: a.titel, html: folienHtml(eine, a.titel, { druck: true }), breite: 1280, hoehe: 720, maxHoehe: 720, skala: 2 },
    };
  }
  return {
    pfad: '/api/ausgabe', name: dateiname(a.titel, 'png'),
    koerper: { format, titel: a.titel, html: baueAusgabeseite(a.code, a.art, basis()), breite: 1280, hoehe: 900, maxHoehe: 12000, skala: 1 },
  };
}

// Die Datei holen. Fehler des Servers kommen als lesbare Meldung zurück, nicht als leerer Download.
export async function holeAusgabe(koerper: any): Promise<Blob> {
  const r = await fetch('/api/ausgabe', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-token': token() },
    body: JSON.stringify(koerper),
  });
  if (!r.ok) {
    const j = await r.json().catch(() => null as any);
    throw new Error(String(j?.error || 'Die Ausgabe hat nicht geklappt (' + r.status + ')'));
  }
  const b = await r.blob();
  if (!b.size) throw new Error('Die Ausgabe kam leer zurück');
  return b;
}

// Datei ablegen: kurzer Umweg über eine Blob-Adresse, die der Browser sofort wieder vergisst.
export function sichern(blob: Blob, name: string) {
  const u = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = u; a.download = name; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 60000);
}
