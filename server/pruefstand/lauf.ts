// Ein Prüfstandslauf: eine Rezeptfassung spielt die feste Aufgabe im Sandkasten durch, mit denselben Rollen wie ein
// echter Lauf (Planer, Umsetzer, Prüfer) und demselben Werkzeug (agentctl). Gemessen wird nicht die Meinung des
// Prüfers, sondern ob die unveränderte Prüfdatei am Ende durchläuft; das ist der einzige Punkt, der nicht täuschen kann.
// Reine Prozess- und Dateiarbeit. Jeder Fehler endet als Ergebnis, nie als Absturz.
import fs from 'node:fs';
import path from 'node:path';
import * as ablauf from '../ablauf.ts';
import * as parallel from '../parallel.ts';
import * as aufbau from '../aufbau.ts';
import * as usage from '../usage.ts';
import * as aufgabe from './aufgabe.ts';
import * as versuchsstand from './versuchsstand.ts';
import { mitWiederholung } from '../laeufer/gates/fehlerklasse.ts';
import { punkte, zusammen, teil, type Ergebnis, type Variante } from './ergebnis.ts';
import * as umfang from './umfang.ts';
import { artVon, grundAusfuehrlich } from '../laeufer/abnahmefehler.ts';
import type { Haupt } from '../main.ts';

// Was ein Ergebnis ist und wie mehrere Messungen gemittelt werden, steht in server/pruefstand/ergebnis.ts. Hier bleibt
// der Lauf selbst: Sandkasten, Rollen, Abnahme. Die Typen werden weitergegeben, damit bestehende Aufrufer sie hier
// finden und nicht wissen müssen, in welcher Datei die Rechnung liegt.
export type { Variante, AufgabeTeil, Ergebnis } from './ergebnis.ts';
export { mittel, bestanden, keinRueckfall, zusammen } from './ergebnis.ts';

// Wie ein Lauf arbeitet. Ohne Angabe genau wie bisher: ein Paket nach dem anderen, keine Messzeile. Das ist der
// Maßstab für die Rezeptauswahl und darf sich nicht verschieben, sonst wären alte und neue Messungen nicht mehr
// vergleichbar. «gleichzeitig» lässt mehrere Umsetzer zugleich arbeiten; «messen» schreibt je Startgruppe eine Zeile
// nach data/werkstatt/parallel.jsonl – die Messung, aus der der Hüter die Zahl der gleichzeitigen Umsetzer ableitet
// (server/parallel.ts). Beides wird nur von der Verbundmessung gesetzt, nicht von der Leiter.
// «pruefer: false» lässt den inhaltlichen Prüfer je Paket aus. Das ist der Unterschied zwischen dem vollen Bild
// und der Stufe davor (server/aufbau.ts): die maschinelle Abnahme (A check) läuft in jedem Fall, denn sie ist die
// einzige Instanz, die über «erledigt» entscheidet. Weggelassen wird nur der zweite, menschlich gedachte Blick.
export type Gang = { gleichzeitig?: number; messen?: { projekt: string }; pruefer?: boolean; aufbau?: string; pakete?: number };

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

// Warum ein Paket eskaliert ist. agentctl meldet bei ESKALATION nur die Paketnamen; der Grund steht im Zustand des
// Laufs, den agentctl selbst schreibt. Ohne ihn liest der Hüter «agentctl meldet ESKALATION» und hat keinen
// Anhaltspunkt, wo er ansetzen soll – deshalb schlug er Nächte lang dieselbe Rundungsregel vor. Hier wird der
// letzte Fehler der betroffenen Pakete eingesammelt, einzeilig und kurz genug für einen Beleg.
function eskalationsGrund(h: Haupt, repo: string, pakete: string[]): string {
  try {
    const st: any = h.readJsonSafe(path.join(repo, 'plan', 'state.json')) || {};
    const alle = (st.pakete || []) as any[];
    const betroffen = alle.filter((p) => !pakete.length || pakete.includes(p.id));
    const zeilen = betroffen
      .map((p) => p?.id + ': ' + String(p?.letzter_fehler || 'ohne Grund').replace(/\s+/g, ' ').trim())
      .filter((z) => z && !/:\s*ohne Grund$/.test(z));
    return zeilen.join(' | ').slice(0, 400);
  } catch { return ''; }
}

