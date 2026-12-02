// Ein Prüfstandslauf: eine Rezeptfassung spielt die feste Aufgabe im Sandkasten durch, mit denselben Rollen wie ein
// echter Lauf (Planer, Umsetzer, Prüfer) und demselben Werkzeug (agentctl). Gemessen wird nicht die Meinung des
// Prüfers, sondern ob die unveränderte Prüfdatei am Ende durchläuft; das ist der einzige Punkt, der nicht täuschen kann.
// Reine Prozess- und Dateiarbeit. Jeder Fehler endet als Ergebnis, nie als Absturz.
import fs from 'node:fs';
import path from 'node:path';
import * as ablauf from '../ablauf.ts';
import * as usage from '../usage.ts';
import * as aufgabe from './aufgabe.ts';
import { artVon, grundVon } from '../laeufer/abnahmefehler.ts';
import type { Haupt } from '../main.ts';

export type Variante = { slug: string; name: string; herkunft: 'jetzt' | 'hueter' | 'ablage' | 'rueckprobe'; key?: string; dateien: Record<string, string> };
export type AufgabeTeil = { id: string; name: string; ok: boolean; punkte: number; dauer: number; versuche: number; pakete: number; fehler?: string; beleg?: string; treffer?: number };
// «tokens» ist der Verbrauch während dieses Durchgangs, aus dem LiteLLM-Protokoll gelesen. Er entscheidet nicht über
// den Sieg – das tut die Trefferquote –, sondern hat ein Veto: eine Fassung, die eine Aufgabe häufiger besteht, aber
// dafür ein Vielfaches kostet, ist im Alltag kein Fortschritt.
export type Ergebnis = { variante: string; slug: string; herkunft?: string; ok: boolean; punkte: number; dauer: number; versuche: number; pakete: number; fehler?: string; beleg?: string; abgebrochen?: boolean; aufgaben?: AufgabeTeil[]; durchgaenge?: number; treffer?: number; tokens?: number };

// Pfade in einer Variante sind relativ zum Rezeptsatz. Was aus dem Ordner herausführt oder kein Rezept/Werkzeug ist,
// bleibt draußen: der Sandkasten soll nur Rezepte vergleichen, nicht das Dateisystem sehen.
const sicherPfad = (rel: string) => !!rel && !rel.startsWith('/') && !rel.includes('\\') && !rel.split('/').includes('..')
  && /^[A-Za-z0-9_.\-\/]+$/.test(rel) && /\.(ya?ml|md|py|json|txt)$/i.test(rel);

const g = (args: string[], cwd: string, ms = 120000) => ablauf.exec('git', args, cwd, ms);
const KOPF = ['-c', 'user.name=Prüfstand', '-c', 'user.email=pruefstand@localhost'];

function kopiere(von: string, nach: string) {
  fs.rmSync(nach, { recursive: true, force: true });
  fs.mkdirSync(nach, { recursive: true });
  for (const e of fs.readdirSync(von, { withFileTypes: true })) {
    if (/^(node_modules|\.git|__pycache__)$/.test(e.name)) continue;
    fs.cpSync(path.join(von, e.name), path.join(nach, e.name), { recursive: true });
  }
}

