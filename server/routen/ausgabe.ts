// Route der Ausgabe: POST /api/ausgabe nimmt die fertige Seite (oder einen Foliensatz) und liefert eine Datei.
//   { format: 'pdf',  html, papier?: 'folien'|'a4'|'breit', breite?, hoehe? }
//   { format: 'png',  html, breite?, hoehe?, maxHoehe?, skala? }
//   { format: 'pptx', satz, titel? }   – Foliensatz als echte PowerPoint-Folien
// Gerendert wird im Wegwerf-Browser des Servers; der Rechner des Nutzers bekommt nur die fertige Datei.
import http from 'node:http';
import type { Haupt } from '../main.ts';
import { WEITER } from './weiter.ts';
import { alsPdf, alsPng, type Papier } from '../ausgabe.ts';
import { alsPowerPoint, type FoliensatzDaten } from '../ausgabeFolien.ts';

const ARTEN: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

// Ein Dateiname aus dem Titel: Umlaute und Sonderzeichen raus, Leerzeichen zu Bindestrichen, Länge begrenzt.
export function dateiname(titel: string, format: string): string {
  const s = String(titel || 'Vorschau')
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/Ä/g, 'Ae').replace(/Ö/g, 'Oe').replace(/Ü/g, 'Ue').replace(/ß/g, 'ss')
    .replace(/[^A-Za-z0-9 _-]+/g, ' ').trim().replace(/\s+/g, '-').slice(0, 60).replace(/^-+|-+$/g, '');
  return (s || 'Vorschau') + '.' + format;
}

function kopf(res: http.ServerResponse, art: string, name: string, laenge: number) {
  res.writeHead(200, {
    'content-type': ARTEN[art] || 'application/octet-stream',
    'content-length': laenge,
    'cache-control': 'no-store',
    'content-disposition': 'attachment; filename="' + name + '"; filename*=UTF-8\'\'' + encodeURIComponent(name),
  });
}

export async function routenAusgabe(req: http.IncomingMessage, res: http.ServerResponse, url: URL, m: string, haupt: Haupt) {
  if (url.pathname !== '/api/ausgabe') return WEITER;
  if (m !== 'POST') throw haupt.httpError(405, 'Nur POST');

  const b = await haupt.readBody(req, 8_000_000);
  const format = String(b?.format || '').toLowerCase();
  if (!ARTEN[format]) throw haupt.httpError(400, 'Unbekannte Ausgabe: ' + (format || 'ohne Angabe'));
  const titel = String(b?.titel || '');

  if (format === 'pptx') {
    const satz = (b?.satz || {}) as FoliensatzDaten;
    if (!Array.isArray(satz.folien) || !satz.folien.length) throw haupt.httpError(400, 'Der Foliensatz hat noch keine Seiten');
    const buf = await alsPowerPoint(satz, titel || String(satz.titel || ''));
    const name = dateiname(titel || String(satz.titel || 'Foliensatz'), 'pptx');
    kopf(res, 'pptx', name, buf.length);
    return res.end(buf);
  }

  const html = String(b?.html || '');
  if (!html.trim()) throw haupt.httpError(400, 'Die Seite fehlt');

  if (format === 'pdf') {
    const papier = String(b?.papier || 'a4') as Papier;
    const buf = await alsPdf(html, { papier, breite: Number(b?.breite) || undefined, hoehe: Number(b?.hoehe) || undefined });
    const name = dateiname(titel, 'pdf');
    kopf(res, 'pdf', name, buf.length);
    return res.end(buf);
  }

  const bild = await alsPng(html, {
    breite: Number(b?.breite) || undefined, hoehe: Number(b?.hoehe) || undefined,
    maxHoehe: Number(b?.maxHoehe) || undefined, skala: Number(b?.skala) || 1,
  });
  const name = dateiname(titel, 'png');
  kopf(res, 'png', name, bild.bild.length);
  res.end(bild.bild);
}