// Ein Messlauf spielt die Aufgaben von der leichtesten zur schwersten. Fällt die leichteste, endet er vorab. Bestanden
// ist nur, wer alle besteht; die Punkte werden summiert, damit ein Vorsprung bei einer Aufgabe nicht einen Fehlschlag
// bei der anderen verdeckt. Wie viele Aufgaben eine Fassung besteht, ist der eigentliche Fortschritt auf der Leiter –
// nicht die Summe.
// «nur» beschränkt die Messung auf bestimmte Stufen. Das ist der Hebel gegen den Zufall: eine schwankende Stufe
// braucht viele Durchgänge, bis sich zwei Fassungen unterscheiden lassen – die sicheren Stufen bringen dabei nichts
// ein und kosten trotzdem je einen vollen Modellaufruf. In der Nacht vom 1. auf den 2. Dezember schwankte dieselbe
// Fassung bei «Schwer» (38 % Treffer), «Prüfer» (58 %) und «Sehr schwer» (50 %); bei drei Durchgängen je Kandidat war
// ein Unterschied damit nicht messbar. Nachgemessen wird deshalb nur noch, was strittig ist.
export async function spiele(h: Haupt, v: Variante, arbeitsordner: string, rezeptquelle: string, weiter?: () => boolean, nur?: string[], gang: Gang = {}): Promise<Ergebnis> {
  const teile: Ergebnis[] = [];
  const liste = nur && nur.length ? [...aufgabe.aufgaben(), ...aufgabe.zusatz()].filter((a) => nur.includes(a.id)) : aufgabe.aufgaben();
  for (const a of liste) {
    // Der Versuch läuft über die Wiederholung: ein Infrastrukturfehler (429, kein Modellaufruf, leere Antwort) wird
    // bis zu zweimal wiederholt, mit den Wartezeiten aus Aufgabe 1, und danach als «nicht gewertet» geführt. Er
    // erscheint dann in keiner Quote – ein Aussetzer der Leitung ist kein Urteil über das Rezept.
    const w = await mitWiederholung(
      () => spieleAufgabe(h, v, path.join(arbeitsordner, a.id), rezeptquelle, weiter, a, gang),
      (x) => x.fehlerklasse || null,
    );
    const r = { ...w.ergebnis, gewertet: w.gewertet };
    teile.push(r);
    // Wer mittendrin Platz machen muss, bricht den ganzen Lauf ab: halbe Messungen sind nicht vergleichbar.
    if (r.abgebrochen) return { ...r, aufgaben: teile.map(teil) };
    // Vorab-Abbruch: fällt schon die leichteste Stufe, wird nicht weiter gemessen. Ein Rezept, das die einfachste
    // Aufgabe nicht besteht, besteht keine höhere; die vier übrigen kosten aber je einen vollen Modellaufruf. In der
    // Nacht vom 1. auf den 2. Dezember brauchten die meisten Läufe über eine Stunde für ein Ergebnis, das nach der
    // ersten Stufe schon festlag. Der Lauf gilt dabei als fertig gemessen und nicht als abgebrochen – er zählt null
    // bestandene Aufgaben, und genau so würde ein vollständiger Lauf mit demselben Fehlschlag auch dastehen.
    if (teile.length === 1 && !r.ok && !nur?.length) return zusammen(teile, v, true);
  }
  return zusammen(teile, v, false, !!nur?.length);
}

