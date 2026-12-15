// Werkzeugserver eines einzelnen Chats. Startet als eigener Prozess, spricht MCP ueber die Standardein- und -ausgabe
// (MCP ist die Sprachnorm, mit der Goose Werkzeugserver aufruft) und kennt genau zwei Werkzeuge.
// Er entscheidet nichts selbst: jeder Aufruf geht an die App, und die App prueft am Schluessel, welche Chats erreichbar sind.
// Mit --rolle koordinator kommen weitere Werkzeuge dazu (Stand lesen, Plan lesen, anhalten, Chat starten, an Chris berichten).
import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { z } from 'zod';

// Adresse und Schluessel kommen als Aufrufargument (Goose erlaubt keine Geheimnisse in der Umgebung).
function arg(name) {
  const i = process.argv.indexOf('--' + name);
  return i > 0 && process.argv[i + 1] ? String(process.argv[i + 1]) : '';
}
const BASIS = (arg('basis') || process.env.GOOSE_WERKZEUG_BASIS || '').replace(/\/+$/, '');
const SCHLUESSEL = arg('schluessel') || process.env.GOOSE_WERKZEUG_SCHLUESSEL || '';
const KOORDINATOR = arg('rolle') === 'koordinator';

if (!BASIS || !SCHLUESSEL) {
  process.stderr.write('Werkzeugserver: Basisadresse oder Schluessel fehlt\n');
  process.exit(2);
}

async function ruf(pfad, koerper) {
  let antwort;
  try {
    antwort = await fetch(BASIS + pfad, {
      method: koerper ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', 'x-werkzeug-schluessel': SCHLUESSEL },
      body: koerper ? JSON.stringify(koerper) : undefined,
      signal: AbortSignal.timeout(120000),
    });
  } catch (e) {
    throw new Error('Die App ist nicht erreichbar: ' + (e && e.message ? e.message : String(e)));
  }
  let daten = null;
  try { daten = await antwort.json(); } catch { /* Antwort ohne Inhalt */ }
  if (!antwort.ok) throw new Error((daten && daten.error) || 'Die App antwortet mit ' + antwort.status);
  return daten || {};
}

const text = (t) => ({ content: [{ type: 'text', text: String(t) }] });
const abgelehnt = (t) => ({ content: [{ type: 'text', text: String(t) }], isError: true });

