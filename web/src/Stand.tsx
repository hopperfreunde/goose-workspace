// Reiter Stand im Agenten Dashboard: Zielzeile, ein Eingabefeld (Idee, Frage, Auftrag) und darunter
// die Liste mit «Wartet auf dich», «Läuft», «Als Nächstes», Eingang und «Alles andere».
// Ein Klick öffnet rechts das Fenster mit Plan und Ankern (StandFenster).
// Gezeichnet wird in StandKopf (oben) und StandListe (Liste); hier laufen nur die Datenzugriffe zusammen.
import React, { useCallback, useEffect, useState } from 'react';
import { css } from './css';
import { StandFenster } from './StandFenster';
import { StandKopf } from './StandKopf';
import { StandListe } from './StandListe';
import { StandWiedervorlage } from './StandWiedervorlage';
import type { Knopf, StandEintrag } from './standModel';
import {
  aendere, ignoriereEingang, inChat, inVorhaben, ladeEingang, ladeStand, loesche,
  ordneEingangZu, sendeEingabe, setzeOrdnung, type Ansicht, type Antwort, type Eingang,
} from './standDaten';

type Props = { projectId: string | null; projects?: { id: string; name: string }[]; onPick?: (id: string) => void; notify: (m: string) => void };

const klein = 'font-size:12px;color:var(--mu);line-height:1.5;';
const knopf = 'height:28px;padding:0 11px;border:1px solid var(--bd);border-radius:8px;background:var(--pan);color:var(--tx);cursor:pointer;font-size:12px;';
const kopfZeile = 'font-size:10.5px;letter-spacing:.05em;color:var(--mu);';

// Die beiden Reiter des Dashboards. Stand steht an der Stelle von Slices.
export function DashReiter({ aktiv, pick }: { aktiv: string; pick: (k: string) => void }) {
  const t: [string, string][] = [['uebersicht', 'Übersicht'], ['stand', 'Stand']];
  return (
    <div role="tablist" aria-label="Ansicht des Dashboards" style={css('display:flex;gap:4px;border-bottom:1px solid var(--bd);padding-bottom:0')}>
      {t.map(([k, n]) => (
        <button key={k} role="tab" aria-selected={aktiv === k} onClick={() => pick(k)}
          style={css('border:0;background:transparent;cursor:pointer;padding:7px 12px;font-size:13px;color:' + (aktiv === k ? 'var(--tx)' : 'var(--mu)') + ';font-weight:' + (aktiv === k ? 600 : 400) + ';border-bottom:2px solid ' + (aktiv === k ? 'var(--acc)' : 'transparent') + ';margin-bottom:-1px')}>{n}</button>
      ))}
    </div>
  );
}

