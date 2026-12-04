// Detailansicht eines Vorhabens: Kopf mit Zustand und Pruefkarte, darunter die Vorhabenkarte mit Aufteilen.
// Aus PlanPanel.tsx ausgelagert, damit die Datei unter ihrer Grenze bleibt. Nur verschoben, nichts umgebaut.
import React, { useEffect, useState } from 'react';
import { api } from './api';
import { css } from './css';
import { ProfilWahl } from './ProfilWahl';
import { PruefKarte } from './PruefKarte';
import { Laufnotizen } from './Laufnotizen';
import { Vorhabenkarte, type KarteModus } from './Vorhabenkarte';
import { STATUS, btn, btnOn, field, ghost, nrOf, small, type Group, type Item } from './vorhabenDaten';
import { ZweigBox } from './planTeile';

export type Act = (p: string, m: string, b?: unknown, ok?: string) => Promise<any>;

export function Detail({ item, group, blockedBy, autoSplit, fixes, base, act, notify, onBack, onMenu, onOpen, onRevision }: {
  item: Item; group: Group | null; blockedBy: string | null; autoSplit: boolean; fixes: Item[]; base: string; act: Act; notify: (m: string) => void; onBack: () => void; onMenu: (el: HTMLElement) => void; onOpen: (id: string) => void; onRevision: (vorschlag?: string) => void;
}) {
  const [splitting, setSplitting] = useState(autoSplit);
  useEffect(() => { if (autoSplit) setSplitting(true); }, [autoSplit]); const [split, setSplit] = useState('');
  const patch = (b: any, ok?: string) => act('/items/' + item.id, 'PATCH', b, ok);
  // Doppelungen dieses Vorhabens mit anderen offenen: rechnet der Server, wird nur beim Öffnen geholt
  const [doppelt, setDoppelt] = useState<{ id: string; nr: string; titel: string; wert: number }[]>([]);
  useEffect(() => { let weg = false; api(base + '/doppelt').then((r: any) => { if (weg) return; const paare = Array.isArray(r?.paare) ? r.paare : []; const xs: { id: string; nr: string; titel: string; wert: number }[] = []; for (const q of paare) { if (q?.a?.id === item.id) xs.push({ ...q.b, wert: q.wert }); else if (q?.b?.id === item.id) xs.push({ ...q.a, wert: q.wert }); } setDoppelt(xs); }).catch(() => setDoppelt([])); return () => { weg = true; }; }, [base, item.id]);
  // Umgesetzt und fertig zeigen die Karte im Prüfmodus: Urteil und Ergebnis zählen mehr als die Schätzung
  const modus: KarteModus = item.status === 'umgesetzt' || item.status === 'fertig' ? 'pruefung' : 'einschaetzung';

  const kopf = (
    <>
      {(item.status === 'umgesetzt' || item.status === 'bearbeitung') && <ZweigBox base={base} id={item.id} umgesetzt={item.status === 'umgesetzt'} nr={item.id.replace(/^v-/, '')} notify={notify} onDone={() => { window.dispatchEvent(new CustomEvent('webui-plan', { detail: base.split('/')[3] })); }} />}
      {!item.gruppe && <ProfilWahl profil={item.profil} eff={item.profilEff} vorschlag={item.profilVorschlag} grund={item.profilGrund} offen={item.status === 'offen'} onChange={(b) => patch(b)} />}
      {blockedBy && <div style={css('border:1px solid var(--err);border-radius:10px;padding:8px 10px;font-size:12px;line-height:1.5;color:var(--err)')}>Wartet: {blockedBy}. Stelle das Verworfene wieder her oder verwirf auch dieses Vorhaben (Rechtsklick auf die Nummer in der Zeitleiste oder die drei Punkte).</div>}
      {item.status === 'umgesetzt' && (
        <div style={css('border:1px solid var(--acc);border-radius:10px;padding:8px 10px;font-size:12px;line-height:1.5;display:flex;flex-direction:column;gap:6px')}>
          <div>Umgesetzt: Der Prüfer hat die Abnahmekriterien bestätigt. Es hält nichts auf, die Arbeit geht weiter. Mit dem Vormerken und Einspielen wird es still fertig.</div>
          <div style={css('display:flex;gap:6px;flex-wrap:wrap')}>
            <button onClick={() => patch({ status: 'fertig' }, 'Nr. ' + nrOf(item.id) + ' ist fertig')} style={css(btnOn)}>Passt</button>
            <button onClick={() => onRevision()} title="Öffnet die Revision: neue Einschätzung oder Unzufriedenheit erklären, dann kommt das Vorhaben zurück in die Vorhabenliste" style={css(btn + 'color:var(--warn)')}>Revision</button>
            <span style={css(small + 'align-self:center')}>Unzufrieden? Dann Revision.</span>
            {item.autopruefung?.laeuft && <span style={css(small + 'align-self:center;color:var(--acc)')}>Automatische Prüfung läuft …</span>}
          </div>
        </div>
      )}
      {item.status === 'fertig' && <div style={css(small)}>Fertig und gesperrt. Unten kannst du eine Nachbesserung beschreiben, daraus wird ein neuer Eintrag mit Bezug auf diese Nummer.</div>}
      {item.zu && <div style={css('font-size:11.5px;color:var(--warn)')}>↩ Nachbesserung zu Nr. {nrOf(item.zu)}</div>}
      {fixes.length > 0 && <div style={css('font-size:11.5px;display:flex;flex-wrap:wrap;gap:4px 8px;align-items:center')}><span style={css(small)}>Nachbesserungen:</span>{fixes.map((x) => <button key={x.id} onClick={() => onOpen(x.id)} style={css(ghost + 'padding:0 4px;color:var(--warn)')}>Nr. {nrOf(x.id)} {STATUS[x.status]}</button>)}</div>}
      {(item.status === 'umgesetzt' || item.status === 'fertig') && <PruefKarte base={base} item={item} notify={notify} offenStart onDone={() => window.dispatchEvent(new CustomEvent('webui-plan', { detail: base.split('/')[3] }))} onRevision={onRevision} />}
      <Laufnotizen notizen={item.laufnotizen} />
    </>
  );

  return (
    <div className="sbscroll" style={css('flex:1 1 0;min-width:0;overflow-y:auto;padding:8px 12px 14px;display:flex;flex-direction:column;gap:10px;animation:plInR .18s ease-out')}>
      <div style={css('display:flex;align-items:center;gap:4px;position:relative')}>
        <button onClick={onBack} style={css(ghost + 'padding-left:0')}>← Liste</button>
        <span style={css('flex:1 1 0')} />
        <button aria-label="Weitere Aktionen" onClick={(ev) => onMenu(ev.currentTarget)} title="Weitere Aktionen" style={css(ghost + 'font-size:15px;line-height:1')}>…</button>
      </div>
      <Vorhabenkarte base={base} item={item} modus={modus} group={group} doppelt={doppelt} onOpen={onOpen}
        onTitel={(t) => patch({ titel: t })}
        onDocSave={async (text) => !!(await act('/items/' + item.id + '/doc', 'PUT', { text }, 'Beschreibung gespeichert'))}
        gespraech={false}
        kopfExtra={kopf}
        fuss={splitting && (
          <div style={css('border:1px solid var(--bd);border-radius:10px;padding:9px 10px;display:flex;flex-direction:column;gap:6px')}>
            <div style={css(small)}>Teile, ein Titel je Zeile, in dieser festen Reihenfolge</div>
            <textarea value={split} onChange={(x) => setSplit(x.target.value)} rows={4} style={css(field)} placeholder={'Oberfläche mit Platzhaltern\nFunktion im Backend\nAnbindung und Prüfung'} />
            <div style={css('display:flex;gap:6px')}>
              <button onClick={async () => { const titles = split.split('\n').map((x) => x.trim()).filter(Boolean); if (await act('/items/' + item.id + '/split', 'POST', { titles }, 'Aufgeteilt')) { setSplitting(false); onBack(); } }} style={css(btnOn)}>Aufteilen</button>
              <button onClick={() => setSplitting(false)} style={css(btn)}>Abbrechen</button>
            </div>
          </div>
        )}
      />
    </div>
  );
}
