// Der Gestaltungsmodus im Vorschaurahmen. Er wird zusätzlich zum Begleiter (artefaktMitarbeit.ts) in jede
// Vorschau gelegt und nur aktiv, wenn die Oberfläche es befiehlt. Dann nimmt die Seite keine Klicks mehr an:
// Elemente werden umrandet, angeklickt, verschoben und an acht Griffen in der Größe verändert, ein Doppelklick
// schreibt den Text um. Jede Änderung meldet der Rahmen nach außen, damit sie gesammelt und als Auftrag in den
// Chat gegeben werden kann. Nichts davon ändert den Quelltext; «zurueck» stellt den Stand der Vorschau wieder her.
// Der Text entsteht aus vier Teilen in einer Klammer, damit sie sich die Variablen teilen (alle Dateien < 250 Zeilen).
import { FANG } from './artefaktGestaltFang.ts';
import { GRIFFE } from './artefaktGestaltGriffe.ts';
import { ZIEHEN } from './artefaktGestaltZiehen.ts';

const KOPF = `
  var an = false, wahl = null, textWahl = null;
  var L = new Map();      // Element -> {dx, dy, w, h}: was der Nutzer daran verändert hat
  var O = new Map();      // Element -> ursprüngliche Werte aus dem Quelltext

  function melde(o) { try { parent.postMessage(o, "*"); } catch (e) {} }

  // Kurzer, stabiler Pfad zu einem Element: Kennung, sonst Tag mit seiner Nummer unter den Geschwistern.
  function pfad(el) {
    var t = [];
    while (el && el.nodeType === 1 && el !== document.body && t.length < 7) {
      if (el.id) { t.unshift("#" + el.id); break; }
      var i = 1, g = el;
      while ((g = g.previousElementSibling)) { if (g.tagName === el.tagName) i++; }
      t.unshift(el.tagName.toLowerCase() + ":nth-of-type(" + i + ")");
      el = el.parentElement;
    }
    return t.join(" > ");
  }
  function finde(p) { try { return p ? document.querySelector(p) : null; } catch (e) { return null; } }
  function textVon(el) { return (el.innerText || el.textContent || "").replace(/\\s+/g, " ").trim().slice(0, 160); }
  function zahl(v) { var n = parseFloat(v); return isFinite(n) ? Math.round(n) : 0; }

  // So sieht das Element im Quelltext aus, bevor jemand daran zieht. Auch die ursprüngliche Größe wird gemerkt,
  // damit der Auftrag «320 × 180 statt 1180 × 40» sagen kann.
  function urspruenglich(el) {
    if (!O.has(el)) O.set(el, {
      tr: el.style.transform || "", w: el.style.width || "", h: el.style.height || "",
      bx: el.style.boxSizing || "", disp: el.style.display || "",
      htm: el.innerHTML, r0: el.getBoundingClientRect()
    });
    return O.get(el);
  }
  function lage(el) {
    if (!L.has(el)) L.set(el, { dx: 0, dy: 0, w: null, h: null });
    return L.get(el);
  }
  // Die Änderung in die Vorschau schreiben. box-sizing bleibt erhalten, damit die gemessene Breite auch die
  // gesetzte Breite ist und sich die Werte beim Wiederherstellen nicht aufschaukeln.
  function anwenden(el) {
    var l = lage(el), o = urspruenglich(el);
    el.style.transform = (o.tr ? o.tr + " " : "") + "translate(" + l.dx + "px," + l.dy + "px)";
    if (l.w == null) el.style.width = o.w; else { el.style.boxSizing = "border-box"; el.style.width = l.w + "px"; }
    if (l.h == null) el.style.height = o.h; else { el.style.boxSizing = "border-box"; el.style.height = l.h + "px"; }
    // Ein reiner Textbaustein (<span>) nimmt keine Verschiebung an; als Kästchen schon.
    if (getComputedStyle(el).display === "inline") el.style.display = "inline-block";
  }
  function masse(el) {
    var s = getComputedStyle(el);
    return { abstand: zahl(s.paddingTop), ecken: zahl(s.borderTopLeftRadius), schrift: zahl(s.fontSize) };
  }
`;

