// PowerPoint aus einem Foliensatz: kein Bild einer Seite, sondern echte, in PowerPoint weiter bearbeitbare
// Folien mit Text, Aufzählungen, Notizen und Sprechernotizen. Die Maße folgen dem Blatt der Vorschau:
// 1280 × 720 Pixel entsprechen 13,333 × 7,5 Zoll (16:9). Die Bibliothek lädt erst beim ersten Gebrauch.
export type FolieDaten = {
  titel?: string; untertitel?: string; punkte?: string[]; notiz?: string; bild?: string; vorlage?: string;
};
export type FoliensatzDaten = { titel?: string; untertitel?: string; fuss?: string; folien?: FolieDaten[] };

const ZOLL = 13.333 / 1280; // ein Pixel der Vorschau in Zoll
const zoll = (px: number) => Math.round(px * ZOLL * 10000) / 10000;
const pt = (px: number) => Math.round(px * 0.75 * 10) / 10; // Punkt statt Pixel (96 dpi)

const INK = '0F172A', MU = '64748B', ACC = '2563EB', LINIE = 'E2E8F0';
const DUNKEL = '0B1220', DUNKEL2 = '16233C', HELL = 'F8FAFC', BLAU = '1D4ED8';
const SCHRIFT = 'Segoe UI';
const SERIFE = 'Georgia';

const text = (v: unknown) => String(v == null ? '' : v).replace(/\r/g, '').trim();
const liste = (v: unknown) => (Array.isArray(v) ? v : []).map(text).filter(Boolean);
const farbe = (h: string) => String(h || '').replace('#', '').toUpperCase();
const bekannteVorlage = ['titel', 'inhalt', 'zwei', 'zitat', 'bild', 'trenn'];

let Pptx: any = null;
async function bibliothek() {
  if (!Pptx) { const m: any = await import('pptxgenjs'); Pptx = m.default || m; }
  return Pptx;
}

// Fußzeile: links der Name des Foliensatzes, rechts die Seitenzahl – wie auf dem Blatt in der Vorschau.
function fuss(s: any, satz: FoliensatzDaten, i: number, anzahl: number, dunkel = false) {
  const gemeinsam = { y: zoll(660), h: zoll(30), fontSize: pt(17), fontFace: SCHRIFT, color: dunkel ? '9FB3CD' : MU, valign: 'middle' as const };
  s.addText(text(satz.fuss || satz.titel), { ...gemeinsam, x: zoll(72), w: zoll(1000), align: 'left' });
  s.addText((i + 1) + ' / ' + anzahl, { ...gemeinsam, x: zoll(1072), w: zoll(136), align: 'right' });
}

// Kopf einer Inhaltsfolie: kurzer Strich, Titel, darunter der Untertitel.
function kopf(s: any, f: FolieDaten) {
  s.addShape('rect', { x: zoll(72), y: zoll(66), w: zoll(34), h: zoll(4), fill: { color: ACC } });
  s.addText(text(f.titel), {
    x: zoll(118), y: zoll(48), w: zoll(1090), h: zoll(62), fontSize: pt(44), bold: true, fontFace: SCHRIFT,
    color: INK, valign: 'middle', fit: 'shrink',
  });
  if (text(f.untertitel)) {
    s.addText(text(f.untertitel), { x: zoll(118), y: zoll(112), w: zoll(1060), h: zoll(38), fontSize: pt(21), fontFace: SCHRIFT, color: MU, fit: 'shrink' });
  }
}

// Stichpunkte als echte Aufzählung. Die Schrift schrumpft mit der Zahl der Punkte, damit nichts überläuft.
function punkte(s: any, f: FolieDaten, zweispaltig: boolean) {
  const alle = liste(f.punkte);
  const gross = alle.length <= 4 ? 27 : alle.length <= 6 ? 24 : 21;
  const haelften = Math.ceil(alle.length / 2);
  const spalten = zweispaltig ? [alle.slice(0, haelften), alle.slice(haelften)] : [alle];
  const breite = zweispaltig ? zoll(520) : zoll(1040);
  spalten.forEach((sp, si) => {
    if (!sp.length) return;
    s.addText(sp.map((p) => ({ text: p, options: { bullet: { type: 'number' }, breakLine: true } })), {
      x: zoll(90 + (zweispaltig ? si * 580 : 0)), y: zoll(190), w: breite, h: zoll(430),
      fontSize: pt(gross), fontFace: SCHRIFT, color: INK, lineSpacingMultiple: 1.15, valign: 'top', fit: 'shrink',
      paraSpaceAfter: pt(12),
    });
  });
}

function titelblatt(p: any, f: FolieDaten, satz: FoliensatzDaten, i: number, anzahl: number) {
  const s = p.addSlide();
  s.background = { color: DUNKEL };
  s.addShape('rect', { x: zoll(96), y: zoll(196), w: zoll(88), h: zoll(6), fill: { color: '60A5FA' } });
  s.addText(text(f.titel) || text(satz.titel), { x: zoll(96), y: zoll(230), w: zoll(1090), h: zoll(210), fontSize: pt(64), bold: true, fontFace: SCHRIFT, color: 'FFFFFF', valign: 'top', fit: 'shrink' });
  if (text(f.untertitel)) s.addText(text(f.untertitel), { x: zoll(96), y: zoll(452), w: zoll(1000), h: zoll(96), fontSize: pt(27), fontFace: SCHRIFT, color: '9FB3CD', valign: 'top', fit: 'shrink' });
  fuss(s, satz, i, anzahl, true);
  return s;
}

