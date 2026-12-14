import { MITMACH } from './artefaktMitarbeit.ts';
import { GESTALTEN } from './artefaktGestalten.ts';

// Der Seitenaufbau der Vorschau: Kopf, Tailwind, React, Schriften und der Werkzeugkasten.
// Alles, was die Vorschau braucht, liegt neben der Oberfläche unter /artefakt; das Netz ist nur die Rückfalllinie.
// Getrennt von artefaktModell.ts, damit die Dateien klein bleiben und sich der Rahmen allein prüfen lässt.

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

export const KOPF = '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">';
export const GRUND = '<style>html,body{margin:0;padding:0}body{font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif;color:#111;background:#fff}</style>';
const SCHRIFTEN = '<link rel="stylesheet" href="/artefakt/schriften.css">';

// Tailwind liegt als Fertigbau neben der Oberfläche (/artefakt/tailwind.js, 450 kB, einmal im Zwischenspeicher).
// Damit sieht die Vorschau auch ohne Internet richtig aus. Fehlt die Datei, wird das übliche Netz nachgeladen.
const TAILWIND = '<script src="/artefakt/tailwind.js"><' + '/script>\n<script>if(!window.tailwind){var t=document.createElement("script");t.src="https://cdn.tailwindcss.com";document.head.appendChild(t);}<' + '/script>';
const TAILWIND_NETZ = '<script src="https://cdn.tailwindcss.com"><' + '/script>';

// React, ReactDOM und Babel zuerst aus dem eigenen Ordner; document.write hält die Reihenfolge auch beim Rückfall ins Netz.
const REACT = '<script src="/artefakt/react.js"><' + '/script>\n'
  + '<script>if(!window.React)document.write(\'<scr\'+\'ipt src="https://unpkg.com/react@18/umd/react.production.min.js" crossorigin><\\/scr\'+\'ipt>\')<' + '/script>\n'
  + '<script src="/artefakt/react-dom.js"><' + '/script>\n'
  + '<script>if(!window.ReactDOM)document.write(\'<scr\'+\'ipt src="https://unpkg.com/react-dom@18/umd/react-dom.production.min.js" crossorigin><\\/scr\'+\'ipt>\')<' + '/script>\n'
  + '<script src="/artefakt/babel.js"><' + '/script>\n'
  + '<script>if(!window.Babel)document.write(\'<scr\'+\'ipt src="https://unpkg.com/@babel/standalone@7/babel.min.js"><\\/scr\'+\'ipt>\')<' + '/script>';

// Symbole (1743 Stück) und die kleinen Helfer für Diagramme und Bildmuster.
const WERKZEUG = '<script src="/artefakt/lucide.js"><' + '/script>\n<script src="/artefakt/werkzeug.js"><' + '/script>';

// Wacht darüber, dass die Vorschau überhaupt startet. Bleibt die Fläche leer, steht sonst nur Weiß da.
const STARTHILFE = '<script>setTimeout(function () {var r = document.getElementById("root");var leer = !r || !r.innerHTML.trim();'
  + 'if (!leer) return;var d = document.createElement("div");'
  + 'd.style.cssText = "margin:24px;padding:12px 14px;border:1px solid #d33;border-radius:8px;color:#a11;font:13px/1.5 system-ui";'
  + 'd.textContent = "Die Vorschau ist nicht gestartet. Meist steckt ein Fehler im Code. „Neu laden“ im Kopf der Vorschau versucht es erneut.";'
  + 'document.body.appendChild(d);'
  + 'try { parent.postMessage({ gooseArtefakt: "fehler", art: "Vorschau startet nicht", text: "Der Code enthält einen Fehler, oder eine Datei des Rahmens fehlt." }, "*"); } catch (e) {}'
  + '}, 12000);<' + '/script>';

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
    const zugabe = KOPF + '\n' + SCHRIFTEN + '\n' + tw + WACHE + '\n' + MITMACH + '\n' + GESTALTEN + '\n' + WERKZEUG + '\n';
    if (/<head[^>]*>/i.test(seite)) seite = seite.replace(/<head[^>]*>/i, (m) => m + '\n' + zugabe);
    else if (/<html[^>]*>/i.test(seite)) seite = seite.replace(/<html[^>]*>/i, (m) => m + '\n<head>' + zugabe + '</head>');
    else seite = zugabe + seite;
    return seite;
  }

  if (jsx) {
    return '<!doctype html><html lang="de"><head>' + KOPF + SCHRIFTEN + '\n' + tw + GRUND + '</head><body>\n<div id="root"></div>\n'
      + REACT + '\n' + WACHE + '\n' + MITMACH + '\n' + GESTALTEN + '\n' + WERKZEUG + '\n'
      + '<script type="text/babel" data-presets="react,env">\n' + ohneImporte(quelle) + '\n</' + 'script>\n' + STARTHILFE + '\n</body></html>';
  }

  return '<!doctype html><html lang="de"><head>' + KOPF + SCHRIFTEN + '\n' + tw + GRUND + '</head><body>\n' + quelle + '\n' + WACHE + '\n' + MITMACH + '\n' + GESTALTEN + '\n' + WERKZEUG + '\n</body></html>';
}

// Die Seite für die Ausgabe (PDF, PNG): dasselbe Aussehen wie in der Vorschau, aber ohne die Skripte zum
// Mitmachen, Gestalten und Melden. Mit «basis» (z. B. http://127.0.0.1:4777) kommen Schriften, React und der
// Werkzeugkasten aus dem eigenen Ordner; ohne «basis» wie bisher aus dem Netz.
export function baueAusgabeseite(code: string, art = '', basis = ''): string {
  const quelle = String(code || '');
  const jsx = art === 'react' || art === 'jsx' || istJsx(quelle);
  if (/<!doctype|<html[\s>]/i.test(quelle)) return quelle;
  const b = String(basis || '').replace(/\/+$/, '');
  const eigenes = /<style[\s>]|<link[^>]+stylesheet/i.test(quelle);
  const tw = !eigenes && !/tailwindcss|tailwind\.config/i.test(quelle) && /class(Name)?\s*=/.test(quelle)
    ? (b ? TAILWIND.replace(/\/artefakt\//g, b + '/artefakt/') : TAILWIND_NETZ) + '\n' : '';
  const schrift = b ? '<link rel="stylesheet" href="' + b + '/artefakt/schriften.css">' : '';
  const werkzeug = b ? '<script src="' + b + '/artefakt/lucide.js"><' + '/script>\n<script src="' + b + '/artefakt/werkzeug.js"><' + '/script>\n' : '';
  const react = b
    ? REACT.replace(/\/artefakt\//g, b + '/artefakt/')
    : '<script src="https://unpkg.com/react@18/umd/react.production.min.js" crossorigin><' + '/script>\n'
      + '<script src="https://unpkg.com/react-dom@18/umd/react-dom.production.min.js" crossorigin><' + '/script>\n'
      + '<script src="https://unpkg.com/@babel/standalone@7/babel.min.js"></' + 'script>';
  if (jsx) {
    return '<!doctype html><html lang="de"><head>' + KOPF + schrift + tw + GRUND + '</head><body>\n<div id="root"></div>\n'
      + react + '\n' + werkzeug + '<script type="text/babel" data-presets="react,env">\n' + ohneImporte(quelle) + '\n</' + 'script>\n</body></html>';
  }
  return '<!doctype html><html lang="de"><head>' + KOPF + schrift + tw + GRUND + '</head><body>\n' + quelle + '\n' + werkzeug + '</body></html>';
}
