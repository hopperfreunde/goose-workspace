// Fangen im Gestaltungsmodus: Raster, Kanten der Nachbarn und die roten Hilfslinien.
// Der Text ist Programm für den Vorschaurahmen. artefaktGestalten.ts setzt alle Teile in dieselbe Klammer,
// deshalb teilen sie sich die Variablen (wahl, lage, ...). Hier steht kein eigenständiges Skript.
export const FANG = `
  var RASTER = 8, FANGWEITE = 6, linieV = null, linieH = null;

  // Auf das Achterraster runden: 8, 16, 24 … Damit sitzen Elemente auch ohne Hilfslinie sauber.
  function rast(v) { return Math.round(v / RASTER) * RASTER; }

  // Alle senkrechten und waagerechten Kanten der Umgebung: Rand, Mitte und Gegenrand von Elternteil und
  // Geschwistern. Daran richtet sich das gezogene Element aus.
  function kanten(el) {
    var x = [], y = [], p = el.parentElement;
    function dazu(r) { x.push(r.left, r.left + r.width / 2, r.right); y.push(r.top, r.top + r.height / 2, r.bottom); }
    if (p && p !== document.body) dazu(p.getBoundingClientRect());
    var n = 0;
    if (p) for (var i = 0; i < p.children.length && n < 80; i++) {
      var g = p.children[i];
      if (g === el || !g.getBoundingClientRect) continue;
      var r = g.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      n++; dazu(r);
    }
    return { x: x, y: y };
  }

  // Die nächste Kante innerhalb der Fangweite. Ergebnis: der Versatz zum Einrasten und die Linie, an der es sitzt.
  function naechste(liste, werte) {
    var best = null;
    for (var i = 0; i < werte.length; i++) for (var j = 0; j < liste.length; j++) {
      var d = liste[j] - werte[i];
      if (Math.abs(d) <= FANGWEITE && (best == null || Math.abs(d) < Math.abs(best.d))) best = { d: d, treffer: liste[j] };
    }
    return best;
  }

  // Zwei dünne rote Linien zeigen, woran das Element gerade einrastet; null blendet eine Linie aus.
  function linien(x, y) {
    if (!linieV) {
      linieV = document.createElement("div"); linieH = document.createElement("div");
      [linieV, linieH].forEach(function (d) {
        d.setAttribute("data-goose", "hilfe");
        d.style.cssText = "position:fixed;background:#ef4444;pointer-events:none;z-index:2147483003;display:none;left:0;top:0";
        document.body.appendChild(d);
      });
      linieV.style.width = "1px"; linieV.style.height = "100vh";
      linieH.style.height = "1px"; linieH.style.width = "100vw";
    }
    linieV.style.display = x == null ? "none" : "block";
    if (x != null) linieV.style.left = Math.round(x) + "px";
    linieH.style.display = y == null ? "none" : "block";
    if (y != null) linieH.style.top = Math.round(y) + "px";
  }
`;
