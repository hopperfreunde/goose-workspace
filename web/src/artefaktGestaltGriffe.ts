// Der Auswahlrahmen im Gestaltungsmodus: grünes Kästchen um das gewählte Element, acht Griffe zum Ziehen an
// Ecken und Kanten, dazu eine schmale Marke mit Name und Größe. Liegt fest im Fenster über der Seite, damit
// sie beim Scrollen nicht verrutscht. Teil des Rahmenskripts, siehe artefaktGestalten.ts.
export const GRIFFE = `
  var schicht = null;

  function schichtHolen() {
    if (schicht) return schicht;
    schicht = document.createElement("div");
    schicht.setAttribute("data-goose", "gestalten");
    schicht.style.cssText = "position:fixed;left:0;top:0;right:0;bottom:0;pointer-events:none;z-index:2147483002";
    document.body.appendChild(schicht);
    return schicht;
  }

  function griff(name, s) {
    var d = document.createElement("div");
    d.setAttribute("data-griff", name);
    d.style.cssText = "position:absolute;width:11px;height:11px;margin:-5.5px 0 0 -5.5px;background:#fff;"
      + "border:1.5px solid #22c55e;border-radius:2px;pointer-events:auto;box-sizing:border-box;cursor:" + s;
    return d;
  }

  // Acht Griffe: vier Ecken, vier Kanten. Die Namen sagen dem Ziehen, welche Seite wandert.
  var GRIFFORTE = [["nw",0,0,"nwse-resize"],["n",0.5,0,"ns-resize"],["ne",1,0,"nesw-resize"],["e",1,0.5,"ew-resize"],
                   ["se",1,1,"nwse-resize"],["s",0.5,1,"ns-resize"],["sw",0,1,"nesw-resize"],["w",0,0.5,"ew-resize"]];

  function zeichne() {
    var s = schichtHolen();
    s.innerHTML = "";
    if (!wahl) return;
    var r = wahl.getBoundingClientRect();
    var um = document.createElement("div");
    um.style.cssText = "position:absolute;left:" + r.left + "px;top:" + r.top + "px;width:" + r.width + "px;height:"
      + r.height + "px;border:1.5px solid #22c55e;border-radius:3px;pointer-events:none;box-sizing:border-box";
    s.appendChild(um);
    GRIFFORTE.forEach(function (o) {
      var d = griff(o[0], o[3]);
      d.style.left = (r.left + r.width * o[1]) + "px";
      d.style.top = (r.top + r.height * o[2]) + "px";
      s.appendChild(d);
    });
    // Die Marke nennt, was gerade in der Hand ist: Art des Elements und seine Größe.
    var m = document.createElement("div");
    m.textContent = wahl.tagName.toLowerCase() + " · " + Math.round(r.width) + "×" + Math.round(r.height);
    m.style.cssText = "position:absolute;left:" + r.left + "px;top:" + Math.max(0, r.top - 20) + "px;padding:1px 6px;"
      + "border-radius:4px;background:#22c55e;color:#04240f;font:600 11px/16px system-ui,sans-serif;pointer-events:none;white-space:nowrap";
    s.appendChild(m);
  }
`;
