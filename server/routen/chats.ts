// Aus server/main.ts ausgelagert (verhaltensgleich, Schritt S4). Gemeinsame Werte von main.ts kommen über haupt.
import { ablaufChats, isRunChat, zielFragen, post as verlaufPost } from '../laeufer/verlauf.ts';
import { runner } from '../laeufer/runner.ts';
import * as wiedervorholen from '../wiedervorholen.ts';
import * as nachschub from '../nachschub.ts';
import * as plan from '../plan.ts';
import path from 'node:path';
import fs from 'node:fs';
import * as vorschau from '../vorschau.ts';
import * as projektstand from '../projektstand.ts';
import type { Haupt } from '../main.ts';
import http from 'node:http';
import { WEITER } from './weiter.ts';

let haupt: Haupt;
export function init(h: Haupt) { haupt = h; }

// S9: Ein Chat kann auf einem eigenen Arbeitszweig arbeiten. Vor dem Verschieben muss klar sein, was mit
// seinen Commits geschieht; darum lesen und uebernehmen beide Wege dieselben zwei Funktionen.
type ZweigStand = { branch: string; basis: string; dir: string; ahead: number; ungesichert: number };

function zweigPfad(c: { folder: string }): string | null {
  const dir = String(c.folder || '').replace(/[\\/]+$/, '');
  return /\.wt[\\/]chat-[^\\/]+$/.test(dir) ? dir : null;
}

