// Routen der Werkstatt: der Rezeptsatz, mit dem alle Projekte laufen, als lebende Dateien mit Fassungen, Verlauf und
// Wirkung. Reine Dateiarbeit über server/werkstatt.ts; gedacht für den Reiter Rezepte (Knopf «Werkstatt»).
// Wichtig für die Anzeige: jede Fassung bekommt ihre Zeilenbilanz gegenüber der vorigen, damit man sieht, was sich
// geändert hat. Der Hüter trägt nach der Messung Quote und Urteil nach; bis dahin steht die Fassung offen.
import * as werkstatt from '../werkstatt.ts';
import * as pruefstand from '../pruefstand/index.ts';
import * as hueterRoute from './hueter.ts';
import type { Haupt } from '../main.ts';
import http from 'node:http';
import { WEITER } from './weiter.ts';

// Fassung für die Anzeige: mit Zeilenbilanz zur vorigen Fassung und lesbarem Urteil.
function fassungenMitWirkung(key: string) {
  const l = werkstatt.listeFassungen(key);
  return l.map((f) => {
    const neu = werkstatt.fassungstext(key, f.n);
    const alt = f.n > 1 ? werkstatt.fassungstext(key, f.n - 1) : null;
    return { ...f, delta: neu != null && alt != null ? werkstatt.delta(alt, neu) : null };
  });
}

