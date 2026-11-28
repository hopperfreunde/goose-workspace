// Für Projekte, die nicht die Weboberfläche selbst sind: dort gibt es nichts einzuspielen und nichts neu zu starten.
// Der letzte Schritt ist das Zusammenführen der vorgemerkten Zweige in den Hauptzweig, alle auf einmal. Danach
// wandern die Vorhaben nach «Eingespielt, noch nicht geprüft» und warten dort auf das «Passt» des Nutzers.
// Der Knopf ist zweistufig wie der Einspielknopf: erst nachfragen, der zweite Klick führt zusammen.
import { useState } from 'react';
import { api } from './api';
import { css } from './css';
import { btn, nrOf, small } from './vorhabenDaten';

export function HauptzweigUebernehmen({ base, anzahl, vt, vtBusy, laeuft, notify, onDone }: {
  base: string; anzahl: number; vt: { ok: boolean; gruende: string[] } | null; vtBusy: boolean; laeuft: boolean;
  notify: (m: string) => void; onDone: () => void | Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  // Gesperrt, solange geprüft wird, die Zweige nicht zusammenpassen oder noch ein Vorhaben läuft.
  const sperrt = busy || vtBusy || !(vt && vt.ok) || laeuft;
  const uebernehmen = async () => {
    if (busy) return; setBusy(true);
    try {
      const r: any = await api(base + '/uebernehmen', { method: 'POST', body: {} });
      const ids: string[] = Array.isArray(r?.uebernommen) ? r.uebernommen.map(String) : [];
      notify(ids.length
        ? ids.map((x) => 'Nr. ' + nrOf(x)).join(', ') + (ids.length === 1 ? ' ist im Hauptzweig' : ' sind im Hauptzweig')
        : 'Es kam nichts Neues in den Hauptzweig');
      await onDone();
    } catch (e: any) { notify(e.message); }
    setBusy(false);
  };
  const titel = laeuft
    ? 'Es läuft noch ein Vorhaben. Halte es an oder warte, bis es fertig ist.'
    : vt && !vt.ok
      ? 'Die vorgemerkten Zweige passen nicht zusammen. Nimm ein Vorhaben heraus oder arbeite den Hauptzweig im Zweig ein.'
      : 'Führt die vorgemerkten Zweige in einem Zug in den Hauptzweig zusammen. Es wird nichts neu gestartet; danach fehlt nur noch dein «Passt» bei jedem Vorhaben.';
  return (
    <div style={css('display:flex;flex-direction:column;gap:6px;border-top:1px solid var(--bd);padding-top:8px')}>
      <div style={css(small + 'font-size:11.5px;line-height:1.45')}>Dieses Projekt ist nicht die Weboberfläche selbst, es wird also nichts neu gestartet. Hier werden die vorgemerkten Zweige in den Hauptzweig zusammengeführt; danach warten die Vorhaben unten unter «Eingespielt, noch nicht geprüft» auf dein «Passt».</div>
      <button disabled={sperrt} onClick={() => { if (sure) { setSure(false); uebernehmen(); } else { setSure(true); setTimeout(() => setSure(false), 4000); } }} title={titel}
        style={css(btn + 'height:26px;align-self:flex-start;' + (sperrt ? 'opacity:.5;cursor:default;' : 'border-color:var(--acc);color:var(--acc);font-weight:600'))}>{busy ? 'Wird zusammengeführt …' : sure ? 'Wirklich in den Hauptzweig?' : 'In den Hauptzweig übernehmen (' + anzahl + ')'}</button>
    </div>
  );
}
