// Prüfstand: derselbe Auftrag läuft durch die ganze Architektur, einmal mit dem jetzigen Rezept und einmal mit
// Vorschlägen des Hüters. Hier sieht man das Ergebnis, den Grund (Beleg) und ob der Prüfstand im Leerlauf messen darf.
import React, { useCallback, useEffect, useState } from 'react';
import { css } from './css';
import { api } from './api';

type Teil = { id: string; name: string; ok: boolean; punkte: number; dauer: number; versuche: number; pakete: number; fehler?: string; beleg?: string; treffer?: number };
type Ergebnis = { variante: string; slug: string; herkunft?: string; ok: boolean; punkte: number; dauer: number; versuche: number; pakete: number; fehler?: string; beleg?: string; vorab?: boolean; aufgaben?: Teil[]; durchgaenge?: number; treffer?: number; umfang?: number };
type Ablage = { slug: string; name: string; beschreibung?: string; dateien: string[]; fehler?: string };
type Beleg = { at: string; variante: string; ok: boolean; beleg?: string; fehler?: string };
type Stand = { an: boolean; laeuft: boolean; seit?: string; schritt?: string; letzterLauf?: string; key?: string; ergebnisse: Ergebnis[]; gewaehlt?: string; hinweis?: string; belege: Beleg[] };
type Entwurf = { at: string; name: string; grund: string; dateien: string[]; art?: string; stellen?: string[] };
type Aufgabe = { id: string; name: string; kurz: string; herkunft?: string; klasse?: string; quelle?: string; beweis?: boolean };
// Eine im Prüfstand gewonnene Fassung gilt erst als Fortschritt, wenn echte Läufe sie bestätigen.
type Offen = { key: string; von?: number; nach: number; rolle?: string; at?: string; quoteVorher?: number; versucheVorher?: number };
// Ein Eintrag im Archiv der Gleichstände: besteht so oft wie die jetzige Fassung, ist aber günstiger.
type FrontEintrag = { name: string; herkunft: string; at: string; masse: { treffer: number; tokens: number; dauer: number } };
// Die Verbundmessung: die große Aufgabe mit einer gewählten Zahl gleichzeitiger Umsetzer. Sie beantwortet die Frage,
// die die kleinen Stufen nicht beantworten können.
type Zug = { parallel: number; at: string; ok: boolean; dauer: number; tokens: number; versuche: number; umfang?: number; beleg?: string; gruppen: number; wandS: number; summeS: number; erledigt: number; konflikte: number };
type Verbund = { laeuft: boolean; schritt: string; at: string; stufen: number[]; zuege: Zug[]; einzeln?: { ok: boolean; dauer: number; tokens: number; beleg?: string }; text: string; hinweis?: string };
// Die Aufbaumessung: Einzelagent gegen die tiefe Architektur, je Vorhabensgröße. Sie beantwortet die Frage, ab wann
// sich mehrere Rollen überhaupt rechnen – und ob ein einzelner Agent nicht schon genügt.
type AufbauZug = { aufbau: string; aufgabe: string; klasse: string; at: string; ok: boolean; dauer: number; tokens: number; versuche: number; umfang?: number; beleg?: string };
type AufbauPaar = { aufgabe: string; klasse: string; pakete: number; stufe: string; stufeName: string };
type AufbauStand = { laeuft: boolean; schritt: string; at: string; aufgaben: string[]; zuege: AufbauZug[]; text: string; hinweis?: string; plan?: AufbauPaar[] };
// Was ein Messknopf voraussichtlich kostet, bevor jemand ihn drückt. Die Zahl kommt vom Server
// (server/pruefstand/kosten.ts): Tokens aus den bisherigen Läufen, Preis aus dem Verbrauchsprotokoll.
type Kosten = { laeufe: number; tokens: number | null; kosten: number | null; proLauf: number | null; obergrenze: boolean; grundlage: string; text: string };
type Daten = { kosten?: { normal?: Kosten; verbund?: Kosten; aufbau?: Kosten }; verbund?: Verbund; aufbau?: AufbauStand; aufbauWahl?: string; aufbauGegner?: string; stand: Stand; belege: Beleg[]; leerlauf: { ruhe: boolean; stilleSek: number }; ziel: string; dateien: { key: string; name: string }[]; varianten: Ablage[]; entwuerfe?: Entwurf[]; ablehnungen?: { name: string; grund: string }[]; aufgaben?: Aufgabe[]; bewaehrung?: { jetzt: Offen | null; wartend: Offen[] }; ablage: string; front?: { key: string; eintraege: FrontEintrag[]; pfad: string } };

