// Ein Foliensatz als eigenständige HTML-Seite: alle Blätter untereinander, im Fenster auf Breite skaliert,
// beim Drucken eine Folie je Seite. Das ist die Grundlage für «Neuer Tab» und später für PDF und PNG.
import type { Folie, Foliensatz } from './artefaktFolienDaten.ts';

const esc = (t: string) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));

const INK = '#0f172a', MU = '#64748b', ACC = '#2563eb', LINIE = '#e2e8f0';
const SERIFE = 'Georgia,"Iowan Old Style","Times New Roman",serif';
const SCHRIFT = 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';

function fuss(satz: Foliensatz, i: number, anzahl: number, dunkel = false) {
  const farbe = dunkel ? 'rgba(255,255,255,.62)' : MU;
  return '<div class="fuss" style="color:' + farbe + '"><span>' + esc(satz.fuss || satz.titel) + '</span><span>' + (i + 1) + ' / ' + anzahl + '</span></div>';
}

function punktListe(folie: Folie, zweispaltig: boolean): string {
  const gross = folie.punkte.length <= 4 ? 27 : folie.punkte.length <= 6 ? 24 : 21;
  const haelften = Math.ceil(folie.punkte.length / 2);
  const spalten = zweispaltig ? [folie.punkte.slice(0, haelften), folie.punkte.slice(haelften)] : [folie.punkte];
  return spalten.map((sp, si) => '<div class="spalte">' + sp.map((p, i) => zweispaltig
    ? '<div class="punkt" style="font-size:' + gross + 'px"><span class="kugel"></span><span>' + esc(p) + '</span></div>'
    : '<div class="punkt" style="font-size:' + gross + 'px"><span class="nummer">' + (i + 1 + (si ? haelften : 0)) + '</span><span>' + esc(p) + '</span></div>').join('')
    + (sp.length ? '' : '<div class="leer">Noch keine Stichpunkte.</div>') + '</div>').join('');
}

function blatt(folie: Folie, i: number, anzahl: number, satz: Foliensatz): string {
  if (folie.html) return '<div class="blatt"><iframe class="html" srcdoc="' + esc(folie.html) + '" sandbox="allow-scripts"></iframe></div>';
  const kopfPunkte = '<div class="kopf"><span class="strich"></span><span class="titel">' + esc(folie.titel) + '</span></div>'
    + (folie.untertitel ? '<div class="untertitel">' + esc(folie.untertitel) + '</div>' : '');
  switch (folie.vorlage) {
    case 'titel':
      return '<div class="blatt dunkel"><div class="akzent"></div><div class="gross">' + esc(folie.titel || satz.titel) + '</div>'
        + (folie.untertitel ? '<div class="unter">' + esc(folie.untertitel) + '</div>' : '') + fuss(satz, i, anzahl, true) + '</div>';
    case 'zitat':
      return '<div class="blatt hell"><div class="zitat">„' + esc(folie.titel || folie.punkte.join(' ')) + '“</div>'
        + (folie.untertitel ? '<div class="quelle">' + esc(folie.untertitel) + '</div>' : '') + fuss(satz, i, anzahl) + '</div>';
    case 'trenn':
      return '<div class="blatt blau"><div class="riesig">' + (i + 1) + '</div><div class="abschnitt">Abschnitt</div>'
        + '<div class="gross">' + esc(folie.titel) + '</div>'
        + (folie.untertitel ? '<div class="unter">' + esc(folie.untertitel) + '</div>' : '') + fuss(satz, i, anzahl, true) + '</div>';
    case 'bild':
      return '<div class="blatt">' + kopfPunkte + '<div class="bild">'
        + (folie.bild ? '<img src="' + esc(folie.bild) + '" alt="">' : '<span>Hier kommt das Bild hin</span>')
        + '</div>' + fuss(satz, i, anzahl) + '</div>';
    case 'zwei':
      return '<div class="blatt">' + kopfPunkte + '<div class="punkte zwei">' + punktListe(folie, true) + '</div>' + fuss(satz, i, anzahl) + '</div>';
    default:
      return '<div class="blatt">' + kopfPunkte + '<div class="punkte">' + punktListe(folie, false) + '</div>' + fuss(satz, i, anzahl) + '</div>';
  }
}

