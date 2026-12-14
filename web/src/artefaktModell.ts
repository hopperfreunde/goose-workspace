// Artefakte: Schreibt der Chat einen Block ```artefakt titel="…" … ```, wird daraus eine lebendige Vorschau.
// Hier steht nur das Lesen der Blöcke und das Bauen der Seite; die Anzeige macht ArtefaktPanel.tsx.
// Fassungen entstehen von selbst: derselbe Titel in einer späteren Antwort wird zu v2, v3 und so weiter.
export type Fassung = { nr: number; code: string; ts: number; nachricht: number; id?: string };
export type Artefakt = { key: string; titel: string; art: string; fassungen: Fassung[] };
// Ein Stück des Chats, wie es buildTranscript liefert: 'user' trennt die Antworten, 'agent' trägt den Text.
export type ChatStueck = { kind?: string; text?: string; ts?: number };
import { MITMACH } from './artefaktMitarbeit.ts';
import { GESTALTEN } from './artefaktGestalten.ts';

const BLOCK = /```artefakt([^\n]*)\n([\s\S]*?)```/g;
// Schlüssel aus dem Titel: derselbe Titel ergibt immer denselben Schlüssel, damit aus einer neuen Antwort eine Fassung wird.
export function schluessel(titel: string): string {
  return String(titel).toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

// Angaben im Kopf des Blocks: titel="Kasse", art="react". Anführungszeichen sind freiwillig.
export function attribut(kopf: string, name: string): string {
  const m = new RegExp('(?:^|\\s)' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s]+))', 'i').exec(kopf);
  if (!m) return '';
  return String(m[1] ?? m[2] ?? m[3] ?? '').trim();
}