// Die vier Aufbauten in Kurzform. Der Einzelagent ist der Vergleichsmaßstab, die anderen sind die Stufen der tiefen
// Architektur – in der Anzeige soll stehen, welche Rollen gemeint sind, nicht nur ein Schlüsselwort.
const AUFBAU_NAME: Record<string, string> = { solo: 'ein Agent', planer: 'Planer + 1 Umsetzer', parallel: 'Planer + mehrere Umsetzer', geprueft: 'Vollbild mit Prüfer' };

const sub = 'font-size:11.5px;color:var(--mu);line-height:1.45;';
const btn = 'padding:5px 9px;border:1px solid var(--bd);border-radius:7px;background:transparent;color:var(--tx);cursor:pointer;font-size:11.5px;white-space:nowrap;';
const mono = "font-family:'JetBrains Mono',monospace;font-size:11.5px;";
const inp = 'flex:1 1 120px;min-width:0;padding:4px 7px;border:1px solid var(--bd);border-radius:7px;background:transparent;color:var(--tx);font-size:11.5px;';
const wann = (iso?: string) => { if (!iso) return ''; const d = new Date(iso); return isNaN(d.getTime()) ? '' : d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }); };
// Ein Satz zur Schätzung, mit der Herleitung im Tooltip. Fehlt sie, steht dort nichts – eine Lücke ist besser als
// eine erfundene Zahl.
const geschaetzt = (k?: Kosten) => !k ? '' : k.text;
const herkunft = (k?: Kosten) => k ? k.grundlage : '';
const dauer = (ms: number) => ms < 60000 ? Math.round(ms / 1000) + ' s' : Math.round(ms / 60000) + ' min';