async function zweigStand(c: { folder: string; project_id: string | null }): Promise<ZweigStand | null> {
  const p = c.project_id ? haupt.db.project(c.project_id) : null;
  const dir = zweigPfad(c);
  if (!p || !dir || !fs.existsSync(dir)) return null;
  try {
    const branch = (await haupt.git(dir, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
    const basis = (await haupt.git(p.folder, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
    const ahead = Number((await haupt.git(p.folder, ['rev-list', '--count', basis + '..' + branch])).trim()) || 0;
    const ungesichert = (await haupt.git(dir, ['status', '--porcelain', '--untracked-files=all'])).split(/\r?\n/).filter(Boolean).length;
    return { branch, basis, dir, ahead, ungesichert };
  } catch { return null; }
}

async function zweigUebernehmen(c: { title: string; project_id: string | null }, s: ZweigStand): Promise<number> {
  const p = c.project_id ? haupt.db.project(c.project_id) : null;
  if (!p) return 0;
  const ident = ['-c', 'user.name=Goose WebUI', '-c', 'user.email=goose-webui@localhost'];
  const titel = String(c.title || s.branch).slice(0, 60);
  if (s.ungesichert) {
    await haupt.git(s.dir, ['add', '-A']);
    await haupt.git(s.dir, [...ident, 'commit', '-m', 'Aenderungen aus dem Chat "' + titel + '" (Goose Weboberflaeche)'], 60000);
  }
  const ahead = Number((await haupt.git(p.folder, ['rev-list', '--count', s.basis + '..' + s.branch])).trim()) || 0;
  if (!ahead) return 0;
  try { await haupt.git(p.folder, ['merge-tree', '--write-tree', s.basis, s.branch]); }
  catch (e: any) {
    if (!/usage|unknown option/i.test(String(e.message))) throw haupt.httpError(409, 'Konflikt beim Zusammenfuehren mit ' + s.basis + ': ' + String(e.message).split(/\r?\n/).slice(0, 3).join('; '));
  }
  try { await haupt.git(p.folder, [...ident, 'merge', '--no-ff', '-m', 'Merge ' + s.branch + ' (Goose Weboberflaeche)', s.branch], 120000); }
  catch (e: any) {
    try { await haupt.git(p.folder, ['merge', '--abort']); } catch { /* Abbruch ist nur eine Aufraeumarbeit */ }
    throw haupt.httpError(409, 'Merge fehlgeschlagen: ' + String(e.message).slice(0, 300));
  }
  await projektstand.setzen(haupt.git, p.folder, [], 'Chatzweig "' + titel + '"');
  return ahead;
}

export async function routenChats(req: http.IncomingMessage, res: http.ServerResponse, url: URL, m: string, parts: string[]) {
    if (parts[1] === 'chats' && parts[2]) {
      const c = haupt.needChat(parts[2]);
      const action = parts[3] || '';
      if (m === 'GET' && !action) {
        if (haupt.goose.status === 'ready') await haupt.ensureLoaded(c);
        return haupt.json(res, 200, { chat: haupt.chatView(haupt.db.chat(c.id)!), events: haupt.L(c.id).events, live: haupt.liveView(c.id) });
      }
      if (m === 'DELETE' && !action) {
        const b = await haupt.readBody(req);
        const p = c.project_id ? haupt.db.project(c.project_id) : null;
        if (p && haupt.db.chatsOfProject(p.id).filter((x) => !x.deleted_at && !x.archived).length <= 1) {
          await haupt.removeProject(p, !!b.deleteFolder, String(b.confirmName || ''));
        } else {
          await haupt.stopChat(c);
          haupt.db.softDeleteChat(c.id);
        }
        haupt.broadcast({ type: 'reload' });
        return haupt.json(res, 200, { ok: true });
      }
      if (m === 'POST' && action === 'move') {
        // Arbeitsverlauf und Läufe der Vorhabenliste gehören fest zu ihrem Projekt
        if (ablaufChats.has(c.id) || isRunChat(c)) throw haupt.httpError(409, 'Arbeitsverlauf und Läufe der Vorhabenliste gehören zu ihrem Projekt und lassen sich nicht verschieben');
        const b = await haupt.readBody(req);
        const to = b.projectId ? haupt.db.project(String(b.projectId)) : null;
        if (b.projectId && !to) throw haupt.httpError(404, 'Zielprojekt nicht gefunden');
        if ((c.project_id || null) === (to ? to.id : null)) throw haupt.httpError(400, 'Der Chat liegt schon dort');
        const st = haupt.statusOf(c);
        if (!c.session_id) throw haupt.httpError(409, 'Der Chat wird noch angelegt. Bitte kurz warten.');
        if (st === 'run' || st === 'approval') throw haupt.httpError(409, 'Der Chat arbeitet gerade oder wartet auf eine Freigabe. Verschieben geht erst danach.');
        const from = c.project_id ? haupt.db.project(c.project_id) : null;
        if (from && haupt.db.chatsOfProject(from.id).filter((x) => !x.deleted_at && !x.archived).length <= 1) throw haupt.httpError(409, `Das ist der letzte Chat in „${from.name}“. Ein Projekt braucht mindestens einen Chat.`);
        // S9: Ein Chat auf eigenem Zweig wird vor dem Verschieben gefragt, was mit seinen Commits geschieht.
        const zweig = await zweigStand(c);
        const wahl = String(b.zweig || '');
        if (zweig && zweig.ahead > 0 && wahl !== 'uebernehmen' && wahl !== 'liegen') {
          throw haupt.httpError(409, 'Der Chat hat ' + zweig.ahead + ' Commits auf seinem Zweig, die noch nicht im Hauptzweig sind. Bitte entscheiden: uebernehmen oder im alten Projekt liegen lassen.');
        }
        if (zweig && wahl === 'uebernehmen') await zweigUebernehmen(c, zweig);
        if (zweig && wahl === 'liegen') vorschau.stoppen(path.basename(zweig.dir));
        const folder = to ? to.folder : haupt.LOOSE_FOLDER;
        await haupt.ensureLoaded(c);
        await haupt.goose.setWorkingDir(c.session_id, folder);
        haupt.db.moveChat(c.id, to ? to.id : null, folder);
        // Vorhaben haengen am Projektordner und bleiben dort. Der Arbeitsverlauf des alten Projekts bekommt einen Vermerk.
        const altVerlauf = from ? haupt.db.getSetting('ablaufChat.' + from.id) : null;
        if (from && altVerlauf && haupt.db.chat(altVerlauf) && !haupt.db.chat(altVerlauf)!.deleted_at) {
          try { verlaufPost(from.id, 'Chat "' + String(c.title || '').slice(0, 80) + '" wurde nach "' + (to ? to.name : 'Lose Chats') + '" verschoben. Seine Vorhaben bleiben in diesem Projekt.'); }
          catch { /* Der Vermerk ist nur eine Notiz */ }
        }
        haupt.broadcast({ type: 'reload' });
        return haupt.json(res, 200, { ok: true });
      }
      if (m === 'PATCH' && !action) {
        const b = await haupt.readBody(req);
        if (typeof b.title === 'string' && b.title.trim()) { const sid = haupt.needSession(c); await haupt.goose.rename(sid, b.title.trim()); haupt.db.setTitle(c.id, b.title.trim()); }
        if (typeof b.pinned === 'boolean') haupt.db.setPinned(c.id, b.pinned);
        haupt.pushChat(c.id);
        return haupt.json(res, 200, { chat: haupt.chatView(haupt.db.chat(c.id)!) });
      }
      if (m === 'POST' && action === 'prompt') {
        const b = await haupt.readBody(req, 30_000_000);
        const extra = haupt.anhaengeZuBloecken(b.anhaenge);
        const text = String(b.text || '').trim() || (extra ? 'Siehe Anhang.' : '');
        if (!text) throw haupt.httpError(400, 'Leere Nachricht');
        if (extra && ablaufChats.has(c.id)) throw haupt.httpError(409, 'Im Arbeitsverlauf lassen sich keine Anhänge senden');
        if (ablaufChats.has(c.id)) { await haupt.ensureLoaded(c); runner.answer(ablaufChats.get(c.id)!, text); return haupt.json(res, 202, { ok: true }); }
        const sid = haupt.needSession(c);
        await haupt.ensureLoaded(c);
        const l = haupt.L(c.id);
        // Der Nutzer schreibt selbst: der Hinweis «unterbrochen» hat sich damit erledigt.
        if (l.unterbrochen) { l.unterbrochen = null; wiedervorholen.vergessen(haupt.ROOT, c.id); }
        if (l.prompting) {
          // Waehrend eines Laufs: Eingabe in den laufenden Durchgang nachschieben
          if (!l.runId) throw haupt.httpError(409, 'Der Lauf startet gerade, bitte kurz warten');
          if (extra) throw haupt.httpError(409, 'Während eines laufenden Durchgangs gehen nur Textnachrichten. Anhänge nach dem Durchgang senden.');
          const r = await haupt.goose.steer(sid, l.runId, nachschub.vorspann() + text);
          // Nachgeschobene Nachrichten meldet Goose live nicht zurueck: selbst eintragen, damit sie im Verlauf steht.
          haupt.merkeSteuerung(c, text);
          haupt.pushChat(c.id);
          return haupt.json(res, 200, { steered: true, ...r });
        }
        haupt.runPrompt(c, text, extra);
        return haupt.json(res, 202, { started: true });
      }
      // «Direkt senden»: eine Nachricht aus der Warteschlange ohne Umweg zustellen. Der Server versucht es
      // hoechstens 30 Sekunden lang und bricht dabei keinen laufenden Werkzeugaufruf ab (siehe nachschub.ts).
      if (m === 'POST' && action === 'direkt') {
        const b = await haupt.readBody(req);
        const text = String(b.text || '').trim();
        if (!text) throw haupt.httpError(400, 'Leere Nachricht');
        if (ablaufChats.has(c.id)) { await haupt.ensureLoaded(c); runner.answer(ablaufChats.get(c.id)!, text); return haupt.json(res, 200, { weg: 'eingefuegt', ms: 0, meldung: 'An den Ablauf übergeben' }); }
        if (!c.session_id) throw haupt.httpError(409, 'Der Chat wird noch angelegt. Bitte kurz warten.');
        await haupt.ensureLoaded(c);
        const ld = haupt.L(c.id);
        if (ld.unterbrochen) { ld.unterbrochen = null; wiedervorholen.vergessen(haupt.ROOT, c.id); }
        // «Jetzt unterbrechen»: den laufenden Schritt abbrechen, damit der Agent die Nachricht sofort liest.
        // In einem Lauf der Vorhabenliste waere das ein Eingriff in den Ablauf: dort wird nicht unterbrochen.
        const unterbrechen = b.unterbrechen === true;
        if (unterbrechen && isRunChat(c)) throw haupt.httpError(409, 'In einem Lauf der Vorhabenliste wird nicht unterbrochen');
        const anschluss = { L: haupt.L, goose: haupt.goose, cancel: (sid: string) => haupt.goose.cancel(sid), runPrompt: (cc: any, t: string) => haupt.runPrompt(cc, t), log: (t: string) => console.log(t) };
        const erg = unterbrechen ? await nachschub.unterbrechen(anschluss, c, text) : await nachschub.senden(anschluss, c, text);
        // «eingefuegt» heisst: die Nachricht liegt im laufenden Durchgang. Goose zeigt sie nicht von selbst an.
        // Bei «durchgang» und «unterbrochen» traegt runPrompt sie bereits selbst ein.
        if (erg.weg === 'eingefuegt') haupt.merkeSteuerung(c, text);
        haupt.pushChat(c.id);
        return haupt.json(res, 200, erg);
      }
      if (m === 'POST' && action === 'rewind') {
        // Bearbeiten und Wiederholen: Verlauf ab einer Nutzernachricht abschneiden und neu senden.
        const b = await haupt.readBody(req);
        const sid = haupt.needSession(c);
        const st = haupt.statusOf(c);
        if (haupt.L(c.id).prompting || st === 'run' || st === 'approval') throw haupt.httpError(409, 'Der Chat arbeitet gerade. Bearbeiten geht erst danach.');
        const index = Number(b.index);
        // Die Oberfläche zählt von hinten (vonHinten): ihr Verlauf ist bei 5000 Ereignissen vorne gekürzt, und zwar
        // zu einem anderen Zeitpunkt als der hier frisch geladene. Von vorne gezählt zeigt die Position dann auf
        // die falsche Nachricht, von hinten bleibt sie gleich.
        const vonHinten = b.vonHinten === undefined || b.vonHinten === null ? NaN : Number(b.vonHinten);
        const text = String(b.text ?? b.original ?? '').trim();
        if (!text) throw haupt.httpError(400, 'Leere Nachricht');
        // Neu laden, damit die Nutzernachrichten den Zeitstempel von Goose tragen (live eingefuegte haben keinen)
        haupt.L(c.id).loaded = false;
        await haupt.ensureLoaded(c);
        const users = haupt.userMessages(haupt.L(c.id).events);
        let pos = index;
        if (Number.isInteger(vonHinten) && vonHinten >= 0) pos = users.length - 1 - vonHinten;
        if (!Number.isInteger(pos) || pos < 0) throw haupt.httpError(400, 'Ungültige Position');
        let target = users[pos];
        // Zweiter Anlauf über den Text: stimmt die Position nicht, wird die Nachricht von hinten gesucht.
        const gesucht = String(b.original ?? b.text ?? '').trim();
        if (!target || target.text.trim() !== gesucht) {
          for (let i2 = users.length - 1; i2 >= 0; i2--) { if (users[i2].text.trim() === gesucht) { target = users[i2]; pos = i2; break; } }
        }
        if (!target) throw haupt.httpError(409, 'Die Nachricht wurde im Verlauf nicht gefunden. Bitte den Chat neu öffnen.');
        if (target.text.trim() !== String(b.original ?? '').trim()) throw haupt.httpError(409, 'Der Verlauf stimmt nicht mit der Anzeige überein. Bitte den Chat neu öffnen.');
        if (!target.created) throw haupt.httpError(409, 'Goose liefert für diese Nachricht keinen Zeitstempel. Kürzen ist nicht möglich.');
        await haupt.goose.truncate(sid, target.created);
        haupt.L(c.id).loaded = false;
        await haupt.ensureLoaded(c);
        haupt.broadcast({ type: 'reload-chat', chatId: c.id });
        haupt.runPrompt(c, text);
        return haupt.json(res, 202, { started: true, removedFrom: pos });
      }
      if (m === 'POST' && action === 'branch') {
        // Zweig: neuer Chat mit dem Verlauf bis vor einer Nutzernachricht (session/export, kuerzen, session/import, Spike 2).
        const b = await haupt.readBody(req);
        const sid = haupt.needSession(c);
        const st = haupt.statusOf(c);
        if (haupt.L(c.id).prompting || st === 'run' || st === 'approval') throw haupt.httpError(409, 'Der Chat arbeitet gerade. Verzweigen geht erst danach.');
        if (c.recipe) throw haupt.httpError(409, 'Rezeptchats lassen sich nicht verzweigen, weil je Projekt nur ein Auftrag läuft. Bearbeiten im selben Chat geht.');
        const index = Number(b.index);
        // Auch hier zählt die Oberfläche von hinten (vonHinten), weil ihr Verlauf vorne gekürzt ist; der Export von
        // Goose enthält dagegen alles. Von vorne gezählt träfe die Position eine ganz andere Nachricht.
        const vonHinten = b.vonHinten === undefined || b.vonHinten === null ? NaN : Number(b.vonHinten);
        if (!Number.isInteger(index) || index < 1) throw haupt.httpError(400, index === 0 ? 'Vor der ersten Nachricht gibt es keinen Verlauf zum Übernehmen. Bitte einen neuen Chat anlegen.' : 'Ungültige Position');
        const original = String(b.original ?? '').trim();
        const text = String(b.text ?? '').trim();
        const exp = await haupt.goose.exportSession(sid);
        let data: any; try { data = JSON.parse(exp.data); } catch { throw haupt.httpError(502, 'Der Export von Goose ist nicht lesbar'); }
        const conv: any[] = Array.isArray(data.conversation) ? data.conversation : [];
        const textOf = (msg: any) => (Array.isArray(msg.content) ? msg.content : []).filter((x: any) => x && x.type === 'text').map((x: any) => x.text || '').join('');
        // Echte Nutzernachrichten: Rolle user mit Text. Goose haengt nach jeder eine eigene user Nachricht mit <turn-context> an (Zeit, Umgebung), die zaehlt nicht.
        const userPos: number[] = []; conv.forEach((msg, i) => { const t = msg && msg.role === 'user' ? textOf(msg).trim() : ''; if (t && !t.startsWith('<turn-context>')) userPos.push(i); });
        const pos2 = Number.isInteger(vonHinten) && vonHinten >= 0 ? userPos.length - 1 - vonHinten : index;
        const at = userPos[pos2];
        if (at === undefined) throw haupt.httpError(409, 'Die Nachricht wurde im Verlauf nicht gefunden. Bitte den Chat neu öffnen.');
        if (original && textOf(conv[at]).trim() !== original) throw haupt.httpError(409, 'Der Verlauf stimmt nicht mit der Anzeige überein. Bitte den Chat neu öffnen.');
        data.conversation = conv.slice(0, at);
        const title = `${c.title} (Zweig)`.slice(0, 120);
        data.name = title; data.user_set_name = true;
        const imp = await haupt.goose.importSession(JSON.stringify(data));
        const nc = haupt.db.addChat(c.project_id, false, c.folder);
        haupt.bySession.set(imp.sessionId, nc.id);
        haupt.db.setSession(nc.id, imp.sessionId);
        haupt.db.setTitle(nc.id, title);
        try { await haupt.goose.rename(imp.sessionId, title); } catch { /* Titel bleibt in der App */ }
        haupt.L(nc.id).loaded = false;
        await haupt.ensureLoaded(haupt.db.chat(nc.id)!);
        haupt.pushChat(nc.id);
        haupt.broadcast({ type: 'reload' });
        if (b.run && text) haupt.runPrompt(haupt.db.chat(nc.id)!, text);
        return haupt.json(res, 201, { chat: haupt.chatView(haupt.db.chat(nc.id)!), kept: at, messageCount: imp.messageCount ?? null });
      }
      if (m === 'POST' && action === 'fortsetzen') {
        // Ein unterbrochener Chat wird auf Wunsch des Nutzers fortgesetzt: kurzer Text, dann laeuft der Agent weiter.
        const st = haupt.statusOf(c);
        if (haupt.L(c.id).prompting || st === 'run' || st === 'approval') throw haupt.httpError(409, 'Der Chat arbeitet schon.');
        if (!c.session_id) throw haupt.httpError(409, 'Der Chat hat noch keine Sitzung. Bitte kurz warten.');
        const e = wiedervorholen.hinweise(haupt.ROOT).find((x) => x.chatId === c.id)
          || { chatId: c.id, titel: c.title, art: (haupt.L(c.id).unterbrochen?.art || 'sonstiges') as 'einspielen' | 'litellm' | 'sonstiges', at: new Date().toISOString() };
        haupt.L(c.id).unterbrochen = null;
        wiedervorholen.vergessen(haupt.ROOT, c.id);
        haupt.broadcast({ type: 'reload' });
        await haupt.ensureLoaded(c);
        void haupt.runPrompt(c, wiedervorholen.fortsetzung(e));
        return haupt.json(res, 202, { started: true });
      }
      if (m === 'POST' && action === 'unterbrochen' && parts[4] === 'verwerfen') {
        // Hinweis wegklicken, ohne den Chat anzustossen: der Durchgang bleibt beendet.
        haupt.L(c.id).unterbrochen = null;
        wiedervorholen.vergessen(haupt.ROOT, c.id);
        haupt.pushChat(c.id);
        haupt.broadcast({ type: 'reload' });
        return haupt.json(res, 200, { ok: true });
      }
      if (m === 'GET' && action === 'subagents' && !parts[4]) {
        if (haupt.goose.status === 'ready') await haupt.ensureLoaded(c);
        return haupt.json(res, 200, { subagents: haupt.subList(c.id) });
      }
      if (m === 'GET' && action === 'subagents' && parts[4]) {
        const s = haupt.subs.get(parts[4]);
        if (!s || s.chatId !== c.id) throw haupt.httpError(404, 'Subagent nicht gefunden');
        // Laeuft der Subagent nicht live mit, den Verlauf aus Goose laden (eigene Sitzung, laut Spike ladbar)
        if (haupt.L(c.id).prompting && !s.loading) s.loaded = false; // laufender Auftrag: bei jeder Abfrage neu laden, Momentaufnahme
        if (!s.loaded && !s.loading && haupt.goose.status === 'ready') {
          s.loading = (async () => {
            const keep = s.events; s.events = [];
            try { await haupt.goose.loadSession(s.sid, c.folder); s.loaded = true; }
            catch (e: any) { s.events = keep; s.events.push({ sessionUpdate: '_error', text: 'Verlauf des Subagenten nicht ladbar: ' + e.message }); }
            finally { s.loading = null; }
          })();
        }
        if (s.loading) await s.loading;
        return haupt.json(res, 200, { sid: s.sid, title: s.title, events: s.events });
      }
      if (action === 'release') {
        const l = haupt.L(c.id) as any;
        const sub = parts[4] || '';
        if (m === 'GET' && !sub) return haupt.json(res, 200, { release: l.release || null });
        if (m === 'POST' && sub === 'check') {
          const r = await haupt.releaseChecks(c);
          l.release = { ...r, review: null };
          return haupt.json(res, 200, { release: l.release });
        }
        if (m === 'POST' && sub === 'review') {
          if (!l.release || !l.release.ok) throw haupt.httpError(409, 'Zuerst müssen die festen Prüfungen bestehen');
          if (haupt.L(c.id).prompting) throw haupt.httpError(409, 'Der Chat arbeitet gerade');
          const r = l.release;
          const text = 'Freigabeprüfung vor dem Merge. Prüfe inhaltlich, ob der Zweig ' + r.branch + ' bereit ist, in ' + r.base + ' gemergt zu werden. '
            + 'Die App hat bereits geprüft: alle Pakete erledigt, keine Konflikte, keine verdächtigen Dateien. Geänderte Dateien: ' + (r.files.slice(0, 40).join(', ') || 'keine') + '. '
            + 'Sieh dir den Diff an (git diff ' + r.base + '...' + r.branch + '), prüfe ob die Änderungen zum Auftrag passen, ob Testdateien oder Hilfsdateien versehentlich dabei sind und ob die Abnahmen plausibel sind. '
            + 'Ändere nichts und merge nicht selbst. Beende deine Antwort mit genau einer Zeile: FREIGABE: JA oder FREIGABE: NEIN, davor eine kurze Begründung.';
          l.release.review = { pending: true, verdict: null, text: '', at: Date.now() };
          l.releaseFrom = haupt.L(c.id).events.length;
          haupt.runPrompt(c, text);
          return haupt.json(res, 202, { release: l.release });
        }
        if (m === 'POST' && sub === 'merge') {
          const b = await haupt.readBody(req);
          const r = await haupt.releaseChecks(c);
          if (!r.ok) { l.release = { ...r, review: l.release?.review || null }; throw haupt.httpError(409, 'Die festen Prüfungen bestehen nicht mehr. Bitte erneut prüfen.'); }
          const rv = l.release?.review;
          if (!(rv && rv.verdict === 'JA') && !b.overrideReview) throw haupt.httpError(409, 'Der Orchestrator hat noch nicht freigegeben');
          const { pushed, out } = await haupt.doMerge(r, !!b.push);
          l.release = { ...r, review: rv || null, merged: { at: Date.now(), pushed, log: out.join('\n').slice(-4000) } };
          // Übernahme durch dich: alles Umgesetzte gilt jetzt als abgenommen (der automatische Merge nach einem Lauf zählt nicht)
          const pr = c.project_id ? haupt.db.project(c.project_id) : null;
          if (pr) { try { const pl = plan.loadPlan(pr.folder); if (plan.releaseAll(pl).length) { plan.savePlan(pr.folder, pl); haupt.broadcast({ type: 'plan', projectId: pr.id }); } } catch { /* Liste unlesbar, Merge ist trotzdem erfolgt */ } }
          return haupt.json(res, 200, { release: l.release });
        }
        throw haupt.httpError(404, 'Unbekannte Freigabeaktion');
      }
      if (action === 'zweig') {
        // Chat mit eigenem Arbeitszweig (Unterchat im Worktree <projekt>.wt/chat-<id>): Stand, Test im Änderungsserver, Übernehmen in den Hauptzweig
        const p = c.project_id ? haupt.db.project(c.project_id) : null;
        const dir = String(c.folder || '').replace(/[\\/]+$/, '');
        if (!p || !/\.wt[\\/]chat-[^\\/]+$/.test(dir)) { if (m === 'GET') return haupt.json(res, 200, { da: false }); throw haupt.httpError(409, 'Dieser Chat arbeitet nicht auf einem eigenen Zweig'); }
        const br = (await haupt.git(dir, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim(); const vid = path.basename(dir);
        const lines = async (cwd: string, a: string[]) => { try { return (await haupt.git(cwd, a)).split(/\r?\n/).filter(Boolean); } catch { return []; } };
        const head = (await haupt.git(p.folder, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
        const selbst = fs.existsSync(path.join(p.folder, 'server', 'vorschau.ts')) && fs.existsSync(path.join(p.folder, 'web', 'src', 'Design.tsx'));
        const ident = ['-c', 'user.name=Goose WebUI', '-c', 'user.email=goose-webui@localhost'];
        if (m === 'GET' && !parts[4]) {
          const ahead = Number((await haupt.git(p.folder, ['rev-list', '--count', head + '..' + br])).trim()) || 0;
          const roh = (await lines(dir, ['status', '--porcelain', '--untracked-files=all'])).map((x) => x.slice(3).trim());
          const dateien = [...new Set([...(await lines(p.folder, ['diff', '--name-only', head + '...' + br])), ...roh])];
          let konflikt = '';
          if (ahead && !roh.length) { try { await haupt.git(p.folder, ['merge-tree', '--write-tree', head, br]); } catch (e: any) { if (!/usage|unknown option/i.test(String(e.message))) konflikt = String(e.message).split(/\r?\n/).filter(Boolean).slice(0, 3).join('; ') || 'Konflikt'; } }
          return haupt.json(res, 200, { da: true, branch: br, basis: head, ahead, ungesichert: roh.length, offen: ahead > 0 || roh.length > 0, dateien: dateien.slice(0, 40), anzahl: dateien.length, konflikt, selbst, vorschau: selbst ? vorschau.info(vid) : null });
        }
        if (parts[4] === 'vorschau' && m === 'DELETE') { vorschau.stoppen(vid); return haupt.json(res, 200, { ok: true }); }
        if (parts[4] === 'vorschau' && m === 'POST') {
          if (!selbst) throw haupt.httpError(409, 'Testen im Änderungsserver gibt es nur beim Umbau von Goose Workspace selbst');
          try { const r = await vorschau.starten({ repo: p.folder, id: vid, branch: br, dir, snapshot: (file) => { haupt.db.db.exec("VACUUM INTO '" + file.replace(/'/g, "''") + "'"); } }); return haupt.json(res, 200, r); }
          catch (e: any) { throw haupt.httpError(409, String(e.message).slice(0, 600)); }
        }
        if (parts[4] === 'uebernehmen' && m === 'POST') {
          if (haupt.L(c.id).prompting) throw haupt.httpError(409, 'Der Chat arbeitet noch. Erst fertig werden lassen oder stoppen.');
          const dirty = (await haupt.git(p.folder, ['status', '--porcelain', '--untracked-files=no', '--', '.', ':(exclude)plan'])).trim();
          if (dirty) throw haupt.httpError(409, 'Im Projektordner gibt es ungesicherte Änderungen: ' + dirty.split(/\r?\n/).slice(0, 4).join('; '));
          // Was der Chat nicht selbst eingecheckt hat, wird als ein Commit gesichert
          if ((await lines(dir, ['status', '--porcelain', '--untracked-files=all'])).length) { await haupt.git(dir, ['add', '-A']); await haupt.git(dir, [...ident, 'commit', '-m', 'Änderungen aus dem Chat «' + String(c.title || vid).slice(0, 60) + '» (Goose Weboberfläche)'], 60000); }
          const ahead = Number((await haupt.git(p.folder, ['rev-list', '--count', head + '..' + br])).trim()) || 0;
          if (ahead) {
            try { await haupt.git(p.folder, ['merge-tree', '--write-tree', head, br]); } catch (e: any) { if (!/usage|unknown option/i.test(String(e.message))) throw haupt.httpError(409, 'Konflikt beim Zusammenführen mit ' + head + ': ' + String(e.message).split(/\r?\n/).slice(0, 3).join('; ')); }
            try { await haupt.git(p.folder, [...ident, 'merge', '--no-ff', '-m', 'Merge ' + br + ' (Goose Weboberfläche)', br], 120000); } catch (e: any) { try { await haupt.git(p.folder, ['merge', '--abort']); } catch { /* */ } throw haupt.httpError(409, 'Merge fehlgeschlagen: ' + String(e.message).slice(0, 300)); }
            await projektstand.setzen(haupt.git, p.folder, [], 'Chatzweig «' + String(c.title || vid).slice(0, 60) + '»');
          }
          vorschau.stoppen(vid);
          return haupt.json(res, 200, { ok: true, uebernommen: ahead, selbst });
        }
        throw haupt.httpError(404, 'Unbekannte Zweigaktion');
      }
      if (m === 'POST' && action === 'cancel') {
        // Stopp im Arbeitsverlauf hält den laufenden Ablauf sofort an (Kindprozesse beenden, Vorhaben wieder offen)
        if (ablaufChats.has(c.id)) { runner.stop(ablaufChats.get(c.id)!, true); return haupt.json(res, 200, { ok: true }); }
        haupt.goose.cancel(haupt.needSession(c)); return haupt.json(res, 200, { ok: true });
      }
      if (m === 'POST' && action === 'permission') {
        const b = await haupt.readBody(req);
        const l = haupt.L(c.id);
        if (!l.permission || l.permission.rid !== b.rid) throw haupt.httpError(409, 'Diese Freigabe ist nicht mehr offen');
        if (!l.permission.options.some((o: any) => o.optionId === b.optionId)) throw haupt.httpError(400, 'Unbekannte Option');
        haupt.goose.answerPermission(l.permission.rid, b.optionId);
        l.permission = null; haupt.endWait(l);
        haupt.pushChat(c.id);
        return haupt.json(res, 200, { ok: true });
      }
      if (m === 'POST' && action === 'recipe-params') {
        const b = await haupt.readBody(req);
        const l = haupt.L(c.id);
        if (!l.recipeParams || l.recipeParams.rid !== b.rid) throw haupt.httpError(409, 'Diese Anfrage ist nicht mehr offen');
        const values: Record<string, string> = {};
        if (!b.cancel) for (const p of l.recipeParams.parameters) values[p.key] = String(b.values?.[p.key] ?? '');
        haupt.goose.answerRecipeParams(l.recipeParams.rid, b.cancel ? null : values);
        (l as any).recipeValues = b.cancel ? null : values;
        l.recipeParams = null;
        haupt.pushChat(c.id);
        return haupt.json(res, 200, { ok: true });
      }
      // Entscheidung im Arbeitsverlauf: Die Karte unter dem Verlauf schickt hierher, statt dass du tippst.
      if (m === 'POST' && action === 'aktion') {
        const b = await haupt.readBody(req); const l = haupt.L(c.id); const pid = ablaufChats.get(c.id);
        const ak = l.aktion || null;
        if (!pid || !ak || ak.id !== b.id) throw haupt.httpError(409, 'Diese Aktion ist nicht mehr offen');
        l.aktion = null; haupt.pushChat(c.id);
        const opt = String(b.option || '');
        const frei = b.text ? String(b.text).trim().slice(0, 2000) : '';
        if (opt === 'anhalten') { runner.stop(pid, true); return haupt.json(res, 202, { ok: true }); }
        if (opt === 'neu') { runner.recheck(pid); return haupt.json(res, 202, { ok: true }); }
        runner.answer(pid, frei || 'weiter');
        return haupt.json(res, 202, { ok: true });
      }
      if (m === 'POST' && action === 'rueckfrage') {
        const b = await haupt.readBody(req); const l = haupt.L(c.id); const pid = ablaufChats.get(c.id);
        if (!pid || !l.rueckfrage || l.rueckfrage.id !== b.id) throw haupt.httpError(409, 'Diese Rückfrage ist nicht mehr offen');
        const lines: string[] = [];
        for (const f of l.rueckfrage.fragen) {
          const a = (Array.isArray(b.antworten) ? b.antworten : []).find((x: any) => x?.id === f.id);
          const txt = a?.text ? String(a.text).trim().slice(0, 1000) : f.optionen.find((o) => o.id === a?.optionId)?.text;
          if (!txt) throw haupt.httpError(400, 'Bitte beantworte jede Frage');
          lines.push('Frage: ' + f.frage + '\nAntwort: ' + txt);
        }
        l.rueckfrage = null; haupt.pushChat(c.id);
        const antwort = lines.join('\n\n');
        // Die Frage «in welches Projekt gehört dieses Vorhaben?» beantwortet der Ablauf selbst, alles andere geht an den Lauf.
        if (zielFragen.has(c.id)) runner.zielAntwort(c.id, antwort); else runner.answer(pid, antwort);
        return haupt.json(res, 202, { ok: true });
      }
      if (m === 'POST' && action === 'config') {
        const b = await haupt.readBody(req);
        const sid = haupt.needSession(c);
        const r = await haupt.goose.setConfigOption(sid, String(b.configId), String(b.value));
        haupt.L(c.id).configOptions = r?.configOptions || haupt.L(c.id).configOptions;
        if (b.configId === 'model' && !c.recipe && !ablaufChats.has(c.id) && !isRunChat(c)) haupt.db.setSetting('chatModel.global', String(b.value));
        haupt.pushChat(c.id);
        return haupt.json(res, 200, { ok: true });
      }
      if (m === 'POST' && action === 'mode') {
        const b = await haupt.readBody(req);
        await haupt.goose.setMode(haupt.needSession(c), String(b.modeId));
        const l = haupt.L(c.id); if (l.modes) l.modes.currentModeId = String(b.modeId);
        haupt.pushChat(c.id);
        return haupt.json(res, 200, { ok: true });
      }
      if (m === 'GET' && action === 'extensions') {
        const sid = haupt.needSession(c);
        await haupt.ensureLoaded(c);
        const [active, all] = await Promise.all([haupt.goose.sessionExtensions(sid), haupt.goose.configExtensions()]);
        const items = new Map<string, any>();
        for (const e of all.extensions || []) items.set(e.configKey, { key: e.configKey, name: e.extension?.display_name || e.extension?.name || e.configKey, description: e.extension?.description || '', active: false, globallyEnabled: !!e.enabled });
        for (const e of active.extensions || []) { const it = items.get(e.extensionKey) || { key: e.extensionKey, name: e.extension?.display_name || e.extension?.name || e.extensionKey, description: e.extension?.description || '', globallyEnabled: true }; it.active = true; items.set(e.extensionKey, it); }
        return haupt.json(res, 200, { extensions: [...items.values()].sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name)) });
      }
      if (m === 'POST' && action === 'extensions') {
        const b = await haupt.readBody(req);
        const sid = haupt.needSession(c);
        if (haupt.L(c.id).prompting) throw haupt.httpError(409, 'Während eines Laufs lassen sich Erweiterungen nicht umschalten');
        const key = String(b.key);
        if (b.active) {
          const all = await haupt.goose.configExtensions();
          const e = (all.extensions || []).find((x: any) => x.configKey === key);
          if (!e) throw haupt.httpError(404, 'Erweiterung nicht gefunden');
          await haupt.goose.addExtension(sid, e.extension);
        } else {
          await haupt.goose.removeExtension(sid, key);
        }
        return haupt.json(res, 200, { ok: true });
      }
      if (m === 'GET' && action === 'context') return haupt.json(res, 200, await haupt.goose.contextReport(haupt.needSession(c)));
      if (m === 'POST' && action === 'seen') { haupt.db.markSeen(c.id); haupt.pushChat(c.id); return haupt.json(res, 200, { ok: true }); }
    }
    return haupt.json(res, 404, { error: 'Unbekannter Endpunkt' });
    return WEITER;
}