// Punkte: bestanden zählt vor allem, dann wenige Versuche, dann Tempo. Die Abstände sind absichtlich klein, damit
// kein Rezept durch bloßes Schnellsein gewinnt.
// Warum eine Rolle kein auswertbares Ergebnis geliefert hat. Ohne diese Angabe steht im Beleg nur «kein
// auswertbares Ergebnis», und weder der Hüter noch ein Mensch kann daraus eine Ursache ableiten – der Hüter hat
// deshalb wiederholt vermutet, es fehle eine Anweisung zur JSON-Ausgabe, und jede neue Fassung scheiterte gleich.
export function warumOhneJson(res?: ablauf.Res): string {
  if (!res) return 'kein Lauf zustande gekommen';
  const zeilen = (res.out + '\n' + res.err).split(/\r\n|\r|\n/).filter((l) => l.trim());
  const letzte = (zeilen[zeilen.length - 1] || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  const grund = res.stalled ? 'beendet: 15 Min ohne Aktivität'
    : res.timedOut ? 'Zeitgrenze erreicht'
    : res.code !== 0 ? 'Rückgabewert ' + res.code
    : 'Antwort ohne die Pflichtfelder';
  return grund + (letzte ? ' · zuletzt: ' + letzte : '');
}

function punkte(ok: boolean, versuche: number, dauer: number) {
  return (ok ? 100 : 0) - Math.min(6, versuche) * 6 - Math.min(20, Math.round(dauer / 60000));
}

// Ein Messlauf spielt immer alle Aufgaben, von der leichtesten zur schwersten. Bestanden ist nur, wer alle besteht;
// die Punkte werden summiert, damit ein Vorsprung bei einer Aufgabe nicht einen Fehlschlag bei der anderen verdeckt.
// Wie viele Aufgaben eine Fassung besteht, ist der eigentliche Fortschritt auf der Leiter – nicht die Summe.
export async function spiele(h: Haupt, v: Variante, arbeitsordner: string, rezeptquelle: string, weiter?: () => boolean): Promise<Ergebnis> {
  const teile: Ergebnis[] = [];
  for (const a of aufgabe.aufgaben()) {
    const r = await spieleAufgabe(h, v, path.join(arbeitsordner, a.id), rezeptquelle, weiter, a);
    teile.push(r);
    // Wer mittendrin Platz machen muss, bricht den ganzen Lauf ab: halbe Messungen sind nicht vergleichbar.
    if (r.abgebrochen) return { ...r, aufgaben: teile.map(teil) };
  }
  const ok = teile.every((r) => r.ok);
  const dauer = teile.reduce((s, r) => s + r.dauer, 0);
  const versuche = teile.reduce((s, r) => s + r.versuche, 0);
  const schlecht = teile.find((r) => !r.ok);
  return {
    // Die Punkte sind die Summe der Aufgaben, nicht eine Neuberechnung über den ganzen Lauf: so bleibt sichtbar, wie
    // nah eine Fassung an der zweiten Aufgabe war, statt dass jeder Fehlschlag gleich aussieht.
    variante: v.name, slug: v.slug, herkunft: v.herkunft, ok, punkte: teile.reduce((s, r) => s + r.punkte, 0), dauer, versuche,
    pakete: teile.reduce((s, r) => s + r.pakete, 0), treffer: teile.filter((t) => t.ok).length,
    tokens: teile.reduce((s, r) => s + (r.tokens || 0), 0),
    fehler: schlecht ? '[' + schlecht.variante + '] ' + (schlecht.fehler || 'nicht bestanden') : undefined,
    beleg: schlecht?.beleg,
    aufgaben: teile.map(teil),
  };
}

// Wie viele Aufgaben eine Fassung besteht. Das ist die Größe, an der Fortschritt gemessen wird: eine Fassung, die
// eine zusätzliche Aufgabe besteht, ist besser, auch wenn sie langsamer ist.
export function bestanden(r: Ergebnis): number { return (r.aufgaben || []).filter((t) => t.ok).length; }

// Mehrere Messungen derselben Fassung zu einem Ergebnis zusammenfassen: Punkte und Zeiten als Mittel, «bestanden»
// nur, wenn jeder Durchgang bestanden wurde. Ein einzelner Glückstreffer wird damit kein Fortschritt.
export function mittel(rs: Ergebnis[]): Ergebnis {
  if (!rs.length) throw new Error('keine Messung');
  if (rs.length === 1) return rs[0];
  const n = rs.length;
  const m = (f: (r: Ergebnis) => number) => Math.round(rs.reduce((s, r) => s + f(r), 0) / n);
  const teile: AufgabeTeil[] = (rs[0].aufgaben || []).map((t, i) => {
    const je = rs.map((r) => r.aufgaben?.[i]).filter(Boolean) as AufgabeTeil[];
    const schlecht = je.find((x) => !x.ok);
    return {
      ...t,
      ok: je.length === n && je.every((x) => x.ok),
      punkte: m((r) => r.aufgaben?.[i]?.punkte || 0),
      dauer: m((r) => r.aufgaben?.[i]?.dauer || 0),
      versuche: m((r) => r.aufgaben?.[i]?.versuche || 0),
      pakete: je.length ? Math.max(...je.map((x) => x.pakete)) : t.pakete,
      treffer: je.filter((x) => x.ok).length,
      fehler: je.length === n && je.every((x) => x.ok) ? undefined : (schlecht?.fehler || 'in einem Durchgang nicht bestanden'),
      beleg: je.length === n && je.every((x) => x.ok) ? undefined : schlecht?.beleg,
    };
  });
  const schlecht = teile.find((t) => !t.ok);
  return {
    ...rs[0],
    ok: rs.every((r) => r.ok),
    punkte: m((r) => r.punkte),
    dauer: m((r) => r.dauer),
    versuche: m((r) => r.versuche),
    pakete: m((r) => r.pakete),
    tokens: m((r) => r.tokens || 0),
    fehler: schlecht ? '[' + schlecht.name + '] ' + (schlecht.fehler || 'nicht bestanden') : undefined,
    beleg: schlecht?.beleg,
    abgebrochen: undefined,
    aufgaben: teile,
    durchgaenge: n,
    // Wie viele Aufgaben im Mittel je Durchgang bestanden wurden: das Maß, an dem das Urteil hängt, damit es in der
    // Anzeige neben den Punkten steht.
    treffer: m((r) => bestanden(r)),
  };
}

const teil = (r: Ergebnis): AufgabeTeil => ({ id: r.slug, name: r.variante, ok: r.ok, punkte: r.punkte, dauer: r.dauer, versuche: r.versuche, pakete: r.pakete, fehler: r.fehler, beleg: r.beleg });

// Der Verbrauch während eines Durchgangs, aus dem LiteLLM-Protokoll. Während der Prüfstand läuft, arbeitet niemand
// sonst (er ist Gast), deshalb gehört das Fenster zu diesem Lauf. Fehlt das Protokoll oder die Angabe am Haupt, bleibt
// der Wert 0 und das Aufwandsurteil stützt sich allein auf die Dauer.
function tokensSeit(h: Haupt, seit: number): number {
  try {
    const dir = typeof (h as any).llDir === 'function' ? (h as any).llDir() : '';
    if (!dir) return 0;
    return Math.round(usage.sumWindow(dir, seit, Date.now()).tok);
  } catch { return 0; }
}

// Eine Aufgabe für eine Rezeptfassung im Sandkasten durchspielen.
async function spieleAufgabe(h: Haupt, v: Variante, arbeitsordner: string, rezeptquelle: string, weiter: (() => boolean) | undefined, a: aufgabe.Aufgabe): Promise<Ergebnis> {
  const t0 = Date.now();
  const roh: Ergebnis = { variante: a.name, slug: a.id, herkunft: v.herkunft, ok: false, punkte: 0, dauer: 0, versuche: 0, pakete: 0 };
  const ende = (x: Partial<Ergebnis>): Ergebnis => {
    const r = { ...roh, ...x }; r.dauer = Date.now() - t0; r.punkte = punkte(r.ok, r.versuche, r.dauer);
    r.tokens = tokensSeit(h, t0);
    return r;
  };
  // Der Prüfstand ist Gast: kommt wieder Arbeit, endet der Lauf beim nächsten Schritt, nicht mittendrin.
  const halt = () => !!(weiter && !weiter());
  const platz = () => ende({ abgebrochen: true, fehler: 'Abgebrochen, weil wieder Arbeit da ist', beleg: roh.beleg });
  const repo = path.join(arbeitsordner, 'repo');
  // Der Rezeptsatz liegt im Sandkasten selbst, wie in einem echten Projekt: agentctl findet sein Projekt über den
  // Ordner .goose-agents und würde sonst das Hauptprogramm für sein Repository halten, weil der Sandkasten darin liegt.
  // So bleiben Zweige und Arbeitsordner im Sandkasten, und ein Abbrechen kann das Hauptprogramm nicht anfassen.
  const rezepte = path.join(repo, '.goose-agents');
  const outDir = path.join(arbeitsordner, 'out');
  try {
    fs.rmSync(arbeitsordner, { recursive: true, force: true });
    fs.mkdirSync(repo, { recursive: true });
    aufgabe.ablage(repo, a.id);
    kopiere(rezeptquelle, rezepte);
    // Die Variante legt ihre Dateien über den Werkstattstand: ein geänderter Anweisungsblock oder ein ganzer
    // Rezeptsatz aus der Ablage. Grundlage, Werkzeug und alle übrigen Rezepte sind bei allen Varianten gleich.
    for (const [rel, text] of Object.entries(v.dateien || {})) {
      if (!sicherPfad(rel)) continue;
      const datei = path.join(rezepte, rel);
      fs.mkdirSync(path.dirname(datei), { recursive: true }); fs.writeFileSync(datei, text, 'utf8');
    }
    const ctl = path.join(rezepte, 'scripts', 'agentctl.py');
    if (!fs.existsSync(ctl)) return ende({ fehler: 'Im Rezeptsatz fehlt scripts/agentctl.py' });

    fs.mkdirSync(path.join(repo, 'plan', 'lauf'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'plan', 'lauf', 'pruefstand.md'), a.text, 'utf8');
    await g(['init', '-q'], repo);
    // Der Umsetzer committet in seinem Arbeitsordner selbst. Ohne Namen und Adresse im Repository scheitert jeder
    // solche Commit, und das Paket fällt aus einem Grund durch, der mit dem Rezept nichts zu tun hat. Die
    // Arbeitsordner des Agentensystems erben diese Einstellung, weil sie dasselbe Repository sind.
    await g(['config', 'user.name', 'Prüfstand'], repo);
    await g(['config', 'user.email', 'pruefstand@localhost'], repo);
    await g([...KOPF, 'add', '-A'], repo); await g([...KOPF, 'commit', '-q', '-m', 'Ausgangsstand'], repo);

    const A = (args: string[]) => ablauf.exec('python', [ctl, ...args], repo, 15 * 60000);
    // Der ganze Lauf wird zurückgegeben, nicht nur das JSON: ohne Ausgabe und Rückgabewert lässt sich nicht sagen,
    // warum eine Rolle kein Ergebnis geliefert hat, und im Beleg stünde nur «kein auswertbares Ergebnis».
    const R = async (name: string, params: Record<string, string>, min: number, vorspann?: string): Promise<{ json: any; res: ablauf.Res }> => {
      const x = await h.lauf(name, (zug) => ablauf.runRecipe(h.GOOSE_BIN, rezepte, name, params, repo, outDir, min * 60000, new Set(), undefined,
        { vorspann, maxTurns: 20, zugang: zug }), () => {}, () => {});
      return { json: x?.json || null, res: x?.res };
    };

    const i = await A(['init', '--auftrag', 'pruefstand']);
    if (i.code !== 0) return ende({ fehler: 'agentctl init: ' + (i.err || i.out).trim().split(/\r?\n/).slice(-1)[0] });
    // Der Prüfbefehl eines Pakets steht in AUFGABE.md bei genau diesem Paket. Wer hier «node pruefen.mjs» sagt, sagt
    // für mehrpaketige Aufgaben etwas Falsches: die Gesamtprüfung scheitert zwangsläufig an den noch leeren Hüllen der
    // anderen Pakete, das erste Paket wird eskaliert, und die Aufgabe misst nicht mehr das Umsetzen.
    const auftrag = 'Vorhaben pruefstand, der vollständige Auftrag steht in der Datei plan/lauf/pruefstand.md und die '
      + 'Paketprüfbefehle stehen in AUFGABE.md. Halte die Abnahmekriterien klein und prüfbar; jedes Paket bekommt genau '
      + 'den Prüfbefehl, der bei ihm steht. Die Gesamtprüfung node pruefen.mjs gilt für das ganze Vorhaben, nicht für ein '
      + 'einzelnes Paket.';
    const planVorspann = 'Der Arbeitsordner ist ein kleines, leeres Node-Projekt mit einer festen Aufgabe. Lies plan/lauf/pruefstand.md und die vorhandenen Dateien, plane nur so viel wie nötig, in der Regel ein bis zwei Pakete.';
    const planLauf = await R('planer', { repo, auftrag, revision_hinweis: 'keiner' }, 15, planVorspann);
    // Wie im echten Ablauf: eine Antwort ohne Plan ist kein Urteil über das Rezept, sondern ein Aussetzer. Der Ablauf
    // fragt den Planer dann ein zweites Mal; würde der Prüfstand das nicht tun, verlöre eine Fassung durch einen
    // einzigen Aussetzer, und der Hüter lernte aus Zufall statt aus einer Rezeptschwäche.
    const planNach = planLauf.json ? planLauf : await R('planer',
      { repo, auftrag, revision_hinweis: 'Der erste Versuch endete ohne Plan. Lies plan/lauf/pruefstand.md und den nötigen Code, schreibe plan/entwurf.json vollständig und gib erst danach das Ergebnis zurück.' },
      15, planVorspann);
    const pj = planNach.json;
    if (!pj) return ende({ fehler: 'Der Planer lieferte kein auswertbares Ergebnis', beleg: warumOhneJson(planNach.res) });
    const dateiPlan = String(pj.datei || 'plan/entwurf.json');
    const imp = await A(['import', dateiPlan]);
    if (imp.code !== 0) return ende({ fehler: 'Plan nicht importierbar: ' + (imp.err || imp.out).trim().split(/\r?\n/).slice(-1)[0] });
    const st0 = h.readJsonSafe(path.join(repo, 'plan', 'state.json')) as any;
    const pakete = Array.isArray(st0?.pakete) ? st0.pakete.length : 0;
    roh.pakete = pakete;

    // Ein Paket von der Abnahme bis zum Zusammenführen. Was der Prüfer nicht durchgehen lässt, zählt als Fehlversuch.
    const fertig = async (pk: string) => {
      let ch = await A(['check', pk]);
      if (/ERGEBNIS=FAIL/.test(ch.out)) {
        const grund = ('[' + artVon(ch.out) + '] ' + grundVon(ch.out)).slice(0, 200);
        await A(['fail', pk, '--grund', grund, '--art', artVon(ch.out)]);
        return (roh.beleg = grund);
      }
      if (/PRUEFER=JA/.test(ch.out)) {
        const prLauf = await R('pruefer', { repo, paket_id: pk }, 10);
        const pr = prLauf.json;
        // Ohne Urteil ist das Paket nicht geprüft: das wird vermerkt, damit ein späterer Blick sieht, wo die
        // Entscheidung fehlte, statt dass die Lücke wie ein bestandener Prüfer aussieht.
        if (!pr) roh.beleg = 'Der Prüfer lieferte kein Urteil (' + warumOhneJson(prLauf.res) + ')';
        if (pr?.urteil === 'FAIL') {
          const grund = 'Pruefer: ' + (Array.isArray(pr.gruende) ? pr.gruende.join('; ') : '').slice(0, 200);
          await A(['fail', pk, '--grund', grund, '--art', 'code']);
          return (roh.beleg = grund);
        }
      }
      const mg = await A(['merge', pk]);
      if (mg.code !== 0) roh.beleg = 'Merge: ' + (mg.err || mg.out).trim().split(/\r?\n/).slice(-1)[0];
      return undefined;
    };

    for (let schutz = 0; schutz < 24; schutz++) {
      if (halt()) return platz();
      const nx = ablauf.lastJsonLine((await A(['next'])).out); const akt = String(nx?.aktion || '');
      if (akt === 'STARTEN') {
        for (const pk of (nx.pakete || []) as string[]) {
          if (halt()) return platz();
          const sx = ablauf.lastJsonLine((await A(['start', pk])).out);
          if (!sx?.worktree) { roh.beleg = 'Paket ' + pk + ' liess sich nicht starten: ' + String(sx?.grund || 'unbekannt').slice(0, 200); continue; }
          roh.versuche += Math.max(1, Number(sx.versuch) || 1);
          const umLauf = await R('umsetzer', { repo, paket_id: pk, worktree: String(sx.worktree) }, 20,
            'Arbeite nur im genannten Arbeitsordner. Welcher Prüfbefehl zur Abnahme dieses Pakets gehört, steht in '
            + 'AUFGABE.md bei diesem Paket; nimm genau diesen und nicht die Gesamtprüfung des Vorhabens. Die '
            + 'Abnahmekriterien stehen im Plan.');
          const um = umLauf.json;
          if (!um) roh.beleg = 'Der Umsetzer lieferte kein auswertbares Ergebnis (' + warumOhneJson(umLauf.res) + ')';
          if (um?.status === 'BLOCKIERT') { await A(['fail', pk, '--grund', 'blockiert: ' + String(um.hinweis || '').slice(0, 180)]); continue; }
          await fertig(pk);
        }
        continue;
      }
      if (akt === 'WARTEN') { for (const pk of (nx.in_arbeit || []) as string[]) await fertig(pk); continue; }
      if (akt === 'FERTIG') break;
      return ende({ fehler: 'agentctl meldet ' + (akt || 'nichts') + (nx?.grund ? ': ' + String(nx.grund).slice(0, 160) : ''), beleg: roh.beleg });
    }

    if (halt()) return platz();
    // Abnahme am zusammengeführten Stand, mit der unveränderten Prüfdatei.
    const st = h.readJsonSafe(path.join(repo, 'plan', 'state.json')) as any;
    const ziel = String(st?.integrations_worktree || '');
    if (!ziel || !fs.existsSync(ziel)) return ende({ fehler: 'Der zusammengeführte Stand ist nicht auffindbar', beleg: roh.beleg });
    const ab = await aufgabe.abnehmen(ziel, (cmd, args, cwd) => ablauf.exec(cmd, args, cwd, 120000), a.id);
    return ende({ ok: ab.ok, beleg: ab.ok ? undefined : (ab.beleg || 'Die Abnahme schlug fehl'), fehler: ab.ok ? undefined : 'Abnahme nicht bestanden' });
  } catch (e: any) {
    return ende({ fehler: String(e?.message || e).slice(0, 300), beleg: roh.beleg });
  }
}