export function Pruefstand({ notify }: { notify: (t: string) => void }) {
  const [d, setD] = useState<Daten | null>(null);
  const [arbeitet, setArbeitet] = useState(false);
  const [name, setName] = useState('');
  const [stufen, setStufen] = useState('1, 3, 5');
  const basis = '/api/pruefstand';

  const laden = useCallback(() => api<Daten>(basis).then(setD).catch((e) => notify(e.message)), [basis, notify]);
  useEffect(() => { laden(); }, [laden]);
  useEffect(() => {
    if (!d?.stand.laeuft && !d?.verbund?.laeuft && !d?.aufbau?.laeuft) return;
    const t = setInterval(laden, 5000); return () => clearInterval(t);
  }, [d?.stand.laeuft, d?.verbund?.laeuft, d?.aufbau?.laeuft, laden]);

  const starten = async () => {
    setArbeitet(true);
    try { const r = await api<any>(basis + '/start', { body: {} }); notify(r.text); await laden(); }
    catch (e: any) { notify(e.message); } finally { setArbeitet(false); }
  };
  // Eine eigene Variante anlegen: eine Kopie des jetzigen Rezeptsatzes, die danach im Ordner geändert wird.
  const ablegen = async () => {
    setArbeitet(true);
    try { const r = await api<any>(basis + '/varianten', { body: { name: name.trim() || undefined } }); notify(r.text); setName(''); await laden(); }
    catch (e: any) { notify(e.message); } finally { setArbeitet(false); }
  };
  const entfernen = async (slug: string) => {
    try { const r = await api<any>(basis + '/varianten/' + encodeURIComponent(slug) + '/entfernen', { body: {} }); notify(r.text); await laden(); }
    catch (e: any) { notify(e.message); }
  };
  // Die Verbundmessung starten: die große Aufgabe, mehrfach, mit anderer Zahl gleichzeitiger Umsetzer.
  const verbundMessen = async () => {
    setArbeitet(true);
    try {
      const liste = stufen.split(/[,;\s]+/).map((x) => Number(x)).filter((x) => Number.isFinite(x) && x > 0);
      const r = await api<any>(basis + '/verbund', { body: { stufen: liste } });
      notify(r.text); await laden();
    } catch (e: any) { notify(e.message); } finally { setArbeitet(false); }
  };
  // Die Aufbaumessung starten: Einzelagent gegen volles Bild, auf einer mittleren und einer großen Aufgabe.
  const aufbauMessen = async () => {
    setArbeitet(true);
    try { const r = await api<any>(basis + '/aufbau', { body: {} }); notify(r.text); await laden(); }
    catch (e: any) { notify(e.message); } finally { setArbeitet(false); }
  };
  const schalter = async (an: boolean) => {
    try { await api(basis + '/an', { body: { an } }); await laden(); } catch (e: any) { notify(e.message); }
  };

  if (!d) return <div style={css(sub)}>Prüfstand wird geladen …</div>;
  const s = d.stand;
  const bw = d.bewaehrung || { jetzt: null, wartend: [] };
  const ruhe = d.leerlauf.ruhe ? 'Gerade ist Ruhe seit ' + Math.round(d.leerlauf.stilleSek / 60) + ' Minuten' : 'Die Modelle sind gerade beschäftigt, der Prüfstand wartet';
  const bester = (r: Ergebnis) => r.ok ? 'bestanden' : 'nicht bestanden';

  return (
    <div style={css('display:flex;flex-direction:column;gap:8px;border:1px solid var(--bd);border-radius:10px;padding:10px')}>
      <div style={css('display:flex;align-items:center;gap:8px;flex-wrap:wrap')}>
        <span style={css('font-size:13px;font-weight:600')}>Prüfstand</span>
        <span style={css(sub)}>Feste Aufgaben · gemessen wird am Befehl, nicht an der Meinung · der Hüter entwirft eigene Varianten</span>
        <span style={css('flex:1 1 60px')} />
        <button style={css(btn + 'border-color:var(--acc);color:var(--acc)')} disabled={arbeitet || s.laeuft} onClick={starten}>{s.laeuft ? 'läuft …' : 'Jetzt messen'}</button>
      </div>
      <div style={css(sub)}>
        {s.laeuft ? <><b>Läuft:</b> {s.schritt || 'Vorbereitung'} · Rezept <span style={css(mono)}>{s.key}</span></>
          : s.letzterLauf ? <>Letzter Lauf {wann(s.letzterLauf)}: <b>{s.gewaehlt || 'ohne Ergebnis'}</b></> : <>Noch kein Lauf. Gemessen wird mit <span style={css(mono)}>{d.ziel}</span>.</>}
        {' · '}{ruhe}
      </div>
      {!!d.kosten?.normal && <div style={css(sub)} title={herkunft(d.kosten.normal)}>
        Geschätzt für einen Lauf über alle Aufgaben: {geschaetzt(d.kosten.normal)}
      </div>}
      {(d.aufgaben || []).length > 0 && <div style={css(sub)}>
        Gemessen wird in jedem Lauf an: {(d.aufgaben || []).map((a) => a.name.split(':')[0] + ' (' + a.kurz + ')').join(', ')}. Bestanden ist nur, wer alle besteht; eine zusätzliche Aufgabe zu bestehen ist der eigentliche Fortschritt.
        {' '}Jede Stufe vertritt einen Fehler aus echter Arbeit; keine Aufgabe kommt ohne diese Herkunft auf die Leiter.
        {' '}Die oberste Sprosse ist ein Platz: sie trägt den jüngsten belegten Fall aus dem Korb – ein neuer Fall ersetzt
        sie, statt die Leiter länger zu machen. Bestehen alle Fassungen alles, entscheidet der Aufwand: Tokens, Zeit und
        die Zahl der Nachbesserungen (wer im ersten Anlauf durchkommt, ist besser).
      </div>}
      {(d.aufgaben || []).filter((a) => a.herkunft).map((a) => (
        <div key={a.id} style={css(sub + 'padding-left:8px;border-left:2px solid var(--bd)')}>
          <b>{a.name.split(':')[0]}</b>{a.klasse ? ' [' + a.klasse + ']' : ''}: {a.herkunft}
          {a.beweis === false ? <span style={css('color:var(--warn)')}> · unbewiesen (Hüllen und Lösung nicht gegengeprüft)</span> : ''}
        </div>
      ))}
      {bw.jetzt && <div style={css(sub + 'color:var(--tx)')}>
        Unter Bewährung: <span style={css(mono)}>{bw.jetzt.key}</span> Fassung {bw.jetzt.von} → {bw.jetzt.nach}
        {bw.jetzt.rolle ? ' (Rolle ' + bw.jetzt.rolle + ')' : ''} — der Prüfstand hat sie gewonnen, entschieden wird an echten Läufen. Fällt die Erfolgsquote der Rolle messbar – nach mindestens drei Versuchen und mehr, als der Zufall erklärt –, springt der Hüter von selbst zurück. Sieht es nur schlechter aus, ohne dass der Zufall ausgeschlossen ist, misst er weiter, bis zu zwölf Versuche lang
        {bw.jetzt.quoteVorher != null ? '; vorher ' + Math.round(Number(bw.jetzt.quoteVorher) * 100) + ' Prozent' : ''}.
        {(bw.wartend || []).length > 0 ? ' Dazu warten ' + (bw.wartend || []).length + ' weitere Fassungen.' : ''}
      </div>}
      {(d.front?.eintraege || []).length > 0 && <div style={css('display:flex;flex-direction:column;gap:2px')}>
        <span style={css(sub + 'color:var(--tx)')}>Archiv der Gleichstände: {d.front!.eintraege.length} Fassung(en) mit gleicher Trefferlage, aber günstiger</span>
        {d.front!.eintraege.slice(0, 4).map((e, i) => (
          <div key={i} style={css('display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:8px;align-items:baseline;font-size:11.5px;color:var(--mu)')}>
            <span style={css('white-space:nowrap;font-variant-numeric:tabular-nums')} title="Treffer zuerst, dann der Aufwand: eine Fassung ohne Rückfall in der Trefferzahl, die weniger Zeit oder Tokens braucht.">{e.masse.treffer} Aufgaben · {dauer(e.masse.dauer)}{e.masse.tokens > 0 ? ' · ' + Math.round(e.masse.tokens / 1000) + 'k Tokens' : ''}</span>
            <span style={css('min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')} title={e.name}>{e.name}</span>
            <span style={css('white-space:nowrap')}>{e.herkunft === 'hueter' ? 'Hüter' : e.herkunft === 'ablage' ? 'Ablage' : e.herkunft}</span>
          </div>
        ))}
        <span style={css(sub)}>Diese Fassungen haben nicht gewonnen, sind aber auch nicht schlechter. Der Hüter nimmt ihre geänderten Stellen als Vorlage für den nächsten Entwurf, statt wieder bei null anzufangen.</span>
      </div>}
      {s.hinweis && <div style={css(sub + 'color:var(--warn)')}>{s.hinweis}</div>}
      <label style={css('display:flex;align-items:center;gap:8px;font-size:11.5px;color:var(--mu)')}>
        <input type="checkbox" checked={s.an} onChange={(e) => schalter(e.target.checked)} style={css('width:14px;height:14px;accent-color:var(--acc)')} />
        Im Leerlauf messen. Ohne Vorhaben und ohne Chat läuft die Aufgabe dann von selbst; niemandem wird das Modell weggenommen.
      </label>

      {/* Die Verbundaufgabe: das einzige, was die Frage «wie viele Umsetzer gleichzeitig» beantworten kann. Die
          kleinen Stufen haben ein bis drei Pakete, dort gibt es nichts zu verteilen. */}
      <div style={css('display:flex;flex-direction:column;gap:6px;border-top:1px solid var(--bd);padding-top:6px')}>
        <span style={css(sub + 'color:var(--tx)')}>Verbundaufgabe: wie viele Umsetzer dürfen gleichzeitig laufen?</span>
        <span style={css(sub)}>
          Ein Vorhaben mit vier unabhängigen Paketen und einer Zusammenführung – der einzige Fall, in dem gleichzeitige
          Umsetzer überhaupt etwas bringen können. Die Aufgabe läuft nicht in jedem Messlauf; hier wird sie mit
          verschiedenen Zahlen gespielt. Je Lauf steht danach in der Messlage, wie viel Uhrzeit eine Gruppe brauchte und
          wie viel Arbeitszeit darin steckte; daraus leitet der Hüter die Zahl der gleichzeitigen Umsetzer ab.
        </span>
        <div style={css('display:flex;gap:6px;align-items:center;flex-wrap:wrap')}>
          <input value={stufen} onChange={(e) => setStufen(e.target.value)} placeholder="1, 3, 5" style={css(inp + 'flex:0 1 120px')} title="Zahlen gleichzeitiger Umsetzer, mit Komma getrennt" />
          <button style={css(btn + 'border-color:var(--acc);color:var(--acc)')} disabled={arbeitet || !!(d.verbund && d.verbund.laeuft)} onClick={verbundMessen}>
            {d.verbund && d.verbund.laeuft ? 'läuft …' : 'Verbund messen'}
          </button>
          <span style={css(sub)} title={herkunft(d.kosten?.verbund) + ' Bezogen auf die Stufen der letzten Messung; andere Zahlen im Feld ändern die Schätzung.'}>Jeder Lauf kostet ein Vielfaches einer Stufe, weil fünf Pakete durch die ganze Architektur gehen.
            {!!d.kosten?.verbund && <> Geschätzt: {geschaetzt(d.kosten.verbund)}</>}</span>
        </div>
        {d.verbund && d.verbund.laeuft && <div style={css(sub + 'color:var(--acc)')}>{d.verbund.schritt || 'Vorbereitung'}</div>}
        {d.verbund && d.verbund.zuege.length > 0 && <div style={css('display:flex;flex-direction:column;gap:2px')}>
          {[...d.verbund.zuege].sort((a, b) => a.parallel - b.parallel).map((z, i) => (
            <div key={i} style={css('display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:8px;align-items:baseline;font-size:11.5px;color:var(--mu)')}>
              <span style={css('white-space:nowrap;font-variant-numeric:tabular-nums;color:' + (z.erledigt >= 4 ? 'var(--ok)' : 'var(--err)'))}>{z.parallel}× gleichzeitig</span>
              <span style={css('white-space:nowrap;font-variant-numeric:tabular-nums')} title="Uhrzeit der Umsetzer gegen die Summe ihrer eigenen Laufzeiten: sind beide gleich, lief alles nacheinander.">
                {z.wandS} s Uhr für {z.summeS} s Arbeit · {z.erledigt} von 4 Paketen durch{z.konflikte ? ' · ' + z.konflikte + ' Konflikte' : ''}
              </span>
              <span style={css('white-space:nowrap')}>{z.ok ? 'bestanden' : 'nicht bestanden'} · {dauer(z.dauer)}</span>
            </div>
          ))}
          {d.verbund.einzeln && <div style={css(sub)}>
            Ein Agent allein auf derselben Aufgabe: {d.verbund.einzeln.ok ? 'bestanden' : 'nicht bestanden'} in {dauer(d.verbund.einzeln.dauer)}
            {d.verbund.einzeln.tokens > 0 ? ' · ' + Math.round(d.verbund.einzeln.tokens / 1000) + 'k Tokens' : ''}. Sein Lauf zählt zugleich als Messung für große Vorhaben (siehe unten).
          </div>}
        </div>}
        {d.verbund && d.verbund.hinweis && <div style={css(sub + 'color:var(--tx)')}>{d.verbund.hinweis}</div>}
      </div>

      {/* Reicht ein Agent, oder lohnt die tiefe Architektur? Der Vergleich Einzelagent gegen volles Bild, je Größe.
          Ein Turnier aller Aufbauten beantwortet keine Frage, die jemand gestellt hat, und kostet das Vierfache. */}
      <div style={css('display:flex;flex-direction:column;gap:6px;border-top:1px solid var(--bd);padding-top:6px')}>
        <span style={css(sub + 'color:var(--tx)')}>Reicht ein Agent? Einzelagent gegen tiefe Architektur</span>
        <span style={css(sub)}>
          Dieselbe Aufgabe, einmal von einem einzelnen Agenten und einmal durch genau die Rollenfolge, die für diese
          Vorhabensgröße vorgesehen ist: zwei Pakete gegen Planer und einen Umsetzer, drei gegen mehrere Umsetzer
          zugleich, fünf gegen das volle Bild mit Prüfer. Gewinnt der Einzelagent oder hält er mit, braucht es keine
          Aufteilung. Erst wenn sie messbar besser ist, lohnt der Blick, welche Stufe davon.
        </span>
        <div style={css('display:flex;gap:6px;align-items:center;flex-wrap:wrap')}>
          <button style={css(btn + 'border-color:var(--acc);color:var(--acc)')} disabled={arbeitet || !!(d.aufbau && d.aufbau.laeuft)} onClick={aufbauMessen}>
            {d.aufbau && d.aufbau.laeuft ? 'läuft …' : 'Einzelagent gegen Aufteilung messen'}
          </button>
          <span style={css(sub)} title={herkunft(d.kosten?.aufbau)}>Sechs Läufe: zwei Aufbauten auf drei Größen (2, 3 und 5 Pakete). Jeder Lauf geht durch den Prüfstand wie ein echter Lauf.
            {!!d.kosten?.aufbau && <> Geschätzt: {geschaetzt(d.kosten.aufbau)}</>}</span>
        </div>
        {d.aufbauGegner && <div style={css(sub)}>{d.aufbauGegner}</div>}
        {d.aufbauWahl && <div style={css(sub + 'color:var(--tx)')}>Es gilt: {d.aufbauWahl}.</div>}
        {d.aufbau && d.aufbau.plan && d.aufbau.plan.length > 0 && <div style={css(sub)}>
          Geplant: {d.aufbau.plan.map((x) => x.aufgabe + ' (' + x.klasse + ', ' + x.pakete + ' Pakete) gegen ' + x.stufeName).join(' · ')}.
        </div>}
        {d.aufbau && d.aufbau.laeuft && <div style={css(sub + 'color:var(--acc)')}>{d.aufbau.schritt || 'Vorbereitung'}</div>}
        {d.aufbau && d.aufbau.zuege.length > 0 && <div style={css('display:flex;flex-direction:column;gap:2px')}>
          {[...d.aufbau.zuege].map((z, i) => (
            <div key={i} style={css('display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:8px;align-items:baseline;font-size:11.5px;color:var(--mu)')}>
              <span style={css('white-space:nowrap;font-variant-numeric:tabular-nums;color:' + (z.ok ? 'var(--ok)' : 'var(--err)'))}>{AUFBAU_NAME[z.aufbau] || z.aufbau}</span>
              <span style={css('white-space:nowrap;font-variant-numeric:tabular-nums')} title="Aufgabe und Vorhabensgröße, gemessen an der Zahl der Pakete.">
                {z.aufgabe} ({z.klasse}) · {dauer(z.dauer)}{z.tokens > 0 ? ' · ' + Math.round(z.tokens / 1000) + 'k Tokens' : ''}
              </span>
              <span style={css('white-space:nowrap')}>{z.ok ? 'bestanden' : 'nicht bestanden'}</span>
            </div>
          ))}
          {d.aufbau.hinweis && <div style={css(sub + 'color:var(--tx)')}>{d.aufbau.hinweis}</div>}
        </div>}
      </div>

      <div style={css('display:flex;flex-direction:column;gap:6px;border-top:1px solid var(--bd);padding-top:6px')}>
        <span style={css(sub + 'color:var(--tx)')}>Eigene Varianten: ganze Rezeptsätze aus der Ablage</span>
        {d.varianten.length === 0 && <span style={css(sub)}>Noch keine. «Ablegen» kopiert den jetzigen Rezeptstand; geändert wird danach im Ordner unten.</span>}
        {d.varianten.map((v) => (
          <div key={v.slug} style={css('display:flex;align-items:center;gap:8px;font-size:11.5px;color:var(--mu)')}>
            <span style={css('flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')} title={v.fehler || v.beschreibung || v.slug}>{v.name}</span>
            <span style={css(sub + 'white-space:nowrap')}>{v.dateien.length} Dateien</span>
            <button style={css(btn)} onClick={() => entfernen(v.slug)}>entfernen</button>
          </div>
        ))}
        <div style={css('display:flex;gap:6px;align-items:center')}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name der neuen Variante" style={css(inp)} />
          <button style={css(btn)} disabled={arbeitet} onClick={ablegen}>Ablegen</button>
        </div>
        <span style={css(sub)}>Ort: <span style={css(mono)}>{d.ablage}</span></span>
      </div>

      {s.ergebnisse.length > 0 && <div style={css('display:flex;flex-direction:column;gap:2px')}>
        {s.ergebnisse.map((r) => (
          <div key={r.slug} style={css('display:flex;flex-direction:column;gap:1px')}>
            <div style={css('display:grid;grid-template-columns:auto minmax(0,1fr) auto auto;gap:8px;align-items:baseline;font-size:11.5px;color:var(--mu)')}>
              <span style={css('color:' + (r.ok ? 'var(--ok)' : 'var(--err)') + ';white-space:nowrap')}>{bester(r)}</span>
              <span style={css('overflow:hidden;text-overflow:ellipsis;white-space:nowrap')} title={r.beleg || r.fehler}>{r.variante}</span>
              <span style={css('white-space:nowrap;font-variant-numeric:tabular-nums')} title="Treffer: in wie vielen Durchgängen die Aufgabe bestand – daran hängt das Urteil. Punkte sind nur die Anzeige.">{(r.treffer ?? 0)} von {(r.aufgaben || []).length} Aufgaben · {r.punkte} P{r.versuche ? ' · ' + r.versuche + ' Versuche' : ''} · {dauer(r.dauer)}{(r.durchgaenge || 1) > 1 ? ' · Mittel aus ' + r.durchgaenge + ' Messungen' : ''}{r.umfang ? ' · ' + r.umfang + ' Zeilen geändert' : ''}{r.vorab ? ' · nach der leichtesten Stufe abgebrochen' : ''}</span>
              <span style={css('white-space:nowrap')}>{r.slug === 'ist' ? 'jetzt' : r.slug === 'solo' ? 'Vergleich' : r.herkunft === 'ablage' ? 'Ablage' : r.herkunft === 'rueckprobe' ? 'Rückprobe' : 'Hüter'}</span>
            </div>
            {(r.aufgaben || []).map((t) => (
              <div key={t.id} style={css('display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:8px;align-items:baseline;font-size:11px;color:var(--mu);padding-left:10px')}>
                <span style={css('color:' + (t.ok ? 'var(--ok)' : 'var(--err)') + ';white-space:nowrap')}>{(r.durchgaenge || 1) > 1 && t.treffer != null ? t.treffer + '/' + r.durchgaenge : (t.ok ? 'ok' : 'nein')}</span>
                <span style={css('overflow:hidden;text-overflow:ellipsis;white-space:nowrap')} title={t.beleg || t.fehler}>{t.name}</span>
                <span style={css('white-space:nowrap;font-variant-numeric:tabular-nums')}>{t.punkte} P · {t.versuche} Versuche · {dauer(t.dauer)}</span>
              </div>
            ))}
          </div>
        ))}
      </div>}

      {(d.entwuerfe || []).length > 0 && <div style={css('display:flex;flex-direction:column;gap:3px;border-top:1px solid var(--bd);padding-top:6px')}>
        <span style={css(sub + 'color:var(--tx)')}>Vom Hüter selbst entworfen: {d.entwuerfe!.length} Varianten</span>
        {d.entwuerfe!.slice(-4).reverse().map((e, i) => {
          const r = s.ergebnisse.find((x) => x.variante === e.name);
          return (
            <div key={i} style={css('display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:8px;align-items:baseline;font-size:11.5px;color:var(--mu)')}>
              <span style={css('white-space:nowrap;color:' + (r ? (r.ok ? 'var(--ok)' : 'var(--err)') : 'var(--mu)'))}>{r ? (r.ok ? 'bestanden' : 'gescheitert') : 'wartet'}</span>
              <span style={css('min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap')} title={e.grund}>{e.name} · {e.grund}</span>
              <span style={css('white-space:nowrap')} title={(e.stellen || []).join(' · ') || e.dateien.join(', ')}>{e.art === 'baustein' ? 'Bausteinwechsel' : e.dateien.length + ' Dateien'}</span>
            </div>
          );
        })}
        <span style={css(sub)}>Der Hüter liest die Fehlschläge unten und schlägt daraus eigene Rezeptsätze vor. Für eine gezielte Korrektur zitiert er die falsche Stelle und legt den neuen Wortlaut daneben (Bausteinwechsel); was die Werkstattprüfung nicht durchlässt, steht oben mit Grund.</span>
      </div>}

      {(d.ablehnungen || []).length > 0 && <div style={css('display:flex;flex-direction:column;gap:2px;border-top:1px solid var(--bd);padding-top:6px')}>
        <span style={css(sub + 'color:var(--tx)')}>Vom Hüter vorgeschlagen, aber vor der Messung abgelehnt:</span>
        {(d.ablehnungen || []).slice(0, 4).map((a, i) => (
          <div key={i} style={css(sub)}><span style={css(mono)}>{a.name}</span> · {a.grund}</div>
        ))}
      </div>}

      {d.belege.filter((b) => !b.ok).length > 0 && <div style={css('display:flex;flex-direction:column;gap:2px;border-top:1px solid var(--bd);padding-top:6px')}>
        <span style={css(sub + 'color:var(--tx)')}>Belegkasten: woran es zuletzt scheiterte</span>
        {d.belege.filter((b) => !b.ok).slice(0, 5).map((b, i) => (
          <div key={i} style={css(sub)}><span style={css(mono)}>{wann(b.at)}</span> · {b.variante}: {b.beleg || b.fehler || 'ohne Angabe'}</div>
        ))}
      </div>}
    </div>
  );
}