const CSS = [
  '*{box-sizing:border-box}html,body{margin:0;background:#0f172a;font-family:' + SCHRIFT + '}',
  '.buehne{display:flex;flex-direction:column;align-items:center;gap:24px;padding:24px 12px}',
  '.blatt{position:relative;width:1280px;height:720px;background:#fff;color:' + INK + ';overflow:hidden;padding:64px 72px 88px;display:flex;flex-direction:column;box-shadow:0 18px 40px rgba(0,0,0,.4);transform-origin:top center}',
  '.blatt.dunkel{background:linear-gradient(140deg,#0b1220 0%,#16233c 100%);color:#fff;justify-content:center;padding:0 96px}',
  '.blatt.hell{background:#f8fafc;justify-content:center;padding:0 120px 60px}',
  '.blatt.blau{background:linear-gradient(140deg,#1d4ed8 0%,#2563eb 100%);color:#fff;justify-content:center;padding:0 96px}',
  '.akzent{width:88px;height:6px;border-radius:3px;background:#60a5fa;margin-bottom:30px}',
  '.gross{font-size:64px;font-weight:700;line-height:1.08;letter-spacing:-.02em;max-width:1000px}',
  '.unter{margin-top:22px;font-size:27px;line-height:1.4;color:#9fb3cd;max-width:900px}',
  '.kopf{display:flex;align-items:center;gap:14px}',
  '.strich{width:34px;height:4px;border-radius:2px;background:' + ACC + ';flex:0 0 auto}',
  '.titel{font-size:44px;font-weight:700;letter-spacing:-.015em;line-height:1.15}',
  '.untertitel{margin-top:10px;font-size:21px;color:' + MU + ';line-height:1.4}',
  '.punkte{flex:1 1 0;min-height:0;display:flex;align-items:center;gap:0;margin-top:34px}',
  '.punkte.zwei{gap:56px}',
  '.spalte{flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:16px}',
  '.punkt{display:flex;gap:14px;align-items:flex-start;line-height:1.35}',
  '.nummer{flex:0 0 auto;width:30px;height:30px;border-radius:8px;background:#eff6ff;color:' + ACC + ';font-size:16px;font-weight:700;display:flex;align-items:center;justify-content:center;margin-top:2px}',
  '.kugel{flex:0 0 auto;width:10px;height:10px;border-radius:50%;background:' + ACC + ';margin-top:12px}',
  '.leer{font-size:20px;color:' + MU + '}',
  '.bild{flex:1 1 0;min-height:0;margin-top:26px;border-radius:16px;overflow:hidden;background:#f8fafc;border:1px solid ' + LINIE + ';display:flex;align-items:center;justify-content:center;color:#94a3b8;font-size:20px}',
  '.bild img{width:100%;height:100%;object-fit:cover}',
  '.zitat{font-family:' + SERIFE + ';font-style:italic;font-size:45px;line-height:1.32;letter-spacing:-.01em}',
  '.quelle{margin-top:28px;font-size:21px;color:' + MU + '}',
  '.riesig{position:absolute;right:64px;top:16px;font-size:300px;font-weight:800;line-height:1;color:rgba(255,255,255,.14);letter-spacing:-.05em}',
  '.abschnitt{font-size:19px;letter-spacing:.14em;text-transform:uppercase;color:#bfdbfe;margin-bottom:16px}',
  '.fuss{position:absolute;left:72px;right:72px;bottom:30px;display:flex;align-items:center;gap:12px;font-size:17px}',
  '.fuss span:first-child{flex:1 1 0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
  '.html{position:absolute;inset:0;width:100%;height:100%;border:0;display:block;background:#fff}',
  '@media print{body{background:#fff}.buehne{padding:0;gap:0}.blatt{box-shadow:none;page-break-after:always;break-after:page;margin:0}}',
  '@page{size:1280px 720px;margin:0}',
].join('\n');

// druck: für PDF und PNG. Dann keine Skalierung im Fenster, kein dunkler Grund und kein Schatten –
// die Blätter stehen in ihrer vollen Größe von 1280 × 720, eine Seite je Blatt.
const DRUCK_CSS = 'body{background:#fff}.buehne{padding:0;gap:0;display:block}.blatt{box-shadow:none;margin:0}';

export function folienHtml(satz: Foliensatz, titel = '', o: { druck?: boolean } = {}): string {
  const anzahl = satz.folien.length;
  const koerper = satz.folien.map((f, i) => blatt(f, i, anzahl, satz)).join('\n');
  const druck = o.druck === true;
  const skript = druck ? '' : '<script>(function(){function skal(){var b=document.body.clientWidth-24;'
    + 'var s=Math.min(1,b/1280);var bs=document.querySelectorAll(".blatt");'
    + 'for(var i=0;i<bs.length;i++){bs[i].style.transform="scale("+s+")";'
    + 'bs[i].style.marginBottom=(720*(s-1))+"px";}'
    + '}skal();window.addEventListener("resize",skal);})();<' + '/script>';
  return '<!doctype html><html lang="de"><head><meta charset="utf-8"><title>' + esc(titel || satz.titel) + '</title>'
    + '<meta name="viewport" content="width=device-width,initial-scale=1"><style>' + CSS + (druck ? DRUCK_CSS : '') + '</style></head>'
    + '<body><div class="buehne">' + koerper + '</div>' + skript + '</body></html>';
}