export function Stand({ projectId, projects, onPick, notify }: Props) {
  const [v, setV] = useState<Ansicht | null>(null);
  const [eingang, setEingang] = useState<Eingang[]>([]);
  const [err, setErr] = useState('');
  const [offen, setOffen] = useState<string | null>(null);
  const [breite, setBreite] = useState(440);
  const [antwort, setAntwort] = useState<Antwort | null>(null);
  const [beschaeftigt, setBeschaeftigt] = useState(false);

  const laden = useCallback(async () => {
    if (!projectId) return;
    try {
      const [a, e] = await Promise.all([ladeStand(projectId), ladeEingang(projectId).catch(() => ({ eintraege: [] }))]);
      setV(a); setEingang(e.eintraege || []); setErr('');
    } catch (fehler: any) { setErr(fehler.message); }
  }, [projectId]);

  useEffect(() => { setV(null); setOffen(null); setAntwort(null); laden(); const t = setInterval(laden, 30000); return () => clearInterval(t); }, [laden]);

  // Eine Eingabe geht an den Server; der deutet sie und legt Eintrag, Antwort oder Eingang an.
  const senden = async (text: string) => {
    if (!projectId || beschaeftigt) return;
    setBeschaeftigt(true);
    try {
      const a = await sendeEingabe(projectId, text);
      setAntwort(a);
      if (a.eintrag) setOffen(a.eintrag.id);
      await laden();
    } catch (fehler: any) { notify('Die Eingabe ging nicht: ' + fehler.message); }
    finally { setBeschaeftigt(false); }
  };

  // Rückgängig macht genau das, was die Eingabe angelegt hat: Eintrag löschen oder Eingang verwerfen.
  const rueckgaengig = async () => {
    if (!projectId || !antwort) return;
    try {
      if (antwort.eintrag) await loesche(projectId, antwort.eintrag.id);
      else if (antwort.eingang) await ignoriereEingang(projectId, antwort.eingang.id);
      setAntwort(null);
      await laden();
    } catch (fehler: any) { notify('Rückgängig ging nicht: ' + fehler.message); }
  };

  const aktion = async (id: string, a: Knopf) => {
    if (!projectId) return;
    const e = alleEintraege(v).find((x) => x.id === id);
    try {
      if (a === 'abnehmen') await aendere(projectId, id, { zustand: 'abgenommen' });
      else if (a === 'zurueckstellen') await aendere(projectId, id, { zustand: 'zurueckgestellt' });
      else if (a === 'verwerfen') await aendere(projectId, id, { zustand: 'verworfen' });
      else if (a === 'herausnehmen') await aendere(projectId, id, { zustand: 'geplant', ausfuehrer: null, vorhaben: null });
      else if (a === 'imChat' && e) { await inChat(projectId, e); notify('Der Eintrag liegt jetzt bei einem Chat.'); }
      else if (a === 'inVorhaben' && e) { await inVorhaben(projectId, e); notify('Der Eintrag ist in die Vorhabenliste übernommen.'); }
      await laden();
    } catch (fehler: any) { notify('Das ging nicht: ' + fehler.message); }
  };

  // Ziehen zwischen den Gruppen: «Wartet» heißt warten, «Läuft» heißt in Arbeit, «Als Nächstes» heißt geplant.
  const zustand = async (id: string, z: string) => {
    if (!projectId) return;
    try { await aendere(projectId, id, { zustand: z }); await laden(); }
    catch (fehler: any) { notify('Verschieben ging nicht: ' + fehler.message); }
  };

  // Reihenfolge in «Als Nächstes»: erst den Zustand setzen (Reihenfolge gilt nur für geplante),
  // dann die gezogene Liste der Reihe nach speichern.
  const ordnen = async (ids: string[], gezogenId?: string) => {
    if (!projectId) return;
    try {
      if (gezogenId) {
        const e = alleEintraege(v).find((x) => x.id === gezogenId);
        if (e && e.zustand !== 'geplant') await aendere(projectId, gezogenId, { zustand: 'geplant' });
      }
      await setzeOrdnung(projectId, ids);
      await laden();
    } catch (fehler: any) { notify('Ordnen ging nicht: ' + fehler.message); }
  };

  const eingangZu = async (id: string, thema: string) => {
    if (!projectId) return;
    try { await ordneEingangZu(projectId, id, thema); await laden(); }
    catch (fehler: any) { notify('Zuordnen ging nicht: ' + fehler.message); }
  };

  const eingangWeg = async (id: string) => {
    if (!projectId) return;
    try { await ignoriereEingang(projectId, id); await laden(); }
    catch (fehler: any) { notify('Ignorieren ging nicht: ' + fehler.message); }
  };

  const ziehen = (ev: React.PointerEvent) => {
    ev.preventDefault(); const startX = ev.clientX; const start = breite;
    const bewegen = (x: PointerEvent) => setBreite(Math.min(760, Math.max(300, Math.round(start - (x.clientX - startX)))));
    const los = () => { window.removeEventListener('pointermove', bewegen); window.removeEventListener('pointerup', los); document.body.style.cursor = ''; };
    document.body.style.cursor = 'col-resize';
    window.addEventListener('pointermove', bewegen); window.addEventListener('pointerup', los);
  };

  if (!projectId) {
    const liste = projects || [];
    return (
      <div style={css('display:flex;flex-direction:column;gap:12px;max-width:560px')}>
        <div style={css(klein)}>Der Stand gehört immer zu einem Projekt. Wähle eines, um seinen Stand zu sehen. Lose Chats haben keinen Stand.</div>
        {liste.length === 0
          ? <div style={css(klein)}>Es gibt noch kein Projekt. Lege links unter „Neues Projekt“ eines an.</div>
          : <div style={css('display:flex;flex-direction:column;gap:6px')}>
              <div style={css(kopfZeile)}>PROJEKTE</div>
              {liste.map((p) => (
                <button key={p.id} onClick={() => onPick && onPick(p.id)}
                  style={css('text-align:left;padding:10px 12px;border:1px solid var(--bd);border-radius:10px;background:var(--pan);color:var(--tx);cursor:pointer;font-size:13px')}>{p.name}</button>
              ))}
            </div>}
      </div>
    );
  }
  if (err) return <div style={css(klein)}>Der Stand ist nicht lesbar: {err}</div>;
  if (!v) return <div style={css(klein)}>Wird geladen …</div>;

  return (
    <div style={css('display:flex;gap:12px;align-items:flex-start;width:100%;min-width:0')}>
      <div style={css('flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:14px')}>
        <StandKopf
          ziel={v.ziel} beschaeftigt={beschaeftigt} antwort={antwort}
          onSenden={senden} onRueckgaengig={rueckgaengig} onAntwortZu={() => setAntwort(null)} aufEintrag={setOffen} />

        {v.fehler && <div style={css('border:1px solid var(--err);border-radius:10px;padding:8px 10px;font-size:12px;color:var(--err)')}>In der Registerdatei stimmt etwas nicht: {v.fehler}</div>}
        {v.frisch > 0 && <div style={css('border:1px solid var(--bd);border-radius:10px;padding:8px 10px;font-size:12px;color:var(--mu)')}>Erstbefüllung: {v.frisch} Einträge aus der Vorhabenliste übernommen und in <code>plan/register.json</code> abgelegt.</div>}

        <StandWiedervorlage liste={v.vorschlaege || []} aufEintrag={setOffen} />

        <StandListe
          g={v.g} themen={v.themen || []} wellen={v.wellen || []} eingang={eingang}
          gewaehlt={offen} aufEintrag={setOffen} aktion={aktion} zustand={zustand} ordnen={ordnen}
          eingangZu={eingangZu} eingangWeg={eingangWeg} />

        <div style={css('display:flex;align-items:center;gap:10px;flex-wrap:wrap')}>
          <div style={css(klein + 'flex:1 1 240px')}>{v.zaehl.eintraege || 0} Einträge im Register. Gezählt wird nur, was in der Vorhabenliste steht; das Register verweist darauf.</div>
          <button onClick={laden} style={css(knopf)}>Aktualisieren</button>
        </div>
      </div>

      {offen && (
        <div role="separator" aria-orientation="vertical" aria-label="Breite des Fensters ziehen" title="Ziehen, um die Breite zu ändern"
          onPointerDown={ziehen}
          style={css('flex:0 0 9px;align-self:stretch;cursor:col-resize;border-radius:4px;background:linear-gradient(90deg,transparent 3px,var(--bd) 3px,var(--bd) 6px,transparent 6px)')} />
      )}
      {offen && <StandFenster projectId={projectId} eintragId={offen} breite={breite} onClose={() => setOffen(null)} />}
    </div>
  );
}

// Alle Einträge einer Ansicht, gleich in welcher Gruppe. Kurz und ohne Zustand, damit es überall gilt.
function alleEintraege(v: Ansicht | null): StandEintrag[] {
  if (!v) return [];
  return [...v.g.wartet, ...v.g.laeuft, ...v.g.naechstes, ...v.g.eingeklappt];
}
