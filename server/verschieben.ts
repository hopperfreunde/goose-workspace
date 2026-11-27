// Vorhaben aus einem Projekt in ein anderes verschieben: für den Rechtsklick in der offenen Vorhabenliste,
// wenn ein Eintrag im falschen Projekt gelandet ist. Die Liste gehört dem Projekt (plan/vorhaben.json im
// Projektordner), deshalb heißt Verschieben: hier austragen, dort mit neuer Nummer eintragen, Beschreibung mitnehmen.
// Nur offene (und verworfene) Vorhaben lassen sich verschieben; laufende, umgesetzte und fertige hängen an
// Zweig, Lauf und Abnahme des alten Projekts und bleiben dort.
import fs from 'node:fs';
import path from 'node:path';
import { PlanError, loadPlan, savePlan, docPfad, readDoc, MAX_ITEMS, type Plan, type Item } from './plan.ts';

export type ProjektOrt = { id: string; name: string; folder: string };
export type Verschoben = { alt: string; neu: string; titel: string };

const now = () => new Date().toISOString();
const machebar = (i: Item) => i.status === 'offen' || i.status === 'verworfen';

// Ganze Verbünde: ein Teil zieht seinen Sammelkopf und alle Geschwister mit. Sonst bliebe im alten Projekt
// ein halber Verbund stehen, dessen Teile nicht mehr zusammenpassen (feste Reihenfolge, Nummern der Teile).
function mitVerbund(p: Plan, ids: string[]): Set<string> {
  const alle = new Map(p.items.map((i) => [i.id, i]));
  const set = new Set<string>();
  for (const id of ids) {
    const it = alle.get(id);
    if (!it) throw new PlanError(404, 'Dieses Vorhaben gibt es in diesem Projekt nicht');
    const kopf = it.gruppe ? it.id : it.eltern;
    if (kopf && alle.has(kopf)) {
      set.add(kopf);
      for (const k of p.items) if (k.eltern === kopf) set.add(k.id);
    } else set.add(it.id);
  }
  return set;
}

// Kopiert die alten Fassungen (plan/vorhaben/<id>/f<n>.md) mit, damit die Beschreibungsgeschichte erhalten bleibt.
function fassungenMitnehmen(quelle: string, ziel: string, alt: string, neu: string) {
  const von = path.join(path.dirname(docPfad(quelle, alt)), alt);
  if (!fs.existsSync(von)) return;
  const nach = path.join(path.dirname(docPfad(ziel, neu)), neu);
  try { fs.cpSync(von, nach, { recursive: true }); } catch { /* Verlauf ist Beiwerk, das Verschieben zählt */ }
}

export function verschiebe(quelle: ProjektOrt, ziel: ProjektOrt, ids: unknown): { verschoben: Verschoben[]; verbund: string | null } {
  if (quelle.id === ziel.id) throw new PlanError(400, 'Das ist dasselbe Projekt');
  if (!fs.existsSync(quelle.folder)) throw new PlanError(409, 'Der Ordner des bisherigen Projekts existiert nicht mehr');
  if (!fs.existsSync(ziel.folder)) throw new PlanError(409, 'Der Ordner des Zielprojekts existiert nicht mehr');
  const wahl = (Array.isArray(ids) ? ids : []).map(String).filter(Boolean);
  if (!wahl.length) throw new PlanError(400, 'Es wurde kein Vorhaben gewählt');

  const pf = loadPlan(quelle.folder);
  const pz = loadPlan(ziel.folder);
  const set = mitVerbund(pf, wahl);
  const betroffen = pf.items.filter((i) => set.has(i.id));

  const gesperrt = betroffen.filter((i) => !machebar(i));
  if (gesperrt.length) {
    const i = gesperrt[0];
    throw new PlanError(409, i.status === 'bearbeitung'
      ? 'Nr. ' + i.id.slice(2) + ' läuft gerade. Verschieben geht erst, wenn der Prozess abgeschlossen oder abgebrochen ist.'
      : 'Nr. ' + i.id.slice(2) + ' ist schon ' + (i.status === 'fertig' ? 'fertig' : 'umgesetzt') + '. Umgesetzte und fertige Vorhaben bleiben in ihrem Projekt, weil Zweig und Abnahme dazugehören. Beschreibe die Arbeit im anderen Projekt als neues Vorhaben.');
  }
  if (pz.items.length + betroffen.length > MAX_ITEMS) throw new PlanError(409, 'Im Zielprojekt ist die Liste voll (höchstens ' + MAX_ITEMS + ' Einträge)');

  // Reihenfolge des alten Projekts bestimmt, in welcher Folge die Vorhaben drüben unten angehängt werden
  const pos = new Map(pf.order.map((id, k) => [id, k]));
  const geordnet = [...betroffen].sort((a, b) => (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9));

  // Neue Nummern aus dem Zähler des Zielprojekts; die Querverweise werden mit übersetzt
  const map = new Map<string, string>();
  for (const it of geordnet) map.set(it.id, 'v-' + pz.next++);
  const verschoben: Verschoben[] = [];
  for (const it of geordnet) {
    const neu = map.get(it.id)!;
    const text = readDoc(quelle.folder, it.id);
    const kopie: Item = {
      ...it, id: neu, geaendert: now(),
      eltern: it.eltern ? map.get(it.eltern) ?? null : null,
      abhaengig: it.abhaengig.filter((d) => map.has(d)).map((d) => map.get(d)!),
      zu: it.zu && map.has(it.zu) ? map.get(it.zu)! : null,
      // Pakete, Herkunftschat und Git-Zweig gehören zum alten Projekt und werden dort nicht mitgenommen
      paket: null, chat: null, zweig: null, fassung: 1,
    };
    delete (kopie as any).vorschlag;
    pz.items.push(kopie);
    if (!kopie.gruppe) pz.order.push(kopie.id);
    fs.mkdirSync(path.dirname(docPfad(ziel.folder, neu)), { recursive: true });
    fs.writeFileSync(docPfad(ziel.folder, neu), text || '', 'utf8');
    fassungenMitnehmen(quelle.folder, ziel.folder, it.id, neu);
    verschoben.push({ alt: it.id, neu, titel: it.titel });
  }

  // Im alten Projekt austragen: Reihenfolge kürzen, Verweise auf die Gegangenen entfernen, damit nichts ins Leere zeigt
  pf.items = pf.items.filter((i) => !set.has(i.id));
  pf.order = pf.order.filter((id) => !set.has(id));
  for (const o of pf.items) {
    if (o.abhaengig.some((d) => set.has(d))) o.abhaengig = o.abhaengig.filter((d) => !set.has(d));
    if (o.zu && set.has(o.zu)) o.zu = null;
  }

  savePlan(quelle.folder, pf);
  savePlan(ziel.folder, pz);
  const kopf = betroffen.find((i) => i.gruppe);
  return { verschoben, verbund: kopf ? kopf.titel : null };
}