// Sieht der Code nach JSX aus? Volle HTML Seiten zählen nie als JSX, auch wenn dort <App /> steht.
export function istJsx(code: string): boolean {
  if (/type=["']text\/babel["']/.test(code)) return true;
  if (/<!doctype|<html[\s>]/i.test(code)) return false;
  // Ein eigenes Skript ist ein Zeichen für ein fertiges HTML-Stück, nicht für gebauten React-Code.
  if (/<script[\s>]/i.test(code)) return false;
  if (/ReactDOM\.|createRoot|useState\(|^\s*import React/m.test(code)) return true;
  if (/(^|\n)\s*<[A-Z][A-Za-z0-9]*[\s/>]/.test(code)) return true;
  // Pfeilfunktionen und className gibt es in reinem HTML nicht: das ist gebauter Code, kein fertiges Blatt.
  return /=>[^\n;]*</.test(code) || /className\s*=/.test(code) || /return\s*\(\s*</.test(code);
}

// Alle Artefakte eines Chats, in der Reihenfolge des ersten Auftretens, je Titel mit allen Fassungen.
export function sammle(stuecke: ChatStueck[]): Artefakt[] {
  const nachTitel = new Map<string, Artefakt>();
  let nachricht = 0;
  stuecke.forEach((st, i) => {
    if (st.kind === 'user') { nachricht++; return; }
    const text = String(st.text || '');
    if (!text.includes('```artefakt')) return;
    BLOCK.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = BLOCK.exec(text))) {
      const kopf = m[1] || '';
      const code = (m[2] || '').replace(/\s+$/, '');
      if (!code.trim()) continue;
      const titel = attribut(kopf, 'titel') || 'Artefakt ' + (nachTitel.size + 1);
      const key = schluessel(titel) || 'artefakt-' + i;
      const da = nachTitel.get(key) || ({ key, titel, art: '', fassungen: [] } as Artefakt);
      da.art = (attribut(kopf, 'art') || (istJsx(code) ? 'react' : 'html')).toLowerCase();
      da.fassungen.push({ nr: da.fassungen.length + 1, code, ts: Number(st.ts) || 0, nachricht });
      nachTitel.set(key, da);
    }
  });
  return [...nachTitel.values()];
}

// Meldet Fehler aus dem Rahmen an die Oberfläche: Laufzeitfehler, unbehandelte Zusagen, fehlende Dateien.
const WACHE = [
  '<script>(function(){',
  'var letzter = "";',
  'function melde(art, text) {',
  '  var t = String(text == null ? "" : text).slice(0, 1200);',
  '  if (!t || t === letzter) return; letzter = t;',
  '  try { parent.postMessage({ gooseArtefakt: "fehler", art: art, text: t }, "*"); } catch (e) {}',
  '}',
  'window.addEventListener("error", function (e) {',
  '  var z = e && (e.filename || "") + ":" + ((e && e.lineno) || 0);',
  '  melde(e && e.target && e.target.tagName ? "Laden fehlgeschlagen (" + e.target.tagName.toLowerCase() + ")" : "Fehler",',
  '    (e && e.message) || (e && e.target && e.target.src) || z || "Unbekannter Fehler");',
  '}, true);',
  'window.addEventListener("unhandledrejection", function (e) {',
  '  var r = e && e.reason; melde("Abgelehnte Zusage", (r && (r.message || r.stack)) || r || "Unbekannt");',
  '});',
  '})();<' + '/script>',
].join('\n');

// Tailwind für die Ausgabe: Der Wegwerf-Browser des Servers hat kein /artefakt/tailwind.js, deshalb kommt es aus dem Netz.
const TAILWIND_NETZ = '<script src="https://cdn.tailwindcss.com"><' + '/script>';

// Die Seite für die Ausgabe (PDF, PNG): dasselbe Aussehen wie in der Vorschau, aber ohne die Skripte zum
// Mitmachen, Gestalten und Melden. Die gehören zur Leinwand, nicht in eine Datei zum Weitergeben.
export function baueAusgabeseite(code: string, art = ''): string {
  const quelle = String(code || '');
  const jsx = art === 'react' || art === 'jsx' || istJsx(quelle);
  if (/<!doctype|<html[\s>]/i.test(quelle)) return quelle;
  const eigenes = /<style[\s>]|<link[^>]+stylesheet/i.test(quelle);
  const tw = !eigenes && !/tailwindcss|tailwind\.config/i.test(quelle) && /class(Name)?\s*=/.test(quelle) ? TAILWIND_NETZ + '\n' : '';
  if (jsx) {
    return '<!doctype html><html lang="de"><head>' + KOPF + tw + GRUND + '</head><body>\n<div id="root"></div>\n'
      + REACT + '\n<script type="text/babel" data-presets="react,env">\n' + ohneImporte(quelle) + '\n</' + 'script>\n</body></html>';
  }
  return '<!doctype html><html lang="de"><head>' + KOPF + tw + GRUND + '</head><body>\n' + quelle + '\n</body></html>';
}

// Bausteine, die im Modell oft vorne stehen, im Rahmen aber nicht laufen: React und ReactDOM liegen dort schon bereit.
// Ohne diese Zeilen bricht der übersetzte Code beim Start ab (require gibt es im Rahmen nicht).
export function ohneImporte(code: string): string {
  return String(code || '')
    .replace(/^\s*import\s+React\s*,\s*\{([^}]*)\}\s*from\s*['"]react['"];?/gm, 'const {$1} = React;')
    .replace(/^\s*import\s*\{([^}]*)\}\s*from\s*['"]react['"];?/gm, 'const {$1} = React;')
    .replace(/^\s*import\s*\*\s*as\s+(\w+)\s*from\s*['"]react['"];?/gm, 'const $1 = React;')
    .replace(/^\s*import\s+React\s+from\s*['"]react['"];?/gm, '')
    .replace(/^\s*import\s*\{([^}]*)\}\s*from\s*['"]react-dom\/client['"];?/gm, 'const {$1} = ReactDOM;')
    .replace(/^\s*import\s*\{([^}]*)\}\s*from\s*['"]react-dom['"];?/gm, 'const {$1} = ReactDOM;')
    .replace(/^\s*import\s+ReactDOM\s+from\s*['"]react-dom['"];?/gm, '')
    .replace(/^\s*export\s+default\s+/gm, '');
}

// Wacht darüber, dass die Vorschau überhaupt startet. Bleibt die Fläche leer (kein Netz für React, Babel oder Tailwind),
// steht sonst nur Weiß da und niemand weiß warum.
const STARTHILFE = '<script>setTimeout(function () {var r = document.getElementById("root");var leer = !r || !r.innerHTML.trim();'
  + 'if (!leer) return;var d = document.createElement("div");'
  + 'd.style.cssText = "margin:24px;padding:12px 14px;border:1px solid #d33;border-radius:8px;color:#a11;font:13px/1.5 system-ui";'
  + 'd.textContent = "Die Vorschau ist nicht gestartet. Meist fehlt das Netz: React, Babel und Tailwind kommen aus dem Internet. '
  + 'Sonst steckt ein Fehler im Code. „Neu laden“ im Kopf der Vorschau versucht es erneut.";'
  + 'document.body.appendChild(d);'
  + 'try { parent.postMessage({ gooseArtefakt: "fehler", art: "Vorschau startet nicht", text: "React, Babel oder Tailwind wurde nicht geladen, oder der Code enthält einen Fehler." }, "*"); } catch (e) {}'
  + '}, 12000);<' + '/script>';

const GRUND = '<style>html,body{margin:0;padding:0}body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#111;background:#fff}</style>';
const KOPF = '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">';
// Tailwind liegt als Fertigbau neben der Oberfläche (/artefakt/tailwind.js, 450 kB, einmal im Zwischenspeicher).
// Damit sieht die Vorschau auch ohne Internet richtig aus. Fehlt die Datei, wird das übliche Netz nachgeladen.
const TAILWIND = '<script src="/artefakt/tailwind.js"><' + '/script>\n<script>if(!window.tailwind){var t=document.createElement("script");t.src="https://cdn.tailwindcss.com";document.head.appendChild(t);}<' + '/script>';
const REACT = '<script src="https://unpkg.com/react@18/umd/react.production.min.js" crossorigin><' + '/script>\n<script src="https://unpkg.com/react-dom@18/umd/react-dom.production.min.js" crossorigin><' + '/script>\n<script src="https://unpkg.com/@babel/standalone@7/babel.min.js"></' + 'script>';

// Die Seite, die im Rahmen läuft. Volle HTML Dokumente bleiben, wie sie sind; Bruchstücke werden eingebettet.
// Tailwind kommt dazu, wenn das Artefakt Klassen benutzt und kein eigenes Aussehen mitbringt.
export function baueSeite(code: string, art = ''): string {
  const quelle = String(code || '');
  const jsx = art === 'react' || art === 'jsx' || istJsx(quelle);
  const voll = /<!doctype|<html[\s>]/i.test(quelle);
  // Eigenes Aussehen (<style> oder eigenes Blatt) heißt: Finger weg von Tailwind, sonst würde es das Aussehen überschreiben.
  const eigenes = /<style[\s>]|<link[^>]+stylesheet/i.test(quelle);
  const tw = !eigenes && !/tailwindcss|tailwind\.config/i.test(quelle) && /class(Name)?\s*=/.test(quelle) ? TAILWIND + '\n' : '';

  if (voll) {
    let seite = quelle;
    const zugabe = KOPF + '\n' + tw + WACHE + '\n' + MITMACH + '\n' + GESTALTEN + '\n';
    if (/<head[^>]*>/i.test(seite)) seite = seite.replace(/<head[^>]*>/i, (m) => m + '\n' + zugabe);
    else if (/<html[^>]*>/i.test(seite)) seite = seite.replace(/<html[^>]*>/i, (m) => m + '\n<head>' + zugabe + '</head>');
    else seite = zugabe + seite;
    return seite;
  }

  if (jsx) {
    return '<!doctype html><html lang="de"><head>' + KOPF + tw + GRUND + '</head><body>\n<div id="root"></div>\n'
      + REACT + '\n' + WACHE + '\n' + MITMACH + '\n' + GESTALTEN + '\n'
      + '<script type="text/babel" data-presets="react,env">\n' + ohneImporte(quelle) + '\n</' + 'script>\n' + STARTHILFE + '\n</body></html>';
  }

  return '<!doctype html><html lang="de"><head>' + KOPF + tw + GRUND + '</head><body>\n' + quelle + '\n' + WACHE + '\n' + MITMACH + '\n' + GESTALTEN + '\n</body></html>';
}

// Text für die Vorhabenliste, wenn der Nutzer das Artefakt als Vorhaben übernimmt.
export function vorhabenText(a: Artefakt, f: Fassung): string {
  return [
    '## Ziel', '',
    'Das Artefakt «' + a.titel + '» (' + (a.art === 'react' ? 'React' : 'HTML') + ', Fassung v' + f.nr + ') aus der Vorschau in die Anwendung übernehmen.',
    'Es ist bisher nur eine Vorschau im Chat und noch nicht an das Backend angeschlossen.', '',
    '## Gewünschtes Verhalten', '',
    'Die Oberfläche verhält sich wie in der Vorschau, arbeitet aber mit den echten Daten des Projekts statt mit Beispieldaten.',
    'Das Aussehen der Vorschau bleibt erhalten.', '',
    '## Abnahmekriterien', '',
    '- Die Ansicht ist an die Stelle im Programm eingebaut, an die sie gehört.',
    '- Sie zeigt die echten Daten des Projekts, nicht die Beispieldaten der Vorschau.',
    '- Speichern und Laden funktionieren, Fehler werden verständlich angezeigt.',
    '- Ein Neuladen der Seite behält den Stand.', '',
    '## Offen', '',
    'Wo im Programm die Ansicht eingebaut wird und welche Felder das Backend liefert.', '',
    '## Herkunft', '',
    'Übernommen aus der Artefakt-Vorschau im Chat, Fassung v' + f.nr + '. Der Quelltext der Vorschau steht darunter und ist der Ausgangspunkt für die Umsetzung.', '',
    '## Quelltext der Vorschau', '',
    '```' + (a.art === 'react' ? 'jsx' : 'html'), f.code.slice(0, 20000), '```',
  ].join('\n');
}
