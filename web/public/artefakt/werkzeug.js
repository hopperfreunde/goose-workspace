/* Werkzeugkasten der Artefakt-Vorschau: Symbole, kleine Diagramme und Bildmuster.
   Läuft ohne Netz. Für React gibt es <Icon>, <Diagramm> und <Muster>; in reinem HTML
   gehen <i data-lucide="name">, <div data-diagramm='{...}'> und <div data-muster='{...}'>. */
(function () {
  var R = window.React;
  var L = window.lucide || null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function zahl(x, ersatz) { var n = Number(x); return isFinite(n) ? n : (ersatz || 0); }

  // ---- Symbole (Lucide, 1743 Stück) ----
  function ikone(name) {
    if (!L || !L.icons) return null;
    var n = String(name || 'circle').trim();
    return L.icons[n] || L.icons[n.charAt(0).toUpperCase() + n.slice(1)] ||
      L.icons[n.replace(/(^|-)([a-z])/g, function (_, a, b) { return b.toUpperCase(); })] || null;
  }
  function knoten(teil) {
    if (!Array.isArray(teil)) return '';
    var tag = teil[0], at = teil[1] || {}, kids = teil[2] || [];
    var a = Object.keys(at).map(function (k) { return ' ' + k + '="' + esc(at[k]) + '"'; }).join('');
    if (!kids.length) return '<' + tag + a + '/>';
    return '<' + tag + a + '>' + kids.map(knoten).join('') + '</' + tag + '>';
  }
  function symbol(name, o) {
    o = o || {};
    var d = ikone(name), groesse = zahl(o.size || o.groesse, 20);
    if (!d) return '<svg width="' + groesse + '" height="' + groesse + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/></svg>';
    var at = Object.assign({}, d[1], { width: groesse, height: groesse });
    if (o.color || o.farbe) at.stroke = o.color || o.farbe;
    if (o.strokeWidth || o.staerke) at['stroke-width'] = zahl(o.strokeWidth || o.staerke, 2);
    return knoten(['svg', at, d[2]]);
  }

  // ---- Diagramme ----
  var FARBEN = ['#3f83f8', '#f59e0b', '#10b981', '#ef4444', '#8b5cf6', '#06b6d4', '#64748b'];
  function reihe(daten) {
    return (Array.isArray(daten) ? daten : []).map(function (d, i) {
      if (d && typeof d === 'object') return { name: d.name || d.label || '', wert: zahl(d.wert != null ? d.wert : d.value, 0) };
      return { name: String(i + 1), wert: zahl(d, 0) };
    });
  }
  function farbeVon(f, i) {
    if (Array.isArray(f)) return f[i % f.length];
    return f || FARBEN[i % FARBEN.length];
  }
  function achse(innen) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180" width="100%" height="100%" role="img">' + innen + '</svg>';
  }
  function beschrift(x, y, text, anker, groesse) {
    return '<text x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" text-anchor="' + (anker || 'middle') +
      '" font-size="' + (groesse || 9) + '" fill="#64748b">' + esc(text) + '</text>';
  }
  function balken(r, farbe) {
    var max = Math.max.apply(null, r.map(function (d) { return Math.abs(d.wert); }).concat([1]));
    var n = Math.max(1, r.length), lücke = 8, breite = Math.min(42, (320 - 16 - lücke * (n - 1)) / n);
    var s = '';
    r.forEach(function (d, i) {
      var h = Math.max(1, Math.abs(d.wert) / max * 130), x = 8 + i * (breite + lücke) + (n * (breite + lücke) < 320 ? (320 - n * (breite + lücke)) / 2 : 0);
      s += '<rect x="' + x.toFixed(1) + '" y="' + (148 - h).toFixed(1) + '" width="' + breite.toFixed(1) + '" height="' + h.toFixed(1) +
        '" rx="3" fill="' + esc(farbeVon(farbe, i)) + '"/>';
      s += beschrift(x + breite / 2, 140 - h - 5, d.wert);
      if (d.name) s += beschrift(x + breite / 2, 162, d.name, 'middle', 8.5);
    });
    return achse('<line x1="6" y1="148" x2="314" y2="148" stroke="#e2e8f0"/>' + s);
  }
  function linie(r, farbe) {
    var max = Math.max.apply(null, r.map(function (d) { return Math.abs(d.wert); }).concat([1]));
    var n = Math.max(1, r.length), schritt = n > 1 ? 292 / (n - 1) : 0;
    var punkte = r.map(function (d, i) {
      return { x: 14 + i * schritt, y: 140 - Math.abs(d.wert) / max * 118, d: d };
    });
    var s = '';
    if (punkte.length > 1) {
      var pfad = punkte.map(function (p, i) { return (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1); }).join(' ');
      s += '<path d="' + pfad + ' L' + punkte[punkte.length - 1].x.toFixed(1) + ' 148 L' + punkte[0].x.toFixed(1) + ' 148 Z" fill="' + esc(farbeVon(farbe, 0)) + '" opacity=".1"/>';
      s += '<path d="' + pfad + '" fill="none" stroke="' + esc(farbeVon(farbe, 0)) + '" stroke-width="2.5" stroke-linejoin="round"/>';
    }
    punkte.forEach(function (p, i) {
      s += '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="3.2" fill="' + esc(farbeVon(farbe, i)) + '"/>';
      if (p.d.name) s += beschrift(p.x, 162, p.d.name, 'middle', 8.5);
    });
    return achse('<line x1="6" y1="148" x2="314" y2="148" stroke="#e2e8f0"/>' + s);
  }
  function kreis(r, farbe) {
    var summe = r.reduce(function (a, d) { return a + Math.abs(d.wert); }, 0) || 1;
    var w = 0, s = '';
    r.forEach(function (d, i) {
      var teil = Math.abs(d.wert) / summe, von = w * 2 * Math.PI - Math.PI / 2, bis = (w + teil) * 2 * Math.PI - Math.PI / 2;
      var x1 = 100 + 62 * Math.cos(von), y1 = 88 + 62 * Math.sin(von), x2 = 100 + 62 * Math.cos(bis), y2 = 88 + 62 * Math.sin(bis);
      if (teil > 0.999) s += '<circle cx="100" cy="88" r="62" fill="' + esc(farbeVon(farbe, 0)) + '"/>';
      else s += '<path d="M100 88 L' + x1.toFixed(1) + ' ' + y1.toFixed(1) + ' A62 62 0 ' + (teil > 0.5 ? 1 : 0) + ' 1 ' + x2.toFixed(1) + ' ' + y2.toFixed(1) + ' Z" fill="' + esc(farbeVon(farbe, i)) + '"/>';
      w += teil;
    });
    s += '<circle cx="100" cy="88" r="34" fill="#fff"/>';
    r.forEach(function (d, i) {
      if (!d.name) return;
      s += '<rect x="188" y="' + (42 + i * 18) + '" width="9" height="9" rx="2" fill="' + esc(farbeVon(farbe, i)) + '"/>' +
        beschrift(202, 50 + i * 18, d.name + ' · ' + d.wert, 'start', 9.5);
    });
    return achse(s);
  }
  function fortschritt(r, farbe) {
    var max = Math.max.apply(null, r.map(function (d) { return Math.abs(d.wert); }).concat([1]));
    var s = '';
    r.forEach(function (d, i) {
      var y = 14 + i * Math.min(28, 160 / Math.max(1, r.length)), b = Math.abs(d.wert) / max * 240;
      s += beschrift(8, y + 9, d.name || 'Posten ' + (i + 1), 'start', 9.5);
      s += '<rect x="100" y="' + y + '" width="240" height="12" rx="6" fill="#eef2f7"/>';
      s += '<rect x="100" y="' + y + '" width="' + b.toFixed(1) + '" height="12" rx="6" fill="' + esc(farbeVon(farbe, i)) + '"/>';
      s += beschrift(344 + 4, y + 9, d.wert, 'start', 9.5);
    });
    return achse(s.replace('viewBox="0 0 320 180"', 'viewBox="0 0 392 180"'));
  }
  function diagramm(o) {
    o = o || {};
    var r = reihe(o.daten || o.datenreihe || []);
    var art = String(o.art || 'balken').toLowerCase();
    if (!r.length) return '';
    if (art === 'linie' || art === 'kurve') return linie(r, o.farbe || o.color);
    if (art === 'kreis' || art === 'donut' || art === 'torte') return kreis(r, o.farbe || o.color);
    if (art === 'fortschritt' || art === 'balken-quer') return fortschritt(r, o.farbe || o.color);
    return balken(r, o.farbe || o.color);
  }

  // ---- Bildmuster als Platzhalter ----
  function muster(o) {
    o = o || {};
    var art = String(o.art || o.muster || 'streifen').toLowerCase();
    var f = o.farbe || '#cbd5e1', grund = o.grund || '#f8fafc';
    var m = 16, innen = '';
    if (art === 'punkte') innen = '<circle cx="' + m / 2 + '" cy="' + m / 2 + '" r="2" fill="' + esc(f) + '"/>';
    else if (art === 'gitter') innen = '<path d="M' + m + ' 0V' + m + 'M0 ' + m + 'H' + m + '" fill="none" stroke="' + esc(f) + '" stroke-width="1"/>';
    else if (art === 'wellen') innen = '<path d="M0 ' + m * 0.7 + ' Q' + m * 0.25 + ' ' + m * 0.3 + ' ' + m * 0.5 + ' ' + m * 0.7 + ' T' + m + ' ' + m * 0.7 + '" fill="none" stroke="' + esc(f) + '" stroke-width="2"/>';
    else innen = '<path d="M-4 4L4 -4M0 ' + m + 'L' + m + ' 0" stroke="' + esc(f) + '" stroke-width="2"/>';
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + m + '" height="' + m + '" viewBox="0 0 ' + m + ' ' + m + '">' +
      '<rect width="' + m + '" height="' + m + '" fill="' + esc(grund) + '"/>' + innen + '</svg>';
    return 'url("data:image/svg+xml,' + encodeURIComponent(svg).replace(/'/g, '%27') + '")';
  }

  // React-Bausteine. Sie werden nur angelegt, wenn React schon da ist.
  if (R) {
    window.Icon = function (p) {
      p = p || {};
      var rest = {};
      Object.keys(p).forEach(function (k) { if (['name','size','groesse','color','farbe','strokeWidth','staerke'].indexOf(k) < 0) rest[k] = p[k]; });
      rest.style = Object.assign({ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', verticalAlign: '-0.15em', flex: 'none' }, p.style || {});
      rest.dangerouslySetInnerHTML = { __html: symbol(p.name, p) };
      return R.createElement('span', rest);
    };
    window.Diagramm = function (p) {
      p = p || {};
      var box = { width: p.breite || p.width || '100%', height: p.hoehe || p.height || 180, display: 'block' };
      return R.createElement('div', { style: Object.assign(box, p.style || {}), className: p.className,
        dangerouslySetInnerHTML: { __html: diagramm(p) } });
    };
    window.Muster = function (p) {
      p = p || {};
      var st = Object.assign({ width: '100%', height: 120, borderRadius: 10, backgroundImage: muster(p),
        backgroundSize: (p.groesse || 16) + 'px ' + (p.groesse || 16) + 'px' }, p.style || {});
      return R.createElement('div', { style: st, className: p.className, 'aria-hidden': 'true' });
    };
  }

  window.Goose = { symbol: symbol, diagramm: diagramm, muster: muster, farben: FARBEN, iconNamen: function () { return L && L.icons ? Object.keys(L.icons) : []; } };

  // In reinem HTML: ausgezeichnete Stellen beim Laden füllen und Symbole einsetzen.
  function fuelle() {
    try {
      Array.prototype.forEach.call(document.querySelectorAll('[data-diagramm]'), function (el) {
        try { el.innerHTML = diagramm(JSON.parse(el.getAttribute('data-diagramm'))); } catch (e) {}
      });
      Array.prototype.forEach.call(document.querySelectorAll('[data-muster]'), function (el) {
        try {
          var o = JSON.parse(el.getAttribute('data-muster'));
          el.style.backgroundImage = muster(o);
          el.style.backgroundSize = (o.groesse || 16) + 'px ' + (o.groesse || 16) + 'px';
        } catch (e) {}
      });
      if (L && L.createIcons) L.createIcons();
    } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fuelle); else fuelle();
})();
