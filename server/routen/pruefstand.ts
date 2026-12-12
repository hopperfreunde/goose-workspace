// Routen des Prüfstands: dieselbe feste Aufgabe, mehrere Rezeptfassungen, ein gemessener Vergleich.
// Rezepte gelten für alle Projekte, deshalb ist auch der Prüfstand global. Hier wird nur gelesen und gestartet;
// gerechnet wird in server/pruefstand/, gestartet im Leerlauf vom Takt in main.ts.
import http from 'node:http';
import * as pruefstand from '../pruefstand/index.ts';
import * as verbundMessung from '../pruefstand/verbundMessung.ts';
import * as aufbauMessung from '../pruefstand/aufbauMessung.ts';
import * as aufbau from '../aufbau.ts';
import * as kosten from '../pruefstand/kosten.ts';
import { daten } from '../pruefstand/pfade.ts';
import * as usage from '../usage.ts';
import * as hueter from '../hueter.ts';
import * as werkstatt from '../werkstatt.ts';
import type { Haupt } from '../main.ts';
import { WEITER } from './weiter.ts';

// Was ein Knopf voraussichtlich kostet. Die Zahl kommt aus den bisherigen Läufen und dem Verbrauchsprotokoll; sie
// steht in der Anzeige neben dem Knopf, damit niemand eine Messung im Blindflug startet. Ohne Protokoll und ohne
// eingetragene Preise bleibt der Preis unbekannt – dann steht das dort, statt einer erfundenen Zahl.
function kostenschaetzung(haupt: Haupt) {
  const hist = kosten.historie(daten());
  let satz: { wert: number | null; obergrenze: boolean } = { wert: null, obergrenze: false };
  try {
    const meta = haupt.llMeta();
    const credits: Record<string, { since?: string } | undefined> = {};
    for (const [k, a] of Object.entries<any>(meta.accounts || {})) credits[k] = a?.credit;
    satz = kosten.satz(haupt.preiseOf(meta), usage.usageView(haupt.llDir(), credits, haupt.preiseOf(meta)));
  } catch { satz = kosten.satz({}, null); }
  const fest = (k: aufbau.Klasse) => aufbau.ausZahl(hueter.wert('aufbau.' + k));
  const planAufbau = aufbauMessung.paare(aufbauMessung.AUFGABEN, [], fest)
    .flatMap((x) => x.stufen.map((id) => ({ aufgabe: x.aufgabe, klasse: x.klasse, aufbau: id })));
  const stufen = verbundMessung.stand().stufen?.length ? verbundMessung.stand().stufen : [3];
  const planVerbund = [...stufen.map(() => ({ aufgabe: 'verbund', klasse: 'gross', aufbau: 'geprueft' })), { aufgabe: 'verbund', klasse: 'gross', aufbau: 'solo' }];
  const planNormal = pruefstand.aufgabenListe().map((a) => ({ aufgabe: a.id }));
  const schaetze = (laeufe: { aufgabe?: string; klasse?: string; aufbau?: string }[]) => {
    const s = kosten.schaetze(laeufe, hist, satz);
    return { ...s, text: kosten.text(s) };
  };
  return { aufbau: schaetze(planAufbau), verbund: schaetze(planVerbund), normal: schaetze(planNormal) };
}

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
      // Reicht ein Agent, oder lohnt die tiefe Architektur? Der Vergleich Einzelagent gegen volles Bild, je Größe,
      // dazu der Satz, was gerade gilt – mit den Stufen, die der Hüter selbst gestellt hat.
      aufbau: aufbauMessung.stand(),
      aufbauWahl: aufbau.satz(undefined, (k) => aufbau.ausZahl(hueter.wert('aufbau.' + k))),
      // Gegen wen gemessen wird: je Größe genau eine Stufe, nicht alle drei. Ohne diesen Satz steht in der Anzeige nur
      // «Einzelagent gegen tiefe Architektur», und niemand weiß, welche Stufe gemeint ist.
      aufbauGegner: aufbau.gegnerSatz((k) => aufbau.ausZahl(hueter.wert('aufbau.' + k))),
      // Vor dem Start sichtbar: wie viele Läufe es werden und was sie voraussichtlich kosten (server/pruefstand/kosten.ts).
      kosten: kostenschaetzung(haupt),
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

  // Die Aufbaumessung: Einzelagent gegen die tiefe Architektur, auf realistischen Größen. Von Hand gestartet, weil
  // jeder Durchgang ein Vielfaches einer Leiterstufe kostet. Ohne Angaben gilt der eine Vergleich, um den es geht.
  if (was === 'aufbau' && !parts[3]) {
    const aufgaben = Array.isArray(b.aufgaben) ? b.aufgaben.map((x: unknown) => String(x)) : undefined;
    const aufbauten = Array.isArray(b.aufbauten) ? b.aufbauten.map((x: unknown) => String(x)).filter(aufbau.istAufbau) as aufbau.AufbauId[] : undefined;
    const r = aufbauMessung.starten(haupt, { aufgaben, aufbauten, wiederholungen: Number(b.wiederholungen) || 1 });
    if (!r.ok) throw haupt.httpError(409, r.text);
    return haupt.json(res, 200, { ok: true, text: r.text, aufbau: aufbauMessung.stand() });
  }

  // Schalter: darf der Prüfstand im Leerlauf von selbst laufen?
  if (was === 'an' && !parts[3]) {
    pruefstand.setAn(b.an !== false);
    return haupt.json(res, 200, { stand: pruefstand.stand() });
  }

  throw haupt.httpError(404, 'Unbekannter Prüfstand-Aufruf');
}