serveStdio(() => {
  const server = new McpServer({ name: 'chatwerkzeuge', version: '0.2.0' }, { capabilities: { tools: {} } });

  server.registerTool('chats_auflisten', {
    title: 'Chats auflisten',
    description: 'Listet die Chats, die dieser Sitzung erreichbar sind, je Zeile Kennung, Titel und Projekt.',
    inputSchema: z.object({}),
  }, async () => {
    try {
      const d = await ruf('/api/werkzeuge/chats');
      const zeilen = (d.chats || []).map((c) => c.kennung + ' | ' + c.titel + (c.projekt ? ' | ' + c.projekt : '') + (c.geleitet ? ' | von dir geleitet' : ''));
      return text(zeilen.length ? zeilen.join('\n') : 'Keine Chats erreichbar');
    } catch (e) { return abgelehnt('Fehler: ' + e.message); }
  });

  server.registerTool('nachricht_senden', {
    title: 'Nachricht senden',
    description: 'Schickt einen Text in einen erreichbaren Chat. Die Kennung kommt aus «Chats auflisten». Mit «absicht: nachbessern» wird daraus ein Nachbesserungsauftrag: sag dann genau, was fehlt. Das darfst du nur, wenn die Autonomie «Voll autonom» ist, sonst lehnt der Server ab.',
    inputSchema: z.object({
      kennung: z.string().describe('Kennung des Zielchats aus «Chats auflisten»'),
      text: z.string().describe('Der Text der Nachricht; beim Nachbessern konkret, was noch fehlt. Kurz halten, keine Wiederholung des ganzen Auftrags: was fehlt, in zwei bis fuenf Saetzen, der Rest steht in der Paketdatei. Die Datei gilt: steht dort etwas anderes, aenderst du die Datei statt der Nachricht zu widersprechen'),
      absicht: z.enum(['hinweis', 'nachbessern']).describe('hinweis für eine normale Nachricht, nachbessern für einen Nachbesserungsauftrag').optional(),
    }),
  }, async ({ kennung, text: nachricht, absicht }) => {
    try {
      if (!String(nachricht || '').trim()) return abgelehnt('Abgelehnt: Der Text ist leer.');
      const d = await ruf('/api/werkzeuge/nachricht', { kennung, text: nachricht, absicht: absicht || 'hinweis' });
      return text('Zugestellt an ' + (d.titel || kennung) + (absicht === 'nachbessern' ? ' als Nachbesserung.' : '.'));
    } catch (e) { return abgelehnt('Abgelehnt: ' + e.message); }
  });

  if (!KOORDINATOR) return server;

  server.registerTool('stand_lesen', {
    title: 'Stand lesen',
    description: 'Liest Ziel, Register (wartet, läuft, als Nächstes, Ideen), belegte Einträge, offene Aufträge und die von dir geleiteten Chats.',
    inputSchema: z.object({}),
  }, async () => {
    try {
      const d = await ruf('/api/werkzeuge/stand');
      return text(d.text || 'Der Stand ist leer.');
    } catch (e) { return abgelehnt('Fehler: ' + e.message); }
  });

  server.registerTool('anhalten', {
    title: 'Anhalten',
    description: 'Hält einen Chat an, der gerade arbeitet. Der Chat steht danach still und wartet auf eine neue Nachricht.',
    inputSchema: z.object({
      kennung: z.string().describe('Kennung des Chats aus «Chats auflisten»'),
    }),
  }, async ({ kennung }) => {
    try {
      const d = await ruf('/api/werkzeuge/anhalten', { kennung });
      return text('Angehalten: ' + (d.titel || kennung) + (d.lief ? '' : ' (er arbeitete nicht)'));
    } catch (e) { return abgelehnt('Abgelehnt: ' + e.message); }
  });

  server.registerTool('plan_lesen', {
    title: 'Plan lesen',
    description: 'Zeigt ohne «datei» die Plandokumente des Projekts (Pfad, Titel, Länge). Mit «datei» den Wortlaut einer Datei. Lies nur, was du für den nächsten Auftrag brauchst, nicht den ganzen Plan.',
    inputSchema: z.object({
      datei: z.string().describe('Pfad aus der Liste, etwa plan/konzepte/architektur.md').optional(),
    }),
  }, async ({ datei }) => {
    try {
      const d = await ruf('/api/werkzeuge/plan', { datei: datei || '' });
      return text(d.text || '(leer)');
    } catch (e) { return abgelehnt('Fehler: ' + e.message); }
  });

  server.registerTool('code_sehen', {
    title: 'Code ansehen',
    description: 'Sieh in den Code des Projekts, um einzuschätzen, was als Nächstes ansteht. Drei Blicke: «liste» zeigt einen Ordner (zwei Ebenen tief), «datei» liest eine Datei (500 Zeilen, mit «ab» weiter), «suche» findet ein Wort mit Pfad und Zeile. Nur lesen, nichts ändern. Lies sparsam: erst suchen, dann die eine Stelle lesen.',
    inputSchema: z.object({
      was: z.enum(['liste', 'datei', 'suche']).describe('liste, datei oder suche'),
      ordner: z.string().describe('Unterordner, etwa server oder web/src. Leer heißt: der ganze Projektordner').optional(),
      pfad: z.string().describe('Datei aus der Liste, etwa server/main.ts').optional(),
      muster: z.string().describe('Suchwort oder Ausdruck, mindestens zwei Zeichen (Groß- und Kleinschreibung egal)').optional(),
      ab: z.number().describe('Ab welcher Zeile weiterlesen, wenn eine Datei gekürzt wurde').optional(),
    }),
  }, async ({ was, ordner, pfad, muster, ab }) => {
    try {
      const d = await ruf('/api/werkzeuge/code', { was, ordner: ordner || '', pfad: pfad || '', muster: muster || '', ab: ab || 0 });
      const zusatz = d.hinweis ? '\n' + d.hinweis : '';
      return text((d.text || '(leer)') + zusatz);
    } catch (e) { return abgelehnt('Fehler: ' + e.message); }
  });

  server.registerTool('chat_starten', {
    title: 'Chat starten',
    description: 'Startet einen neuen Chat im Projekt mit eigenem Arbeitszweig und gibt ihm den Auftrag. Je nach Autonomie-Stufe des Projekts: «Nur auf Zuruf» lässt keinen Start zu, «Startet selbst» und «Voll autonom» starten ohne Rückfrage. Der Server lehnt ab, wenn es nicht erlaubt ist.',
    inputSchema: z.object({
      titel: z.string().describe('Kurzer Titel des Chats, etwa «Welle 9: Werkzeuge»'),
      auftrag: z.string().describe('Der Auftrag, den der neue Chat bekommt: kurz und funktionell. Bei mehr als einer Handvoll Saetzen gehoert er in eine Paketdatei unter auftraege/ im Projekt; hier stehen nur der Verweis und die drei Saetze, was zu tun ist. Je Paket eine Datei, eine vorhandene wird geaendert statt neu angelegt. Die Datei gilt, der Text nennt nur den naechsten Schritt'),
      eintrag: z.string().describe('Kennung des Registereintrags aus «Stand lesen», falls es einen gibt').optional(),
      dateien: z.array(z.string()).describe('Plandokumente aus «Plan lesen», die der Chat mitbekommt, etwa ["plan/konzepte/architektur.md"]').optional(),
    }),
  }, async ({ titel, auftrag, eintrag, dateien }) => {
    try {
      if (!String(auftrag || '').trim()) return abgelehnt('Abgelehnt: Der Auftrag ist leer.');
      const d = await ruf('/api/werkzeuge/chat-start', { titel, auftrag, eintrag, dateien });
      const plan = Array.isArray(d.plan) && d.plan.length ? ' Mitgegeben: ' + d.plan.join(', ') + '.' : '';
      const nein = Array.isArray(d.planAbgelehnt) && d.planAbgelehnt.length ? ' Nicht mitgegeben: ' + d.planAbgelehnt.join(', ') + '.' : '';
      const kurz = d.planGekuerzt ? ' (gekürzt, weil zu lang)' : '';
      return text('Gestartet: ' + (d.titel || titel) + ' (Zweig ' + (d.zweig || '?') + ', Kennung ' + (d.kennung || '?') + ').' + plan + nein + kurz);
    } catch (e) { return abgelehnt('Abgelehnt: ' + e.message); }
  });

  server.registerTool('idee_vormerken', {
    title: 'Idee vormerken',
    description: 'Hält eine eigene Idee im Register des Projekts fest (Zustand «Idee»), damit sie nicht im Chat verloren geht. Für Vorschläge, wie das Hauptziel erreicht werden kann, und für das, was du später aufgreifen willst.',
    inputSchema: z.object({
      titel: z.string().describe('Kurzer Titel der Idee, etwa «Karten mit Ton hinterlegen»'),
      text: z.string().describe('Zwei bis fünf Sätze: was die Idee bringt und warum jetzt').optional(),
      thema: z.string().describe('Thema aus dem Register, zu dem die Idee gehört').optional(),
    }),
  }, async ({ titel, text: beschreibung, thema }) => {
    try {
      if (!String(titel || '').trim()) return abgelehnt('Abgelehnt: Die Idee braucht einen Titel.');
      const d = await ruf('/api/werkzeuge/idee', { titel, text: beschreibung || '', thema: thema || '' });
      return text('Vorgemerkt: ' + d.titel + ' (Kennung ' + d.kennung + ', Thema ' + d.thema + ').');
    } catch (e) { return abgelehnt('Abgelehnt: ' + e.message); }
  });

  server.registerTool('an_chris_berichten', {
    title: 'An Chris berichten',
    description: 'Legt Chris eine Meldung oder Frage vor, die er im Stand sieht. Für Fragen an ihn, nicht für den Verlauf eines Chats.',
    inputSchema: z.object({
      text: z.string().describe('Was Chris wissen soll, in ein bis drei Sätzen'),
      art: z.enum(['frage', 'bericht']).describe('frage, wenn du eine Entscheidung von Chris brauchst').optional(),
    }),
  }, async ({ text: meldung, art }) => {
    try {
      if (!String(meldung || '').trim()) return abgelehnt('Abgelehnt: Der Text ist leer.');
      await ruf('/api/werkzeuge/bericht', { text: meldung, art: art || 'bericht' });
      return text('Bei Chris hinterlegt.');
    } catch (e) { return abgelehnt('Abgelehnt: ' + e.message); }
  });

  return server;
});