const LAUF = `
  function waehlen(el) {
    wahl = el || null;
    if (wahl) urspruenglich(wahl);
    zeichne();
    melde({ gooseArtefakt: "gestaltwahl", selector: wahl ? pfad(wahl) : "", tag: wahl ? wahl.tagName.toLowerCase() : "",
      text: wahl ? textVon(wahl) : "", masse: wahl ? masse(wahl) : null });
  }

  // Zeiger runter: Griff, Element oder freie Fläche. Auf freier Fläche wird die Wahl aufgehoben.
  function runter(e) {
    if (!an || e.button !== 0) return;
    var t = e.target;
    if (t && t.getAttribute && t.getAttribute("data-griff")) { start(t.getAttribute("data-griff"), e); return; }
    var el = t;
    while (el && el !== document.body && el.getAttribute && el.getAttribute("data-goose")) el = el.parentElement;
    if (!el || el === document.body) { waehlen(null); return; }
    e.preventDefault(); e.stopPropagation();
    if (wahl !== el) waehlen(el);
    start("move", e);
  }

  // Doppelklick: Text direkt im Element tippen. Escape verwirft, Klick daneben übernimmt.
  function doppelt(e) {
    if (!an) return;
    var el = e.target;
    while (el && el !== document.body && el.getAttribute && el.getAttribute("data-goose")) el = el.parentElement;
    if (!el || el === document.body) return;
    e.preventDefault(); e.stopPropagation();
    if (wahl !== el) waehlen(el);
    var o = urspruenglich(el), alt = textVon(el) || "";
    el.contentEditable = "true";
    el.style.outline = "2px solid #22c55e";
    el.focus();
    try { document.execCommand("selectAll", false, null); } catch (err) {}
    textWahl = { el: el, o: o };
    var schluss = function () {
      el.removeEventListener("blur", schluss);
      textWahl = null;
      el.contentEditable = "false"; el.style.outline = "";
      var neu = (el.innerText || "").replace(/\\s+/g, " ").trim();
      if (!neu || neu === alt) { el.innerHTML = o.htm; return; }
      melde({ gooseArtefakt: "aenderung", art: "text", selector: pfad(el), tag: el.tagName.toLowerCase(),
        text: neu.slice(0, 80), altText: alt, neuText: neu });
    };
    el.addEventListener("blur", schluss);
  }

  // Pfeiltasten schieben das gewählte Element, mit Umschalttaste in Zehnerschritten.
  function taste(e) {
    if (!an) return;
    if (document.activeElement && document.activeElement.isContentEditable) {
      if (e.key === "Escape" && textWahl) { textWahl.el.innerHTML = textWahl.o.htm; textWahl.el.blur(); }
      return;
    }
    if (!wahl) return;
    var s = e.shiftKey ? 10 : 1, l = lage(wahl);
    var d = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key];
    if (!d) return;
    e.preventDefault(); e.stopPropagation();
    l.dx += d[0]; l.dy += d[1];
    anwenden(wahl); zeichne(); meldeLage(wahl);
  }

  // Alles zurück auf den Stand des Quelltextes: Vorschau und Quelltext bleiben getrennt.
  function zurueck() {
    O.forEach(function (o, el) {
      el.style.transform = o.tr; el.style.width = o.w; el.style.height = o.h;
      el.style.boxSizing = o.bx; el.style.display = o.disp;
      el.contentEditable = "false"; el.style.outline = "";
      if (o.htm != null && el.children.length === 0 && el.innerHTML !== o.htm) el.innerHTML = o.htm;
    });
    L.clear(); O.clear(); textWahl = null;
    waehlen(null); linien(null, null); zeichne();
  }

  // Eine einzelne Änderung zurücknehmen: nur dieses Element kehrt in seinen Stand aus dem Quelltext zurück.
  function einzelnZurueck(sel) {
    var el = finde(sel), o = el && O.get(el);
    if (!el || !o) return;
    el.style.transform = o.tr; el.style.width = o.w; el.style.height = o.h;
    el.style.boxSizing = o.bx; el.style.display = o.disp;
    if (o.htm != null && el.children.length === 0 && el.innerHTML !== o.htm) el.innerHTML = o.htm;
    L.delete(el); O.delete(el);
    if (wahl === el) wahl = null;
    zeichne();
  }

  // Nach einem Neuladen des Rahmens die gesammelten Änderungen wieder auftragen, damit die Vorschau
  // dieselbe bleibt und nicht plötzlich zurückspringt.
  function werte(liste) {
    liste.forEach(function (w) {
      var el = finde(w.selector); if (!el) return;
      var o = urspruenglich(el), l = lage(el);
      l.dx = Math.round(w.dx) || 0; l.dy = Math.round(w.dy) || 0;
      // Nur eine wirklich veränderte Größe festschreiben, sonst würde jedes Neuladen die Breite festschreiben.
      l.w = w.breite && Math.abs(w.breite - o.r0.width) > 0.5 ? Math.round(w.breite) : null;
      l.h = w.hoehe && Math.abs(w.hoehe - o.r0.height) > 0.5 ? Math.round(w.hoehe) : null;
      anwenden(el);
    });
    zeichne();
  }

  document.addEventListener("pointerdown", runter, true);
  document.addEventListener("dblclick", doppelt, true);
  window.addEventListener("keydown", taste, true);
  window.addEventListener("scroll", function () { if (an) zeichne(); }, true);
  window.addEventListener("resize", function () { if (an) zeichne(); });

  window.addEventListener("message", function (e) {
    var d = e.data; if (!d || d.gooseArtefakt !== "befehl") return;
    if (d.art === "gestalten") {
      an = !!d.an;
      document.body.style.cursor = an ? "default" : "";
      if (!an) { waehlen(null); linien(null, null); }
      zeichne();
      return;
    }
    if (d.art === "gestaltenZurueck") { zurueck(); return; }
    if (d.art === "gestaltwahl") { waehlen(finde(d.selector)); return; }
    if (d.art === "gestaltenWerte") { werte(d.werte || []); return; }
    if (d.art === "gestaltZurueckEin") { einzelnZurueck(d.selector); return; }
  });
`;

export const GESTALTEN = '<script>(function(){' + KOPF + FANG + GRIFFE + ZIEHEN + LAUF + '})();<' + '/script>';