export async function routenWerkstatt(haupt: Haupt, req: http.IncomingMessage, res: http.ServerResponse, url: URL, m: string, parts: string[]) {
  if (parts[1] !== 'werkstatt') return WEITER;
  const was = parts[2] || '';
  // Beim ersten Aufruf entsteht die Werkstatt (Kopie der Rezepte aus der Vorlage, fehlende Dateien kommen nach).
  const meta = werkstatt.oeffnen(haupt.templatePath());
  const ordner = { rezepte: werkstatt.rezeptordnerVon(), quelle: meta.basis };
  const wirksam = { profile: !!werkstatt.rezeptordnerFuer(), agenten: !!werkstatt.agentenordnerFuer() };

  // Übersicht: Dateien, Verlauf, Schalter. Die Dateiinhalte kommen erst beim Öffnen einer Datei.
  if (!was && m === 'GET') {
    return haupt.json(res, 200, {
      ordner, wirksam, hueter: werkstatt.hueterRezepte(),
      projekte: haupt.db.projects().length,
      dateien: werkstatt.dateien().map((d) => ({ key: d.key, name: d.name, groesse: d.groesse, fassungen: d.fassungen })),
      verlauf: werkstatt.verlauf(40).reverse(),
    });
  }

  // Der Hüter arbeitet für alle Projekte an einem Rezeptsatz; sein Stand liegt einmal unter data/werkstatt/hueter.
  // Gelesen wird über alle Projektordner zusammen, damit «Erfolg» nicht von einem zufälligen Projekt abhängt.
  if (was === 'hueter' && m === 'GET') {
    const folders = haupt.db.projects().map((p) => p.folder);
    hueterRoute.oeffnen(folders);
    return haupt.json(res, 200, hueterRoute.uebersicht(folders));
  }

  // Der Aufgabenkorb: die Leiter (feste Stufen und gewachsene aus JSON), die Vorschläge aus echten Fehlschlägen und
  // die Entwürfe, die noch niemand fertig geschrieben hat. Reine Dateiarbeit; ein kaputter Eintrag wird genannt.
  if (was === 'korb' && m === 'GET') return haupt.json(res, 200, pruefstand.korbStand());

  // Eine Datei: Inhalt, Fassungen und Wirkung.
  if (was === 'datei' && m === 'GET') {
    const key = String(url.searchParams.get('key') || '');
    const text = werkstatt.lies(key);
    if (text == null) throw haupt.httpError(404, 'Diese Rezeptdatei gibt es in der Werkstatt nicht');
    return haupt.json(res, 200, { key, text, ordner, wirksam, hueter: werkstatt.hueterRezepte(), fassungen: fassungenMitWirkung(key) });
  }

  // Den Inhalt einer bestimmten Fassung lesen (zum Ansehen, bevor man zurückspringt).
  if (was === 'fassung' && m === 'GET') {
    const key = String(url.searchParams.get('key') || ''); const n = Number(url.searchParams.get('n'));
    const text = werkstatt.fassungstext(key, n);
    if (text == null) throw haupt.httpError(404, 'Diese Fassung gibt es nicht');
    return haupt.json(res, 200, { key, n, text });
  }

  if (m !== 'POST') throw haupt.httpError(405, 'Methode nicht erlaubt');
  const b: any = await haupt.readBody(req, 300_000);

  // Von Hand ändern. Dieselbe Prüfung wie beim Hüter: Struktur und Sicherheitsregeln bleiben.
  if (was === 'datei' && !parts[3]) {
    const r = werkstatt.schreiben(String(b.key || ''), String(b.text ?? ''), { grund: String(b.grund || 'Von Hand geändert').slice(0, 300), art: 'hand' });
    if (!r.ok) throw haupt.httpError(400, r.grund || 'Die Änderung wurde nicht übernommen');
    return haupt.json(res, 200, { ...r, fassungen: fassungenMitWirkung(String(b.key || '')) });
  }

  // Zurück auf eine frühere Fassung. Das ist selbst wieder eine neue Fassung, keine gelöschte Zeile.
  if (was === 'zurueck' && !parts[3]) {
    const r = werkstatt.zurueck(String(b.key || ''), Number(b.n), String(b.grund || '').slice(0, 300));
    if (!r.ok) throw haupt.httpError(400, r.grund || 'Zurückspringen nicht möglich');
    return haupt.json(res, 200, { ...r, fassungen: fassungenMitWirkung(String(b.key || '')) });
  }

  // Aus einem echten Fehlschlag einen Aufgabenenwurf machen. Der Entwurf ist absichtlich unfertig und wird noch nicht
  // gespielt: Aufgabe, Hüllen und Prüfdatei schreibt ein Mensch, danach fällt «entwurf» in der Datei weg.
  if (was === 'korb' && parts[3] === 'entwurf' && !parts[4]) {
    const r = pruefstand.entwurfAusVorschlag(String(b.at || ''));
    if (!r.ok) throw haupt.httpError(400, r.text);
    return haupt.json(res, 200, { ...r, korb: pruefstand.korbStand() });
  }
  // Eine fertige Stufe bauen: der Hüter schreibt Aufgabe, Hüllen, Prüfdatei und Musterlösung, die Gegenprobe prüft
  // sie (Hüllen scheitern, Lösung besteht, zweimal gleich). Erst dann steht die Aufgabe als JSON im Korb.
  if (was === 'korb' && parts[3] === 'bauen' && !parts[4]) {
    const r = await pruefstand.neueAufgabe(haupt, b.klasse ? { klasse: String(b.klasse) } : undefined);
    if (!r.ok) throw haupt.httpError(400, r.text);
    return haupt.json(res, 200, { ...r, korb: pruefstand.korbStand() });
  }
  if (was === 'korb' && parts[3] === 'entwurf-entfernen' && !parts[4]) {
    const r = pruefstand.entwurfWeg(String(b.slug || ''));
    if (!r.ok) throw haupt.httpError(400, r.text);
    return haupt.json(res, 200, { ...r, korb: pruefstand.korbStand() });
  }

  // Schalter: darf der Hüter die Anweisungen der Rezepte selbst fortschreiben?
  if (was === 'hueter' && !parts[3]) {
    werkstatt.setHueterRezepte(b.an !== false);
    return haupt.json(res, 200, { hueter: werkstatt.hueterRezepte() });
  }

  throw haupt.httpError(404, 'Unbekannter Werkstatt-Aufruf');
}