// Der Verbrauch während eines Durchgangs, aus dem LiteLLM-Protokoll. Während der Prüfstand läuft, arbeitet niemand
// sonst (er ist Gast), deshalb gehört das Fenster zu diesem Lauf. Fehlt das Protokoll oder die Angabe am Haupt, bleibt
// der Wert 0 und das Aufwandsurteil stützt sich allein auf die Dauer.
// Das Fenster liefert zugleich die Modelle, die in diesem Versuch geantwortet haben; daraus entsteht der Modellstand
// für die Gleich-zu-gleich-Messung (Aufgabe 3, server/messung.ts).
function fenster(h: Haupt, seit: number): versuchsstand.Fenster {
  try {
    const dir = typeof (h as any).llDir === 'function' ? (h as any).llDir() : '';
    if (!dir) return versuchsstand.leeresFenster();
    return usage.sumWindow(dir, seit, Date.now());
  } catch { return versuchsstand.leeresFenster(); }
}

// Eine Aufgabe für eine Rezeptfassung im Sandkasten durchspielen.
async function spieleAufgabe(h: Haupt, v: Variante, arbeitsordner: string, rezeptquelle: string, weiter: (() => boolean) | undefined, a: aufgabe.Aufgabe, gang: Gang = {}): Promise<Ergebnis> {
  const t0 = Date.now();
  const roh: Ergebnis = { variante: a.name, slug: a.id, herkunft: v.herkunft, ok: false, punkte: 0, dauer: 0, versuche: 0, pakete: 0 };
  const ende = (x: Partial<Ergebnis>): Ergebnis => {
    const r = { ...roh, ...x }; r.dauer = Date.now() - t0; r.punkte = punkte(r.ok, r.versuche, r.dauer);
    const u = fenster(h, t0);
    r.tokens = Math.round(u.tok);
    // Modellstand und Fehlerklasse gehören zum Versuch, nicht zur Anzeige: an ihnen entscheidet sich später, ob dieser
    // Lauf überhaupt als Messwert zählt und mit welchen Läufen er verglichen werden darf.
    r.modellstand = versuchsstand.standAus(u);
    r.fehlerklasse = versuchsstand.klasse(r, u) || undefined;
    // Eine Zeile für den Aufbau (server/aufbau.ts): welcher Aufbau diese Aufgabe gespielt hat, ob sie bestand und was
    // sie gekostet hat. Hier und nicht im Messblock weiter unten, weil erst hier feststeht, ob der Lauf bestanden ist.
    // Abgebrochene Läufe zählen nicht: sie sagen nichts über den Aufbau, nur über die Zeit, die jemand hatte.
    const pk = r.pakete || Math.max(0, Math.round(Number(gang.pakete) || 0));
    if (gang.aufbau && !r.abgebrochen) {
      aufbau.messen({
        at: new Date().toISOString(), klasse: aufbau.klasseFuerPakete(pk), aufbau: gang.aufbau as any,
        pakete: pk, ok: r.ok, dauer: r.dauer, tokens: Number(r.tokens) || 0,
        umfang: Number.isFinite(Number(r.umfang)) ? Number(r.umfang) : undefined, quelle: 'pruefstand',
      });
    }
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
    // Der Ausgangsstand, gegen den am Ende die geänderten Zeilen gezählt werden (server/pruefstand/umfang.ts).
    const start = (await g(['rev-parse', 'HEAD'], repo)).out.trim();

    const A = (args: string[]) => ablauf.exec('python', [ctl, ...args], repo, 15 * 60000,
      // Die Zahl der gleichzeitigen Umsetzer ist eine Stellschraube für den Lauf, nicht für das Rezept: agentctl
      // gibt dann mehr Pakete in einem «next» frei. Kleine Aufgaben haben ohnehin nur ein bis drei Pakete, dort
      // ändert die Angabe nichts.
      gang.gleichzeitig && gang.gleichzeitig > 1 ? { GOOSE_MAX_PARALLEL: String(gang.gleichzeitig) } : {});
    // Der ganze Lauf wird zurückgegeben, nicht nur das JSON: ohne Ausgabe und Rückgabewert lässt sich nicht sagen,
    // warum eine Rolle kein Ergebnis geliefert hat, und im Beleg stünde nur «kein auswertbares Ergebnis».
    const R = async (name: string, params: Record<string, string>, min: number, vorspann?: string, teil?: string): Promise<{ json: any; res: ablauf.Res }> => {
      // «teil» gibt jedem gleichzeitig laufenden Umsetzer einen eigenen Ordner für seine vorbereitete Rezeptdatei.
      // Ohne das schrieben zwei Umsetzer dieselbe Datei, während goose sie liest.
      const ziel = teil ? path.join(outDir, teil) : outDir;
      const x = await h.lauf(name, (zug) => ablauf.runRecipe(h.GOOSE_BIN, rezepte, name, params, repo, ziel, min * 60000, new Set(), undefined,
        { vorspann, maxTurns: 20, zugang: zug }), () => {}, () => {});
      return { json: x?.json || null, res: x?.res };
    };

    // ---- Der Einzelgänger: ein Agent, ein Modell, keine Rollenteilung (server/pruefstand/solo.ts) ----
    // Er spielt dieselbe Aufgabe im selben Sandkasten, aber mit dem Profil «Standard»: ein starkes Modell plant und
    // setzt selbst um, ohne Planer, ohne Pakete, ohne Prüfer, ohne Zusammenführen. Das ist der Weg des Direktlaufs im
    // Alltag. Gemessen wird mit derselben unveränderten Prüfdatei und demselben Ausgangsstand wie bei den Fassungen.
    if (v.solo) {
      if (halt()) return platz();
      // Das Profil liegt im Rezeptsatz unter profile/. Für den Aufruf bekommt es einen eigenen Namen im Ordner
      // subrecipes, weil der Aufrufer nur dort sucht; der Text bleibt der des Profils, damit die Messung dem
      // entspricht, was die Anwendung im Direktlauf wirklich verwendet.
      const profil = path.join(rezepte, 'profile', 'standard.yaml');
      if (!fs.existsSync(profil)) return ende({ fehler: 'Im Rezeptsatz fehlt profile/standard.yaml' });
      fs.mkdirSync(path.join(rezepte, 'subrecipes'), { recursive: true });
      fs.writeFileSync(path.join(rezepte, 'subrecipes', 'solo.yaml'), fs.readFileSync(profil, 'utf8'), 'utf8');
      const task = path.join(repo, 'plan', 'lauf', 'pruefstand.md');
      const einzeln = await R('solo', { auftrag: task }, 25,
        'Der Arbeitsordner ist ein kleines Node-Projekt mit einer festen Aufgabe. Du bist allein unterwegs: es gibt '
        + 'keinen Planer, keinen Prüfer und keinen Umsetzer. Lies die Aufgabe, ändere den Code direkt im Arbeitsordner '
        + 'und prüfe ihn mit dem Befehl, der bei der Aufgabe steht. Commits übernimmt der Prüfstand.');
      roh.versuche = 1;
      if (halt()) return platz();
      if (einzeln.json?.status === 'BLOCKIERT') roh.beleg = 'Der Einzelgänger meldet blockiert: ' + String(einzeln.json.zusammenfassung || '').slice(0, 200);
      // Neue Dateien zählen nur mit, wenn git sie kennt: «git diff» sieht Unversioniertes nicht, und eine Lösung aus
      // lauter neuen Dateien stünde sonst mit null Zeilen da – als wäre sie die knappste von allen.
      await g([...KOPF, 'add', '-A'], repo);
      const geaendert = (await g([...KOPF, 'status', '--porcelain'], repo)).out.trim();
      if (!geaendert) return ende({ fehler: 'Der Einzelgänger hat nichts geändert', beleg: roh.beleg });
      const ab = await aufgabe.abnehmen(repo, (cmd, args, cwd) => ablauf.exec(cmd, args, cwd, 120000), a.id);
      const umf = await umfang.miss(repo, start, (args, cwd) => g(args, cwd));
      return ende({ ok: ab.ok, umfang: umf, beleg: ab.ok ? undefined : (ab.beleg || 'Die Abnahme schlug fehl'), fehler: ab.ok ? undefined : 'Abnahme nicht bestanden' });
    }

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

    // Was dieser Lauf an Zeit und Arbeit gekostet hat, für die Messung der Nebenläufigkeit (server/parallel.ts).
    // Ohne «messen» bleibt der Zähler stehen und es wird nichts geschrieben: die Leiterläufe sollen den Maßstab für
    // die Rezeptauswahl nicht mit Zeilen füllen, die aus einer anderen Fragestellung stammen.
    const mess = { parallel: 0, pakete: 0, wandS: 0, summeS: 0, erledigt: 0 };

    // Ein Paket von der Abnahme bis zum Zusammenführen. Was der Prüfer nicht durchgehen lässt, zählt als Fehlversuch.
    // «konflikte» zählt die Zusammenzuführungen, die am Git-Stand scheitern – in der Messung der Nebenläufigkeit ist
    // das der Preis, den gleichzeitige Umsetzer haben können, und deshalb ein eigener Wert.
    let konflikte = 0;
    const fertig = async (pk: string) => {
      let ch = await A(['check', pk]);
      if (/ERGEBNIS=FAIL/.test(ch.out)) {
        const grund = ('[' + artVon(ch.out) + '] ' + grundAusfuehrlich(ch.out)).slice(0, 400);
        await A(['fail', pk, '--grund', grund, '--art', artVon(ch.out)]);
        return (roh.beleg = grund);
      }
      if (/PRUEFER=JA/.test(ch.out) && gang.pruefer !== false) {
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
      if (mg.code !== 0) { konflikte++; return (roh.beleg = 'Merge: ' + (mg.err || mg.out).trim().split(/\r?\n/).slice(-1)[0]); }
      return undefined;
    };

    for (let schutz = 0; schutz < 24; schutz++) {
      if (halt()) return platz();
      const nx = ablauf.lastJsonLine((await A(['next'])).out); const akt = String(nx?.aktion || '');
      if (akt === 'STARTEN') {
        // Erst alle Pakete starten: das ist Buchhaltung (Arbeitsordner anlegen) und muss fertig sein, bevor ein
        // Umsetzer dort arbeitet. Danach laufen die Umsetzer – ohne Einstellung einer nach dem anderen, mit
        // «gleichzeitig» mehrere zugleich. Prüfen und Zusammenführen geschieht je Gruppe wieder nacheinander: git im
        // selben Repository verträgt keinen zweiten Schreiber, und ein Konflikt beim Zusammenführen wäre kein Messwert
        // über die Rezepte, sondern über gleichzeitige Dateizugriffe.
        const gruppe: { pk: string; worktree: string }[] = [];
        for (const pk of (nx.pakete || []) as string[]) {
          if (halt()) return platz();
          const sx = ablauf.lastJsonLine((await A(['start', pk])).out);
          if (!sx?.worktree) { roh.beleg = 'Paket ' + pk + ' liess sich nicht starten: ' + String(sx?.grund || 'unbekannt').slice(0, 200); continue; }
          roh.versuche += Math.max(1, Number(sx.versuch) || 1);
          gruppe.push({ pk, worktree: String(sx.worktree) });
        }
        const gleich = Math.max(1, Math.min(gruppe.length, Math.round(gang.gleichzeitig || 1)));
        const umsetzen = async (x: { pk: string; worktree: string }) => {
          const t1 = Date.now();
          const umLauf = await R('umsetzer', { repo, paket_id: x.pk, worktree: x.worktree }, 20,
            'Arbeite nur im genannten Arbeitsordner. Welcher Prüfbefehl zur Abnahme dieses Pakets gehört, steht in '
            + 'AUFGABE.md bei diesem Paket; nimm genau diesen und nicht die Gesamtprüfung des Vorhabens. Die '
            + 'Abnahmekriterien stehen im Plan.', 'umsetzer-' + x.pk);
          const um = umLauf.json;
          if (!um) roh.beleg = 'Der Umsetzer lieferte kein auswertbares Ergebnis (' + warumOhneJson(umLauf.res) + ')';
          if (um?.status === 'BLOCKIERT') { await A(['fail', x.pk, '--grund', 'blockiert: ' + String(um.hinweis || '').slice(0, 180)]); }
          return (Date.now() - t1) / 1000;
        };
        for (let i = 0; i < gruppe.length; i += gleich) {
          const teil = gruppe.slice(i, i + gleich);
          if (halt()) return platz();
          const tG = Date.now();
          const dauern = await Promise.all(teil.map(umsetzen));
          const erledigt: boolean[] = [];
          for (const x of teil) erledigt.push(!(await fertig(x.pk)));
          // Gesammelt wird über den ganzen Lauf, geschrieben wird eine Zeile am Ende: bei fünf Paketen und drei
          // gleichzeitigen Umsetzern gäbe es sonst zwei Gruppen (3 und 2), und aus zwei Gruppen lässt sich keine
          // Aussage über «drei gleichzeitig» ableiten. Eine Zeile je Lauf beschreibt, was dieser Lauf gekostet hat.
          mess.parallel = Math.max(mess.parallel, teil.length);
          mess.pakete += teil.length;
          mess.wandS += Math.max(1, Math.round((Date.now() - tG) / 1000));
          mess.summeS += Math.max(1, Math.round(dauern.reduce((s, d) => s + d, 0)));
          mess.erledigt += erledigt.filter(Boolean).length;
        }
        continue;
      }
      if (akt === 'WARTEN') { for (const pk of (nx.in_arbeit || []) as string[]) await fertig(pk); continue; }
      if (akt === 'FERTIG') break;
      const warum = eskalationsGrund(h, repo, (nx?.pakete || []) as string[]) || roh.beleg || '';
      return ende({ fehler: 'agentctl meldet ' + (akt || 'nichts') + (nx?.grund ? ': ' + String(nx.grund).slice(0, 160) : ''), beleg: warum });
    }

    if (halt()) return platz();
    // Eine Zeile je Lauf: wie viele Umsetzer höchstens zugleich arbeiteten, wie lange die Uhr lief, wie viel Arbeit
    // darin steckte und wie viele Pakete durchkamen. Aus diesen Zeilen liest server/parallel.ts die Empfehlung.
    if (gang.messen && mess.pakete > 0) {
      parallel.messen({
        projekt: gang.messen.projekt, parallel: Math.max(1, mess.parallel), pakete: mess.pakete,
        wandS: mess.wandS, summeS: mess.summeS, erledigt: mess.erledigt, konflikte,
      });
    }
    // Abnahme am zusammengeführten Stand, mit der unveränderten Prüfdatei.
    const st = h.readJsonSafe(path.join(repo, 'plan', 'state.json')) as any;
    const ziel = String(st?.integrations_worktree || '');
    if (!ziel || !fs.existsSync(ziel)) return ende({ fehler: 'Der zusammengeführte Stand ist nicht auffindbar', beleg: roh.beleg });
    const ab = await aufgabe.abnehmen(ziel, (cmd, args, cwd) => ablauf.exec(cmd, args, cwd, 120000), a.id);
    const umf = await umfang.miss(ziel, start, (args, cwd) => g(args, cwd));
    return ende({ ok: ab.ok, umfang: umf, beleg: ab.ok ? undefined : (ab.beleg || 'Die Abnahme schlug fehl'), fehler: ab.ok ? undefined : 'Abnahme nicht bestanden' });
  } catch (e: any) {
    return ende({ fehler: String(e?.message || e).slice(0, 300), beleg: roh.beleg });
  }
}
