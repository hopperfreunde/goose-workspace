// Der Ablauf als Code: die Schrittfolge Planer -> Umsetzer -> Prüfer -> Zusammenführen, ausgeführt vom Backend.
// Aus runner.ts ausgelagert, weil die Datei sonst die Größengrenze reißt und ein Agent sie nicht mehr ganz liest:
// hier steht nur der Ablauf selbst. Alles, was der Lauf mit dem Rest der App teilt (Zustand, Anhalten, Weiterlaufen,
// Abschluss), kommt als Umgebung herein; dadurch bleibt dieses Modul ohne eigene Zustandshaltung prüfbar.
import fs from 'node:fs';
import path from 'node:path';
import * as plan from '../plan.ts';
import * as ablauf from '../ablauf.ts';
import * as kontext from '../kontext.ts';
import * as planregeln from '../planregeln.ts';
import * as pruefung from '../pruefung.ts';
import * as leiter from '../leiter.ts';
import * as rollen from '../rollen.ts';
import * as projektstand from '../projektstand.ts';
import * as pruefbefehl from './pruefbefehl.ts';
import * as erinnern from './erinnern.ts';
import * as hueter from '../hueter.ts';
import * as parallel from '../parallel.ts';
import * as aufbau from '../aufbau.ts';
import * as ausFall from '../pruefstand/ausFall.ts';
import { verify, berichtPosten } from './pruefen.ts';
import { post, type Pruefung } from './verlauf.ts';
import { setNote, waechter, STILLE_KILL, fragenErklaeren, type RunCur, type RunState } from './zustand.ts';
import { artVon, grundVon, type Art } from './abnahmefehler.ts';
import type { Haupt } from '../main.ts';

// Was der Ablauf von aussen braucht. Die Rückrufe gehören dem Läufer; hier wird nichts doppelt gehalten.
export type Umgebung = {
  haupt: Haupt; pid: string; r: RunState; c: RunCur; p: { folder: string; name: string };
  halt: (pid: string, why: string) => void;
  pause: (c: RunCur) => void;
  resume: (c: RunCur) => void;
  finish: (pid: string, c: RunCur, pruefung: string) => void;
  aktionZeigen: (pid: string, titel: string, text: string) => void;
  ohneFragen: () => boolean; mergeErlaubt: () => boolean; mergeAus: () => string;
};

