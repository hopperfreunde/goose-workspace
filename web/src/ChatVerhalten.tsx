// Einstellungsreiter «Chatverhalten»: zwei Regler, die steuern, wie die Modelle in freien Chats antworten.
import React, { useEffect, useState } from 'react';
import { api } from './api';
import { css } from './css';
import { BerichtVorschau } from './BerichtVorschau';

const box = 'border:1px solid var(--bd);border-radius:12px;background:var(--pan);padding:14px 16px;';
const h3 = 'margin:0 0 6px;font-size:14px;font-weight:600;';
const mu = 'font-size:12.5px;color:var(--mu);';

function Regler({ titel, links, rechts, wert, aendern, hinweis }: { titel: string; links: string; rechts: string; wert: number; aendern: (n: number) => void; hinweis: string }) {
  return (
    <section style={css(box)}>
      <h3 style={css(h3)}>{titel}</h3>
      <div style={css('display:flex;align-items:center;gap:12px;margin:10px 0 6px')}>
        <span style={css('flex:0 0 70px;font-size:13px;text-align:right')}>{links}</span>
        <input type="range" min={0} max={100} step={5} value={wert} aria-label={titel} onChange={(e) => aendern(Number(e.target.value))} style={css('flex:1 1 0;min-width:0;accent-color:var(--acc)')} />
        <span style={css('flex:0 0 70px;font-size:13px')}>{rechts}</span>
      </div>
      <div style={css(mu)}>{hinweis}</div>
    </section>
  );
}

export function ChatVerhalten({ notify }: { notify: (t: string) => void }) {
  const [w, setW] = useState<{ fach: number; laenge: number } | null>(null);
  const [berichtAn, setBerichtAn] = useState(true);
  const [artefaktAn, setArtefaktAn] = useState(true);
  useEffect(() => { api('/api/settings').then((s: any) => { setW({ fach: Number(s.chatFach ?? 50), laenge: Number(s.chatLaenge ?? 50) }); setBerichtAn(s.berichtRegler !== false); setArtefaktAn(s.artefaktHinweis !== false); }).catch((e) => notify(e.message)); }, []);
  if (!w) return <div style={css(mu)}>Wird geladen …</div>;
  const put = (neu: { fach: number; laenge: number }) => { setW(neu); api('/api/settings', { method: 'PUT', body: { chatFach: neu.fach, chatLaenge: neu.laenge } }).catch((e) => notify(e.message)); };
  const stufe = (n: number, a: string, b: string, c: string) => (n <= 35 ? a : n >= 65 ? c : b);
  return (
    <div style={css('display:flex;flex-direction:column;gap:14px;max-width:720px')}>
      <div style={css(mu)}>Die Regler gelten für die Antworten in freien Chats und Projektchats. Für den Arbeitsverlauf der Vorhabenliste gilt nur der Prüferbericht am Ende eines Laufs, siehe unten. Sie wirken ab der nächsten Nachricht. Braucht eine Aufgabe zwingend viel Text oder Genauigkeit, darf das Modell trotzdem davon abweichen.</div>
      <Regler titel="Fachlichkeit" links="Laie" rechts="Experte" wert={w.fach} aendern={(n) => put({ ...w, fach: n })}
        hinweis={stufe(w.fach, 'Einfache Sprache, kaum Fachbegriffe, Erklärungen in Alltagsworten.', 'Ausgewogen: Fachbegriffe, wo sie nützen.', 'Fachsprache und genaue Bezeichnungen, dafür komplexer.')} />
      <Regler titel="Länge" links="kurz" rechts="ausführlich" wert={w.laenge} aendern={(n) => put({ ...w, laenge: n })}
        hinweis={stufe(w.laenge, 'Ergebnis zuerst, nur das Nötigste.', 'Ausgewogen: kurz, aber mit Begründung.', 'Mit Begründung, Zusammenhängen und Beispielen.')} />
      <div style={css(mu)}>Jede Stellung schickt eine kurze Stilvorgabe mit, in der Mitte eine milde: verständlich, aber ohne Grundlagen zu erklären, und knapp, aber mit Begründung.</div>
      <BerichtVorschau fach={w.fach} laenge={w.laenge} an={berichtAn} notify={notify} setzen={(b) => { setBerichtAn(b); api('/api/settings', { method: 'PUT', body: { berichtRegler: b } }).catch((e) => notify(e.message)); }} />
      <section style={css(box)}>
        <label style={css('display:flex;align-items:center;gap:8px;cursor:pointer')}>
          <input type="checkbox" checked={artefaktAn} style={css('accent-color:var(--acc);width:16px;height:16px')}
            onChange={(e) => { const an = e.target.checked; setArtefaktAn(an); api('/api/settings', { method: 'PUT', body: { artefaktHinweis: an } }).catch((err) => notify(err.message)); }} />
          <span style={css('font-weight:600')}>Vorschauen im Chat anbieten</span>
        </label>
        <div style={css(mu)}>
          {artefaktAn
            ? 'Goose schreibt Oberflächen, Seiten und Prototypen als Artefakt, das im Reiter Artefakte lebendig wird. Der Hinweis steht bei jeder Nachricht und kostet ein paar Zeichen.'
            : 'Aus: Der Hinweis entfällt bei jeder Nachricht und spart Zeichen. Goose baut dann nur auf ausdrückliche Bitte eine Vorschau, und die erscheint erst, wenn er den Block von selbst schreibt.'}
        </div>
        <div style={css(mu)}>Die Einstellung gilt ab der nächsten Nachricht und nur für freie Chats und Projektchats, nicht für die Läufe der Vorhabenliste.</div>
      </section>
    </div>
  );
}
