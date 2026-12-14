// Ziehen und Größe ändern im Gestaltungsmodus: ein Griff oder das Element selbst wandert mit der Maus,
// rastet am Achterraster und an den Kanten der Nachbarn ein. Teil des Rahmenskripts, siehe artefaktGestalten.ts.
export const ZIEHEN = `
  var lauf = null;

  function start(art, e) {
    if (!wahl) return;
    var r = wahl.getBoundingClientRect(), l = lage(wahl);
    lauf = { art: art, x0: e.clientX, y0: e.clientY, r: r, dx0: l.dx, dy0: l.dy };
    window.addEventListener("pointermove", bewegen, true);
    window.addEventListener("pointerup", loslassen, true);
  }

  function bewegen(e) {
    if (!lauf || !wahl) return;
    e.preventDefault();
    var mx = e.clientX - lauf.x0, my = e.clientY - lauf.y0, r = lauf.r, l = lage(wahl);
    var frei = e.altKey, k = frei ? null : kanten(wahl), lx = null, ly = null;
    if (lauf.art === "move") {
      // Erst aufs Raster runden, dann an den Nachbarn ausrichten; die Hilfslinie gewinnt, wenn sie näher liegt.
      var dx = frei ? mx : rast(mx), dy = frei ? my : rast(my);
      if (k) {
        var sx = naechste(k.x, [r.left + dx, r.left + r.width / 2 + dx, r.right + dx]);
        var sy = naechste(k.y, [r.top + dy, r.top + r.height / 2 + dy, r.bottom + dy]);
        if (sx) { dx += Math.round(sx.d); lx = sx.treffer; }
        if (sy) { dy += Math.round(sy.d); ly = sy.treffer; }
      }
      l.dx = Math.round(lauf.dx0 + dx); l.dy = Math.round(lauf.dy0 + dy);
    } else {
      // Beim Ziehen an einem Griff wandert nur die Seite, die der Griff meint.
      var a = lauf.art, ost = a.indexOf("e") >= 0, west = a.indexOf("w") >= 0;
      var sued = a.indexOf("s") >= 0, nord = a.indexOf("n") >= 0;
      var links = r.left, oben = r.top, rechts = r.left + r.width, unten = r.top + r.height;
      if (ost) rechts = r.left + r.width + mx;
      if (west) links = r.left + mx;
      if (sued) unten = r.top + r.height + my;
      if (nord) oben = r.top + my;
      if (k) {
        var fx = ost ? naechste(k.x, [rast(rechts)]) : west ? naechste(k.x, [rast(links)]) : null;
        var fy = sued ? naechste(k.y, [rast(unten)]) : nord ? naechste(k.y, [rast(oben)]) : null;
        if (fx) { if (ost) rechts += fx.d; else links += fx.d; lx = fx.treffer; }
        else { if (ost) rechts = rast(rechts); if (west) links = rast(links); }
        if (fy) { if (sued) unten += fy.d; else oben += fy.d; ly = fy.treffer; }
        else { if (sued) unten = rast(unten); if (nord) oben = rast(oben); }
      }
      var bw = Math.max(8, Math.round(rechts - links)), bh = Math.max(8, Math.round(unten - oben));
      if (west) links = rechts - bw;
      if (nord) oben = unten - bh;
      l.w = bw; l.h = bh;
      l.dx = Math.round(lauf.dx0 + (links - r.left));
      l.dy = Math.round(lauf.dy0 + (oben - r.top));
    }
    anwenden(wahl); zeichne(); linien(lx, ly);
  }

  function loslassen() {
    if (lauf && wahl) meldeLage(wahl);
    lauf = null;
    linien(null, null);
    window.removeEventListener("pointermove", bewegen, true);
    window.removeEventListener("pointerup", loslassen, true);
  }

  // Was aus dem Rahmen an die Oberfläche geht: Verschiebung in Pixeln und die neue Größe samt ursprünglicher Größe.
  function meldeLage(el) {
    var l = lage(el), o = urspruenglich(el), r = el.getBoundingClientRect();
    melde({ gooseArtefakt: "aenderung", art: "lage", selector: pfad(el), tag: el.tagName.toLowerCase(),
      text: textVon(el).slice(0, 80), dx: l.dx, dy: l.dy,
      breite: Math.round(r.width), hoehe: Math.round(r.height),
      altBreite: Math.round(o.r0.width), altHoehe: Math.round(o.r0.height) });
  }
`;