function inhaltsblatt(p: any, f: FolieDaten, satz: FoliensatzDaten, i: number, anzahl: number, zweispaltig: boolean) {
  const s = p.addSlide();
  s.background = { color: 'FFFFFF' };
  kopf(s, f);
  punkte(s, f, zweispaltig);
  fuss(s, satz, i, anzahl);
  return s;
}

function zitatblatt(p: any, f: FolieDaten, satz: FoliensatzDaten, i: number, anzahl: number) {
  const s = p.addSlide();
  s.background = { color: HELL };
  const spruch = text(f.titel) || liste(f.punkte).join(' ');
  s.addText('„' + spruch + '“', { x: zoll(120), y: zoll(150), w: zoll(1040), h: zoll(280), fontSize: pt(45), italic: true, fontFace: SERIFE, color: INK, valign: 'middle', fit: 'shrink' });
  if (text(f.untertitel)) s.addText(text(f.untertitel), { x: zoll(120), y: zoll(440), w: zoll(1040), h: zoll(50), fontSize: pt(21), fontFace: SCHRIFT, color: MU });
  fuss(s, satz, i, anzahl);
  return s;
}

function bildblatt(p: any, f: FolieDaten, satz: FoliensatzDaten, i: number, anzahl: number) {
  const s = p.addSlide();
  s.background = { color: 'FFFFFF' };
  kopf(s, f);
  const rahmen = { x: zoll(72), y: zoll(170), w: zoll(1136), h: zoll(440) };
  s.addShape('roundRect', { ...rahmen, rectRadius: 0.08, fill: { color: HELL }, line: { color: LINIE, width: 1 } });
  const quelle = text(f.bild);
  let gelegt = false;
  if (/^https?:\/\//i.test(quelle) || /^data:image\//i.test(quelle)) {
    try {
      const angabe = /^data:/i.test(quelle) ? { data: quelle } : { path: quelle };
      s.addImage({ ...angabe, ...rahmen, sizing: { type: 'contain', w: rahmen.w, h: rahmen.h } } as any);
      gelegt = true;
    } catch { gelegt = false; }
  }
  if (!gelegt) s.addText('Hier kommt das Bild hin', { ...rahmen, fontSize: pt(20), fontFace: SCHRIFT, color: '94A3B8', align: 'center', valign: 'middle' });
  fuss(s, satz, i, anzahl);
  return s;
}

function trennblatt(p: any, f: FolieDaten, satz: FoliensatzDaten, i: number, anzahl: number) {
  const s = p.addSlide();
  s.background = { color: BLAU };
  s.addText(String(i + 1), { x: zoll(880), y: zoll(-40), w: zoll(380), h: zoll(330), fontSize: pt(300), bold: true, fontFace: SCHRIFT, color: '3B82F6', align: 'right', valign: 'top' });
  s.addText('ABSCHNITT', { x: zoll(96), y: zoll(250), w: zoll(600), h: zoll(30), fontSize: pt(19), bold: true, fontFace: SCHRIFT, color: 'BFDBFE', charSpacing: 2 });
  s.addText(text(f.titel), { x: zoll(96), y: zoll(292), w: zoll(900), h: zoll(160), fontSize: pt(52), bold: true, fontFace: SCHRIFT, color: 'FFFFFF', valign: 'top', fit: 'shrink' });
  if (text(f.untertitel)) s.addText(text(f.untertitel), { x: zoll(96), y: zoll(462), w: zoll(860), h: zoll(80), fontSize: pt(24), fontFace: SCHRIFT, color: 'DBEAFE', fit: 'shrink' });
  fuss(s, satz, i, anzahl, true);
  return s;
}

// Ein Deck aus einem Foliensatz bauen. Unbekannte Vorlagen werden zu Inhaltsfolien, die erste Seite zum Deckblatt.
export async function alsPowerPoint(satz: FoliensatzDaten, titel = ''): Promise<Buffer> {
  const PptxGenJS = await bibliothek();
  const p = new PptxGenJS();
  p.defineLayout({ name: 'GOOSE16x9', width: 13.333, height: 7.5 });
  p.layout = 'GOOSE16x9';
  p.title = text(titel) || text(satz.titel) || 'Foliensatz';
  p.subject = 'Aus der Goose Weboberfläche';
  p.company = 'Goose';

  const folien = Array.isArray(satz.folien) ? satz.folien : [];
  const anzahl = folien.length;
  folien.forEach((f, i) => {
    const roh = String(f.vorlage || '').toLowerCase();
    const vorlage = bekannteVorlage.includes(roh) ? roh : i === 0 ? 'titel' : 'inhalt';
    let s: any;
    if (vorlage === 'titel') s = titelblatt(p, f, satz, i, anzahl);
    else if (vorlage === 'zitat') s = zitatblatt(p, f, satz, i, anzahl);
    else if (vorlage === 'bild') s = bildblatt(p, f, satz, i, anzahl);
    else if (vorlage === 'trenn') s = trennblatt(p, f, satz, i, anzahl);
    else s = inhaltsblatt(p, f, satz, i, anzahl, vorlage === 'zwei');
    if (text(f.notiz)) s.addNotes(text(f.notiz));
  });

  const b: any = await p.write({ outputType: 'nodebuffer' });
  return Buffer.isBuffer(b) ? b : Buffer.from(b);
}