export async function drive(env: Umgebung) {
  const { haupt, pid, r, c, p } = env; if (!c || !p || c.modus !== 'ablauf' || c.driving) return;
  const ag = ablauf.agentsDir(p.folder, haupt.templatePath()); if (!ag) return env.halt(pid, 'agentctl.py nicht gefunden');
  // agentctl rechnet sein Repository aus dem eigenen Pfad. Liegt es nur in der Werkstatt, kommt es vorher ins Projekt,
  // sonst landeten state.json, Arbeitsordner und Zweige in der App statt im Projekt (Fehler vom 1.12.). Die Gegenprobe
  // steht vor dem ersten Schritt: ein Lauf, der woanders schreibt, darf gar nicht erst beginnen.
  const werkzeug = ablauf.werkzeugImProjekt(p.folder, ag);
  if (!ablauf.werkzeugPasst(p.folder, werkzeug)) return env.halt(pid, 'agentctl liegt nicht im Projektordner (' + werkzeug + '). Von dort schriebe es state.json und Arbeitsordner ins falsche Repository; der Lauf wird angehalten.');
  c.driving = true; env.resume(c);
  const repo = p.folder; const id = c.itemId; const outDir = path.join(repo, 'plan', 'rezepte'); const logF = path.join(repo, 'plan', 'lauf', id + '.log');
  // Eskalationsleiter (S15): welche Rollen es gibt, und genug Versuche, damit die dritte Stufe eine Chance bekommt.
  const da = leiter.vorhanden(haupt.llDir());
  try { leiter.versucheSichern(repo); } catch { /* Einstellung bleibt, wie sie ist */ }
  const log = (s: string) => { try { fs.appendFileSync(logF, '[' + new Date().toISOString() + '] ' + s + '\n', 'utf8'); } catch { /* */ } };
  // Wie viele Umsetzer gleichzeitig dürfen. Der Hüter stellt die Zahl nach Messung (server/parallel.ts); der Aufbau
  // (server/aufbau.ts) kann sie für dieses Vorhaben auf einen Umsetzer zurücknehmen. Beides ist eine Stellschraube für
  // den Lauf, nicht für das Rezept – deshalb steht sie hier und nicht im Rezept.
  let gleich = hueter.wert('umsetzer.parallel');
  const A = async (...args: string[]) => { const x = await ablauf.exec('python', [werkzeug, ...args], repo, 15 * 60000, { GOOSE_MAX_PARALLEL: String(gleich) }, c.procs); log('A ' + args.join(' ') + ' -> ' + x.code + '\n' + x.out + x.err); return x; };
  // R fuehrt ein Rezept aus. rolle und modell erlauben eine andere Stufe der Eskalationsleiter: die Rolle bestimmt
  // Abo und Zugangskette, modell den LiteLLM Alias, den das Rezept anspricht (S15).
  const R = async (name: string, params: Record<string, string>, min: number, opts?: { vorspann?: string; maxTurns?: number; rolle?: string; modell?: string }) => {
    const t0 = Date.now(); const wtp = params.worktree || repo; const x = await haupt.lauf(opts?.rolle || name, (zug) => ablauf.runRecipe(haupt.GOOSE_BIN, ag.dir, name, params, repo, outDir, min * 60000, c.procs!, waechter(pid, c, wtp, 'Nr. ' + id.slice(2) + ' · ' + name + (params.paket_id ? ' ' + params.paket_id : '')), { ...opts, zugang: zug }), (t) => post(pid, t), (e) => { (c.wer ||= []).push(e); });
    log('Rezept ' + name + ' ' + JSON.stringify(params) + ' -> ' + x.res.code + (x.res.timedOut ? ' (Zeitgrenze)' : '') + '\n' + x.res.out.slice(-4000) + x.res.err.slice(-2000));
    c.schritt = undefined; c.stille = undefined;
    if (x.res.stalled) c.stilleAbbruch = { name, paket: params.paket_id, at: Date.now() };
    if (!x.json) post(pid, `⚠ ${name} lieferte kein auswertbares Ergebnis${x.res.stalled ? ' (beendet: ' + Math.round(STILLE_KILL / 60) + ' Min ohne Aktivität, vermutlich hängender oder endlos laufender Modellaufruf)' : x.res.timedOut ? ' (Zeitgrenze erreicht)' : ''} nach ${Math.round((Date.now() - t0) / 1000)} s.`);
    return x.json;
  };
  const gone = () => r.cur !== c; // sofort angehalten
  const auftragLesen = () => { try { return fs.readFileSync(path.join(repo, 'plan', 'lauf', id + '.md'), 'utf8'); } catch { return ''; } };
  // Prüfbefehl berichtigen statt dreimal scheitern: ein Pfad im Plan ist nicht die Arbeit
  // des Pakets. Siehe pruefbefehl.ts; der Umsetzer verliert dabei keinen Versuch.
  const rette = pruefbefehl.rettung({ pid, A, post, weg: gone });
  try {
    // Schritt 1: Auftrag anlegen oder fortsetzen
    let st = haupt.readJsonSafe(path.join(repo, 'plan', 'state.json'));
    if (!st || st.auftrag !== id) {
      // Reste eines abgebrochenen Laufs wegraeumen: agentctl init scheitert, wenn sein Zweig noch existiert oder der
      // Integrationsordner liegen geblieben ist. Ohne state.json ist kein Fortschritt verzeichnet, deshalb wird der
      // alte Zweig nur zur Seite gelegt, nichts geht verloren, und der Ordner wird frei gemacht.
      const slug = haupt.slugOf(id).slice(0, 40) || 'auftrag'; const alterZweig = 'agent/' + slug;
      let hatZweig = false; try { await haupt.git(repo, ['rev-parse', '--verify', '--quiet', alterZweig], 30000); hatZweig = true; } catch { /* kein Zweig */ }
      if (hatZweig) {
        try { await haupt.raeumeArbeitsordner(repo, path.join(repo.replace(/[\\/]+$/, '') + '.wt', '_integration')); } catch { /* schon frei */ }
        const neuName = alterZweig + '-alt-' + Date.now();
        try { await haupt.git(repo, ['branch', '-m', alterZweig, neuName], 60000); post(pid, 'Alter Zweig ' + alterZweig + ' aus einem abgebrochenen Lauf zur Seite gelegt als ' + neuName + '.'); }
        catch (e: any) { return env.halt(pid, 'Alter Zweig ' + alterZweig + ' liess sich nicht zur Seite legen: ' + String(e.message).slice(0, 200)); }
      }
      const x = await A('init', '--auftrag', id); if (gone()) return;
      if (x.code !== 0) return env.halt(pid, 'agentctl init scheiterte: ' + (x.err || x.out).trim().split(/\r?\n/).slice(-2).join(' ').slice(0, 300));
      post(pid, '✓ Auftrag ' + id + ' angelegt, Zweig agent/' + id + '.');
      st = haupt.readJsonSafe(path.join(repo, 'plan', 'state.json'));
    }
    // Schritt 2: Planung, wenn noch keine Pakete da sind oder eine Revision ansteht
    const needPlan = !Array.isArray(st?.pakete) || st.pakete.length === 0;
    if (needPlan || c.revision) {
      const revRoh = c.revision || ''; c.revision = undefined;
      // Der Planer kennt nur den Auftrag, nicht den Stand des Auftrags. Ohne diesen Hinweis plant er bei einer
      // Revision schon gebaute Pakete erneut und laesst fertige Arbeit ein zweites Mal umsetzen (statt eines
      // kleinen Nachbesserungspakets kamen so P06 und P07 als Doppel von P01 und P02).
      const standHinweis = (() => {
        const alle = Array.isArray(st?.pakete) ? st.pakete : [];
        const fertig = alle.filter((x: any) => String(x.status).toUpperCase() === 'ERLEDIGT');
        if (!fertig.length) return '';
        const zeilen = fertig.map((x: any) => '- ' + x.id + ': ' + String(x.ziel || '').replace(/\s+/g, ' ').slice(0, 170));
        const offen = alle.filter((x: any) => String(x.status).toUpperCase() !== 'ERLEDIGT').map((x: any) => x.id);
        return '\n\nSTAND DES AUFTAGS (aus plan/state.json, verbindlich):\n'
          + zeilen.join('\n')
          + '\nDiese Pakete sind bereits umgesetzt und liegen im Integrationszweig. Sie duerfen NICHT erneut geplant werden, ihr Code ist vorhanden.'
          + (offen.length ? ' Noch nicht erledigt und deshalb neu zu planen: ' + offen.join(', ') + '.' : '')
          + ' Nimm in plan/entwurf.json nur die Pakete auf, die zur Behebung noetig und noch nicht erledigt sind.'
          + ' Fasse gleichartige Schritte zu einem kleinen Paket zusammen und erfinde keine Arbeit, die schon gebaut ist.';
      })();
      const rev = revRoh + standHinweis;
      post(pid, needPlan ? '… Planer zerlegt das Vorhaben in Pakete.' : '… Planer überarbeitet den Plan nach deiner Entscheidung.');
      if (needPlan) { try { fs.rmSync(path.join(repo, 'plan', 'entwurf.json'), { force: true }); } catch { /* */ } } // kein alter Entwurf aus einem früheren Auftrag
      const auftragTxt = 'Vorhaben ' + id + ', der vollständige Auftrag steht in der Datei plan/lauf/' + id + '.md. Entscheide technische Einzelheiten und kleine Widersprüche selbst im Sinne der Überschrift des Vorhabens und halte sie als Annahmen im Plan fest. Stelle nur dann Rückfragen, wenn die Antwort das für den Nutzer sichtbare Ergebnis, die Kosten oder die Sicherheit wesentlich ändert. Formuliere jede Rückfrage in einfachem Deutsch ohne Fachwissen.';
      const planOpts = { vorspann: (await kontext.fuerPlaner(repo, auftragLesen() + '\n' + rev)) + '\n\n' + planregeln.REGEL, maxTurns: 14 }; log('Kontext Planer: ' + planOpts.vorspann.length + ' Zeichen');
      let pj = await R('planer', { repo, auftrag: auftragTxt, revision_hinweis: rev }, 15, planOpts); if (gone()) return;
      const qs = (x: any) => (Array.isArray(x?.offene_fragen) ? x.offene_fragen.map((q: any) => String(q).trim()).filter((q: string) => q.includes('?')) : []);
      // Ein Planer, der ohne Pakete und ohne echte Frage endet, hat nur angekündigt statt geplant: einmal mit Nachdruck wiederholen
      if (!pj || (!(Number(pj.anzahl_pakete) > 0) && !qs(pj).length)) {
        post(pid, '⚠ Der Planer endete ohne Plan, zweiter Versuch.');
        pj = await R('planer', { repo, auftrag: auftragTxt, revision_hinweis: (rev ? rev + ' ' : '') + 'Der erste Versuch endete ohne Plan. Lies plan/lauf/' + id + '.md und den nötigen Code, schreibe plan/entwurf.json vollständig und gib erst danach das Ergebnis zurück.' }, 15, planOpts); if (gone()) return;
        if (!pj || (!(Number(pj.anzahl_pakete) > 0) && !qs(pj).length)) { erinnern.plan(repo, 'Planer lieferte zweimal keinen Plan: ' + (pj ? JSON.stringify(pj).slice(0, 200) : 'keine Antwort')); return env.halt(pid, 'Der Planer hat auch im zweiten Versuch keinen Plan geliefert'); }
      }
      const fr = qs(pj);
      if (fr.length && env.ohneFragen()) {
        // Keine Rückfragen erwünscht: der Planer bekommt seine eigenen Fragen zurück und muss sie selbst entscheiden.
        post(pid, 'ℹ Der Planer hatte ' + fr.length + (fr.length === 1 ? ' Rückfrage' : ' Rückfragen') + '. Weil ohne Rückfragen durchgelaufen wird, entscheidet er selbst.');
        const pj2 = await R('planer', { repo, auftrag: auftragTxt, revision_hinweis: (rev ? rev + ' ' : '') + 'Du hattest diese Fragen gestellt: ' + fr.map((q: any) => String(q)).join(' | ') + '. Entscheide sie selbst nach bestem Wissen, triff eine klare Annahme, schreibe die Annahme kurz in den Plan und liefere den vollständigen Plan ohne weitere Fragen.' }, 15, planOpts);
        if (gone()) return;
        if (pj2) pj = pj2;
        if (qs(pj).length) post(pid, 'ℹ Der Planer hat trotz Aufforderung weiter gefragt. Der Ablauf arbeitet mit seinen Annahmen weiter.');
      } else if (fr.length) { env.pause(c); c.wait = { kind: 'fragen', text: fr.join('\n') }; const rf = await fragenErklaeren(repo, id, fr); if (gone()) return; if (rf) { haupt.L(c.chatId).rueckfrage = rf; haupt.pushChat(c.chatId); post(pid, '❓ Der Planer hat ' + (rf.fragen.length === 1 ? 'eine Frage' : rf.fragen.length + ' Fragen') + ' an dich. Du findest sie als Karte unten, einfach anklicken.'); } else post(pid, '❓ Der Planer braucht Antworten, bevor er weiterplant:\n\n' + fr.map((q: any) => '- ' + String(q)).join('\n') + '\n\nAntworte hier im Eingabefeld.'); setNote(pid, 'Wartet auf dich: Rückfragen des Planers zu Nr. ' + id.slice(2)); return; }
      // Reine Prüfpakete entfernen, bevor agentctl importiert (Prüfung macht der Prüfer nach dem Ablauf)
      const saeubern = (f: string) => { const x = planregeln.bereinigeDatei(path.join(repo, f)); if (x.entfernt.length && !x.fehler) post(pid, 'ℹ Pakete ohne Codeänderung aus dem Plan entfernt (die Prüfung übernimmt der Prüfer): ' + x.entfernt.map((q) => q.id).join(', ') + '.'); return x.fehler; };
      let file = String(pj.datei || 'plan/entwurf.json');
      const nurPruef = saeubern(file);
      if (nurPruef) {
        post(pid, '⚠ Der Plan enthielt nur Prüfpakete, der Planer plant einmal neu.');
        pj = await R('planer', { repo, auftrag: auftragTxt, revision_hinweis: (rev ? rev + ' ' : '') + nurPruef + ' ' + planregeln.REGEL }, 15, planOpts); if (gone()) return;
        file = String(pj?.datei || file);
        if (saeubern(file)) return env.halt(pid, 'Der Planer hat auch im zweiten Versuch nur Prüfpakete geplant');
      }
      let imp = await A('import', file, ...(needPlan ? [] : ['--revision'])); if (gone()) return;
      if (imp.code !== 0) {
        post(pid, '⚠ Import scheiterte, der Planer bekommt die Fehlermeldung einmal zur Korrektur.');
        pj = await R('planer', { repo, auftrag: 'Vorhaben ' + id + ', der vollständige Auftrag steht in der Datei plan/lauf/' + id + '.md', revision_hinweis: 'Der Import scheiterte: ' + (imp.err || imp.out).trim().slice(-600) }, 15, planOpts); if (gone()) return;
        if (saeubern(String(pj?.datei || file))) return env.halt(pid, 'Der korrigierte Plan enthält nur Prüfpakete');
        imp = await A('import', String(pj?.datei || file), ...(needPlan ? [] : ['--revision'])); if (gone()) return;
        if (imp.code !== 0) return env.halt(pid, 'Der Plan ließ sich nicht importieren: ' + (imp.err || imp.out).trim().split(/\r?\n/).slice(-2).join(' ').slice(0, 300));
      }
      st = haupt.readJsonSafe(path.join(repo, 'plan', 'state.json'));
      post(pid, '✓ Plan mit ' + (st?.pakete?.length || pj?.anzahl_pakete || '?') + ' Paketen:\n' + (st?.pakete || []).map((x: any) => '- ' + x.id + ': ' + String(x.ziel || '').slice(0, 140)).join('\n'));
    }
    // Welcher Aufbau für dieses Vorhaben gilt (server/aufbau.ts). Die Größe ist die Zahl der Pakete, denn das ist die
    // einzige Zahl, die jetzt wirklich feststeht. Der Hüter darf eine Stufe für diese Größe festgestellt haben
    // («aufbau.klein», «aufbau.mittel», «aufbau.gross»): dann gilt seine Wahl und nicht die Messung – er hat sie
    // ausdrücklich gedreht und nimmt sie selbst zurück, wenn die Erfolgsquote fällt. Ohne Messung und ohne Stellung
    // bleibt es beim vollen Bild; es wird nichts stillschweigend umgestellt. Der Aufbau entscheidet zwei Dinge: ob der
    // Prüfer je Paket mitarbeitet und wie viele Umsetzer zugleich laufen dürfen.
    const paketZahl = Array.isArray(st?.pakete) ? st.pakete.length : 0;
    const klasse = aufbau.klasseFuerPakete(paketZahl);
    const fest = aufbau.ausZahl(hueter.wert('aufbau.' + klasse));
    const anw = aufbau.anweisung(klasse, gleich, undefined, fest);
    if (anw.gleichzeitig != null) gleich = anw.gleichzeitig;
    if (paketZahl > 0) {
      const wahl = aufbau.wahl(klasse, undefined, fest);
      if (anw.aufbau === 'solo') {
        // Der Einzelagent gilt für diese Größe – aber der Plan liegt schon vor, und ein Agent, der einen fertigen Plan
        // bekommt, ist kein Einzelagent. Deshalb wird hier ehrlich Planer plus ein Umsetzer daraus, ohne Prüfer je
        // Paket; der Lauf sagt das auch, damit niemand glaubt, es liefe ein Einzelagent. Beim nächsten Vorhaben dieser
        // Größe greift die Wahl vor dem Planen (server/laeufer/runner.ts) und es startet gar kein Ablauf mehr.
        post(pid, '… Ein Agent allein gilt für diese Größe (' + paketZahl + ' Pakete), doch der Plan liegt schon vor: '
          + 'es geht als Planer mit einem Umsetzer weiter, ohne Prüfer je Paket. ' + wahl.grund);
      } else if (anw.aufbau !== 'geprueft' || fest) {
        post(pid, (fest ? '⊳ Aufbau nach Entscheidung des Hüters: ' : '… Aufbau nach Messung: ')
          + aufbau.aufbau(anw.aufbau).name + ' (' + paketZahl + ' Pakete). ' + wahl.grund);
      }
    }

    // Schritt 3 und 4: Schleife über A next
    // Was aus einem Paket geworden ist, für die Messung der Nebenläufigkeit: durch, gescheitert, oder am
    // Zusammenführen hängen geblieben. Letzteres ist der eigentliche Preis gleichzeitiger Arbeit und wird eigens gezählt.
    type Aus = 'ok' | 'fehler' | 'konflikt';
    const step4 = async (pk: string, um: any): Promise<Aus> => {
      if (um?.status === 'BLOCKIERT') { await A('fail', pk, '--grund', 'blockiert: ' + String(um.hinweis || '').slice(0, 200)); post(pid, '✕ ' + pk + ' blockiert: ' + String(um.hinweis || '').slice(0, 200)); return 'fehler'; }
      { const wtp = repo.replace(/[\\/]+$/, '') + '.wt' + path.sep + pk; if (fs.existsSync(wtp)) { try { const eol = await pruefung.zeilenenden(wtp, 'HEAD'); if (eol.length) { log('Zeilenenden angeglichen: ' + eol.join(', ')); post(pid, 'ℹ Zeilenenden angeglichen in: ' + eol.join(', ')); } } catch { /* nur Komfort */ } } }
      let ch = await A('check', pk); if (gone()) return 'fehler';
      if (/ERGEBNIS=FAIL/.test(ch.out)) {
        const art = artVon(ch.out); const grund = grundVon(ch.out);
        if (art !== 'code') {
          // Fehlendes Werkzeug oder falscher Ordner: die Arbeit des Pakets ist daran nicht schuld.
          const rr = await rette.check(pk, art as Art, grund); if (gone()) return 'fehler';
          if (!rr.ok) { erinnern.umgebung(repo, pk, grund); await A('fail', pk, '--grund', ('[' + art + '] ' + grund).slice(0, 200), '--art', art); post(pid, '✕ ' + pk + ' Abnahme nicht möglich: ' + grund.slice(0, 200)); return 'fehler'; }
          ch = { ...ch, out: rr.out };
        } else {
          erinnern.abnahme(repo, pk, grund);
          await A('fail', pk, '--grund', grund.slice(0, 200), '--art', 'code');
          post(pid, '✕ ' + pk + ' Abnahmekommandos fehlgeschlagen: ' + grund.slice(0, 200)); return 'fehler';
        }
      }
      if (/PRUEFER=JA/.test(ch.out) && anw.pruefer) {
        const pr = await R('pruefer', { repo, paket_id: pk }, 10); if (gone()) return 'fehler';
        if (pr?.urteil === 'FAIL') { const g = (pr.gruende || []).join('; ').slice(0, 300); await A('fail', pk, '--grund', 'Pruefer: ' + g, '--art', 'code'); post(pid, '✕ ' + pk + ' Prüfer: ' + g); return 'fehler'; }
      }
      const mg = await A('merge', pk); if (gone()) return 'fehler';
      post(pid, mg.code === 0 ? '✓ ' + pk + ' erledigt und in den Integrationszweig übernommen.' : '⚠ ' + pk + ' Merge: ' + (mg.err || mg.out).trim().split(/\r?\n/).slice(-1)[0]);
      return mg.code === 0 ? 'ok' : 'konflikt';
    };
    for (let guard = 0; guard < 60; guard++) {
      const nx = ablauf.lastJsonLine((await A('next')).out); if (gone()) return;
      const akt = String(nx?.aktion || '');
      if (akt === 'STARTEN') {
        const ids: string[] = nx.pakete || []; const runs: Promise<void>[] = [];
        // Messung der Nebenläufigkeit (server/parallel.ts): die Gruppe wird an der Uhr gemessen, die Pakete einzeln.
        // Nur so lässt sich später sagen, ob fünf gleichzeitige Umsetzer wirklich Zeit sparen oder nur teurer aussehen.
        const gruppeStart = Date.now(); const dauern: number[] = [];
        let gestartet = 0; let erledigt = 0; let konflikte = 0;
        for (const pk of ids) {
          let sx = ablauf.lastJsonLine((await A('start', pk)).out); if (gone()) return;
          if (!sx?.worktree && sx?.nicht_gestartet) {
            // Der Plan nennt einen Pfad, den es im Arbeitsordner nicht gibt, oder ein fehlendes Werkzeug.
            sx = await rette.start(pk, String(sx.art || 'abnahme') as Art, String(sx.grund || '')); if (gone()) return;
          }
          if (!sx?.worktree) { post(pid, '⚠ ' + pk + ' ließ sich nicht starten' + (sx?.grund ? ': ' + String(sx.grund).slice(0, 200) : '') + '.'); continue; }
          gestartet += 1;
          post(pid, '… ' + pk + ' wird umgesetzt' + (sx.versuch > 1 ? ' (Versuch ' + sx.versuch + ')' : '') + '.');
          const paketX = (haupt.readJsonSafe(path.join(repo, 'plan', 'state.json'))?.pakete || []).find((x: any) => x.id === pk);
          const uOpts = { vorspann: await kontext.fuerUmsetzer(String(sx.worktree), paketX, auftragLesen()), maxTurns: hueter.wert('umsetzer.maxTurns') || 20 }; log('Kontext Umsetzer ' + pk + ': ' + uOpts.vorspann.length + ' Zeichen');
          // Eskalationsleiter (S15): Der wievielte Versuch entscheidet die Stufe. Fehlt die Rolle einer Stufe, bleibt es
          // bei der vorigen, damit ein Projekt ohne Zusatzrollen sich verhaelt wie bisher.
          const stufe = leiter.stufeFuer(Number(sx.versuch) || 1, (r) => da.has(r));
          if (stufe.nr > 1) post(pid, '🔺 ' + pk + ': Der vorige Versuch ist gescheitert, jetzt arbeitet Stufe ' + stufe.nr + ' (' + stufe.name + ', ' + rollen.anzeigeName(leiter.alias(stufe.rolle)) + ').');
          const tU = Date.now();
          runs.push(R('umsetzer', { repo, paket_id: pk, worktree: String(sx.worktree) }, 20, { ...uOpts, rolle: stufe.rolle, modell: leiter.alias(stufe.rolle) }).then(async (um) => {
            // Messung je Stufe: Tokens aus dem LiteLLM Protokoll im Zeitfenster dieses Versuchs, Dauer von der Uhr.
            leiter.messe(repo, haupt.llDir(), { paket: pk, versuch: Number(sx.versuch) || 1, stufe, seit: tU, erfolg: ['ERFOLG', 'ERLEDIGT'].includes(String(um?.status || '').toUpperCase()) });
            if (gone()) return;
            const aus = await step4(pk, um);
            dauern.push((Date.now() - tU) / 1000);
            if (aus === 'ok') erledigt += 1;
            if (aus === 'konflikt') konflikte += 1;
          }));
        }
        await Promise.all(runs); if (gone()) return;
        // Eine Gruppe von einem Paket ist der Vergleichsmaßstab (was ein Paket allein kostet), ab zwei Paketen
        // zeigt sich, ob die Gleichzeitigkeit Zeit spart. Beides wird notiert, damit der Vergleich Daten hat.
        if (gestartet) {
          const wandS = Math.round((Date.now() - gruppeStart) / 1000);
          const summeS = Math.round(dauern.reduce((a, b) => a + b, 0));
          parallel.messen({ projekt: p.name, parallel: gestartet, pakete: gestartet, wandS, summeS, erledigt, konflikte });
          log('Nebenläufigkeit ' + gestartet + ' Pakete: ' + wandS + ' s an der Uhr, einzeln zusammen ' + summeS + ' s, ' + erledigt + ' erledigt, ' + konflikte + ' am Zusammenführen gescheitert');
        }
        continue;
      }
      if (akt === 'WARTEN') { for (const pk of nx.in_arbeit || []) { await step4(pk, null); if (gone()) return; } continue; }
      if (akt === 'ESKALATION') {
        const parts: string[] = [];
        for (const pk of nx.pakete || []) {
          const e = await R('eskalation', { repo, paket_id: pk }, 10); if (gone()) return;
          parts.push(`**${pk}** (${e?.kategorie || '?'}): ${e?.begruendung || ''}\nVorschlag: ${e?.vorschlag || ''}\nFrage: ${e?.frage_an_nutzer || ''}`);
          // Die Eskalation ist ein echter Fall: was messbar ist, kommt in den Aufgabenkorb des Prüfstands.
          ausFall.ausEskalation({ projekt: p.name, paket: pk, kategorie: e?.kategorie, begruendung: e?.begruendung, vorschlagstext: e?.vorschlag });
        }
        if (env.ohneFragen()) {
          // Ohne Rückfragen entscheidet der Planer die Eskalation selbst; höchstens zweimal, danach wird angehalten.
          (c as any).selbstEskalation = Number((c as any).selbstEskalation || 0) + 1;
          if ((c as any).selbstEskalation <= 2) {
            post(pid, '↻ Eskalation, ein Paket ist zweimal gescheitert:\n\n' + parts.join('\n\n') + '\n\nWeil ohne Rückfragen durchgelaufen wird, entscheidet der Planer das selbst und plant die Nachbesserung (Runde ' + (c as any).selbstEskalation + ' von 2).');
            c.revision = 'Die Umsetzung ist zweimal gescheitert. ' + parts.map((x) => x.replace(/\n/g, ' ')).join(' | ') + ' Entscheide das selbst, ohne Rückfrage: ändere den Plan so, dass der nächste Versuch gelingt, und schreibe die Annahme kurz in den Plan.';
            (c as any).nachbessern = true;
            return;
          }
          return env.halt(pid, 'Auch nach zwei selbst entschiedenen Eskalationen kommt Nr. ' + id.slice(2) + ' nicht durch: ' + parts.join(' ').slice(0, 300));
        }
        env.pause(c); c.wait = { kind: 'eskalation', text: parts.join('\n\n') };
        post(pid, '⚠ Eskalation, ein Paket ist zweimal gescheitert:\n\n' + parts.join('\n\n') + '\n\nSchreib hier deine Entscheidung. Der Planer überarbeitet den Plan danach.');
        setNote(pid, 'Wartet auf dich: Eskalation in Nr. ' + id.slice(2)); env.aktionZeigen(pid, 'Eskalation: ein Paket ist zweimal gescheitert', parts.join('\n\n')); return;
      }
      if (akt === 'FERTIG') break;
      return env.halt(pid, 'agentctl meldet ' + (akt || 'nichts') + (nx?.grund ? ': ' + nx.grund : ''));
    }
    // Schritt 6: Abschluss ohne Push, dann Abnahmekriterien prüfen und zusammenführen
    const ab = await A('abschluss'); if (gone()) return;
    post(pid, '✓ Alle Pakete erledigt. ' + ab.out.trim().split(/\r?\n/).slice(-3).join(' ').slice(0, 300));
    st = haupt.readJsonSafe(path.join(repo, 'plan', 'state.json'));
    post(pid, '… Maschinelle Prüfung (Typprüfung und Build).'); setNote(pid, 'Maschinelle Prüfung von Nr. ' + id.slice(2));
    let v: Pruefung;
    // Hat der Überwacher den Prüfer für dieses Vorhaben abgeschaltet, wird sein Urteil nicht noch einmal eingeholt:
    // die Arbeit ist übernommen, das Vorhaben gilt als ungeprüft. Sonst bliebe der Lauf in derselben Beanstandung hängen.
    const aus = (c as any).prueferAus as { grund?: string } | undefined;
    if (aus) {
      post(pid, '◻ Prüfer für Nr. ' + id.slice(2) + ' abgeschaltet (Überwacher), die Abnahme wird nicht noch einmal verlangt.');
      v = { urteil: 'UNGEPRUEFT', text: 'Überwacher: Prüfer für dieses Vorhaben abgeschaltet. ' + String(aus.grund || '') };
    } else {
      try { v = await verify(p, c, st, undefined, false, () => { post(pid, '… Prüfer kontrolliert die Abnahmekriterien des Vorhabens.'); setNote(pid, 'Prüfer kontrolliert die Abnahmekriterien von Nr. ' + id.slice(2)); }); } catch (e: any) { return env.halt(pid, 'Prüfung der Abnahmekriterien fehlgeschlagen: ' + String(e?.message || e).slice(0, 200)); }
    }
    if (gone()) return;
    if (v.urteil === 'FAIL') {
      const pl0 = plan.loadPlan(repo); const it0 = pl0.items.find((x) => x.id === id);
      if (it0) { plan.addTalk(it0, 'planer', 'Prüfer: Abnahmekriterien nicht erfüllt. ' + v.text); plan.savePlan(repo, pl0); }
      erinnern.widerlegt(repo, id, v);
      const gross = /Zeilen, erlaubt/.test(v.text);
      if (gross) erinnern.groesse(repo, v.text);
      if (gross) {
        (c as any).groesseRunden = Number((c as any).groesseRunden || 0) + 1;
        if ((c as any).groesseRunden <= 2) {
          post(pid, '⚠ Der Größenhelfer greift: ' + v.text.slice(0, 400) + '\n\nDer Planer bessert von selbst nach, ohne Rückfrage (Runde ' + (c as any).groesseRunden + ' von 2).');
          c.revision = 'Der Größenwächter meldet zu große Dateien: ' + v.text + ' Teile die betroffenen Dateien in kleinere Dateien nach Themen auf, nur verschieben, keine neuen Funktionen und keine Umbenennungen von außen genutzter Namen. Danach liegt jede Datei unter der erlaubten Zeilenzahl, Typprüfung und Build laufen.';
          (c as any).nachbessern = true;
          return;
        }
        return env.halt(pid, 'Der Größenhelfer kommt auch nach zwei Nachbesserungen nicht durch: ' + v.text.slice(0, 300));
      }
      c.revision = 'Der Prüfer sieht Abnahmekriterien nicht erfüllt: ' + v.text;
      return env.halt(pid, 'Der Prüfer sieht Abnahmekriterien nicht erfüllt: ' + v.text.slice(0, 300) + '. Antworte mit «weiter», dann plant der Planer die Nachbesserung.');
    }
    // Ungeprüft heißt: durchlassen, aber deutlich sagen. Kein Grund zum Anhalten, aber niemand darf es für geprüft halten.
    if (v.urteil === 'UNGEPRUEFT') {
      erinnern.unbewiesen(repo, id, v);
      post(pid, '◻ Nr. ' + id.slice(2) + ' ist ungeprüft: ' + String(v.text || '').slice(0, 200) + '\n' + (v.einwand ? 'Wegen eines Einwands wird nicht zusammengeführt. ' : 'Die Arbeit ist übernommen. ') + 'Aber niemand hat bisher nachgewiesen, dass die Abnahmekriterien wirklich funktionieren. Zum Nachprüfen steht die Prüfkarte am Vorhaben.');
    }
    let merged = '';
    const br = String(st?.integrations_branch || 'agent/' + id); const base = String(st?.basis_branch || 'master');
    const ident = ['-c', 'user.name=Goose WebUI', '-c', 'user.email=goose-webui@localhost'];
    try {
      const head = (await haupt.git(repo, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim(); const dirty = (await haupt.git(repo, ['status', '--porcelain', '--untracked-files=no', '--', '.', ':(exclude)plan'])).trim();
      if (head === base && !dirty && env.mergeErlaubt() && !v.einwand) { await haupt.git(repo, [...ident, 'merge', '--no-ff', '-m', 'Merge ' + br + ' (Goose Weboberfläche)', br], 120000); const sn = await projektstand.setzen(haupt.git, repo, [id], 'Deep Architecture'); merged = ' In ' + base + ' zusammengeführt' + (sn ? ', Projekt Stand ' + sn : '') + '.'; }
      else merged = ' Zweig ' + br + ' wartet auf Übernahme (' + (v.einwand ? 'Einwand des Prüfers, du entscheidest' : head !== base ? 'anderer Zweig ausgecheckt' : dirty ? 'ungesicherte Änderungen' : env.mergeAus()) + ').';
    } catch (e: any) { try { await haupt.git(repo, ['merge', '--abort']); } catch { /* */ } merged = ' Merge fehlgeschlagen: ' + String(e.message).slice(0, 120); }
    env.pause(c);
    await berichtPosten(pid, repo, id, v, String(st?.basis_commit || ''), br, 'Nr. ' + id.slice(2) + ' umgesetzt.' + merged);
    (c as any).urteil = v.urteil; (c as any).einwand = !!v.einwand;
    if (v.einwand) r.active = false;
    env.finish(pid, c, v.text + '.' + merged);
  } finally { c.driving = false; if (r.cur === c && !c.wait) { /* läuft weiter oder wurde beendet */ } if (r.cur !== c) env.pause(c); if ((c as any).nachbessern && r.cur === c) { (c as any).nachbessern = false; setTimeout(() => drive(env).catch((e) => env.halt(pid, String(e?.message || e))), 50); } }
}
