// Routen des Prüfstands: dieselbe feste Aufgabe, mehrere Rezeptfassungen, ein gemessener Vergleich.
// Rezepte gelten für alle Projekte, deshalb ist auch der Prüfstand global. Hier wird nur gelesen und gestartet;
// gerechnet wird in server/pruefstand/, gestartet im Leerlauf vom Takt in main.ts.
import http from 'node:http';
import * as pruefstand from '../pruefstand/index.ts';
import * as verbundMessung from '../pruefstand/verbundMessung.ts';
import * as werkstatt from '../werkstatt.ts';
import type { Haupt } from '../main.ts';
import { WEITER } from './weiter.ts';

export async function routenPruefstand(haupt: Haupt, req: http.IncomingMessage, res: http.ServerResponse, url: URL, m: string, parts: string[]) {
  if (parts[1] !== 'pruefstand') return WEITER;
  const was = parts[2] || '';

  if (!was && m === 'GET') {
    const s = pruefstand.stand();
    const ziel = pruefstand.zielRezept(haupt);
    return haupt.json(res, 200, {
      stand: s,
      belege: pruefstand.belege(12),
      leerlauf: pruefstand.leerlauf(haupt),
      ziel,
      dateien: werkstatt.dateien().map((d) => ({ key: d.key, name: d.name })),
      varianten: pruefstand.varianten(),
      // Was der Hüter selbst entworfen hat, mit Ursache und beteiligten Dateien. Auch die Verlierer bleiben sichtbar.
      entwuerfe: pruefstand.entwuerfe(),
      // Warum aus einem Vorschlag keine Variante wurde – sonst sieht es aus, als habe der Hüter nichts versucht.
      ablehnungen: pruefstand.ablehnungen(),
      // Beide Aufgaben laufen in jedem Messlauf; hier steht, welche.
      aufgaben: pruefstand.aufgabenListe(),
      // Eine gewonnene Fassung steht unter Bewährung, bis echte Läufe sie bestätigen.
      bewaehrung: pruefstand.bewaehrung(),
      ablage: pruefstand.ablagePfad(),
      // Das Archiv der Gleichstände: Fassungen mit gleicher Trefferlage, die günstiger sind. Vorlagen für den Hüter.
      front: pruefstand.frontStand(s.key || ziel),
      // Die große Aufgabe misst, was die kleinen nicht messen können: ob gleichzeitige Umsetzer Zeit sparen und ob
      // die Rollenteilung für große Vorhaben überhaupt etwas bringt. Sie läuft nicht in jedem Messlauf.
      verbund: verbundMessung.stand(),
    });
  }

  if (m !== 'POST') throw haupt.httpError(405, 'Methode nicht erlaubt');
  const b: any = await haupt.readBody(req);

  // Von Hand starten, etwa um eine Änderung sofort zu messen. Der Takt tut dasselbe im Leerlauf.
  if (was === 'start' && !parts[3]) {
    const r = pruefstand.starten(haupt, { key: b.key ? String(b.key) : undefined, automatisch: false });
    if (!r.ok) throw haupt.httpError(409, r.text);
    return haupt.json(res, 200, { ok: true, text: r.text, stand: pruefstand.stand() });
  }

  // Ablage: ganze Rezeptsätze, die neben dem Werkstattstand antreten. Angelegt wird eine Kopie des jetzigen
  // Stands; geändert wird sie im Ordner, nicht über die Oberfläche.
  if (was === 'varianten' && !parts[3]) {
    const r = pruefstand.varianteAblegen(haupt, { name: b.name ? String(b.name) : undefined, slug: b.slug ? String(b.slug) : undefined });
    if (!r.ok) throw haupt.httpError(409, r.text);
    return haupt.json(res, 200, { ok: true, text: r.text, slug: r.slug, varianten: pruefstand.varianten() });
  }
  if (was === 'varianten' && parts[3] && parts[4] === 'entfernen') {
    const r = pruefstand.varianteEntfernen(parts[3]);
    if (!r.ok) throw haupt.httpError(409, r.text);
    return haupt.json(res, 200, { ok: true, text: r.text, varianten: pruefstand.varianten() });
  }

  // Die Verbundmessung: die große Aufgabe mit einer gewählten Zahl gleichzeitiger Umsetzer. Von Hand gestartet, weil
  // sie ein Vielfaches eines normalen Laufs kostet und nicht in den Leerlauf gehört.
  if (was === 'verbund' && !parts[3]) {
    const stufen = Array.isArray(b.stufen) ? b.stufen.map((x: unknown) => Number(x)).filter((x: number) => Number.isFinite(x) && x > 0) : undefined;
    const r = verbundMessung.starten(haupt, { stufen, wiederholungen: Number(b.wiederholungen) || 1 });
    if (!r.ok) throw haupt.httpError(409, r.text);
    return haupt.json(res, 200, { ok: true, text: r.text, verbund: verbundMessung.stand() });
  }

  // Schalter: darf der Prüfstand im Leerlauf von selbst laufen?
  if (was === 'an' && !parts[3]) {
    pruefstand.setAn(b.an !== false);
    return haupt.json(res, 200, { stand: pruefstand.stand() });
  }

  throw haupt.httpError(404, 'Unbekannter Prüfstand-Aufruf');
}
