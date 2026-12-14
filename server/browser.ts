// Workspace Browser: startet Edge (oder Chrome) isoliert, steuert ihn per CDP über Pipe und liefert Bilder.
// Sicherheit: Wegwerfprofil, Sandbox an, keine Erweiterungen, aller Verkehr über den Filterproxy,
// keine Downloads, keine Berechtigungen, nur http(s). Die Seite läuft nie im Browser des Nutzers.
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startProxy, type Proxy, type ProxyOptionen } from './browserproxy.ts';

export type Rahmen = { data: string; breite: number; hoehe: number; seq: number };
export type Status = { laeuft: boolean; url: string; titel: string; laedt: boolean; zurueck: boolean; vor: boolean; fehler?: string; blockiert: number };
export type BrowserOptionen = { exe?: string; proxy?: ProxyOptionen; leerlaufMs?: number; breite?: number; hoehe?: number; headless?: boolean };

export function findeBrowser(): string | null {
  const c: string[] = [];
  if (process.env.GOOSE_UI_BROWSER) c.push(process.env.GOOSE_UI_BROWSER);
  if (process.platform === 'win32') {
    for (const b of [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA]) if (b) c.push(path.join(b, 'Microsoft/Edge/Application/msedge.exe'), path.join(b, 'Google/Chrome/Application/chrome.exe'));
  } else if (process.platform === 'darwin') c.push('/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
  else c.push('/usr/bin/microsoft-edge', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser');
  return c.find((p) => { try { return fs.existsSync(p); } catch { return false; } }) || null;
}

export function erlaubteAdresse(s: string): string | null {
  let t = String(s || '').trim(); if (!t) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(t)) t = 'https://' + t;
  try { const u = new URL(t); return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null; } catch { return null; }
}

type Pending = { ok: (v: any) => void; err: (e: Error) => void };

export class WorkspaceBrowser {
  private proc: ChildProcess | null = null; private proxy: Proxy | null = null; private profil = '';
  private buf = Buffer.alloc(0); private id = 0; private pend = new Map<number, Pending>();
  private popups = new Set<string>(); private sid = ''; private target = ''; private idle: NodeJS.Timeout | null = null;
  private frames = new Set<(r: Rahmen) => void>(); private stat = new Set<(s: Status) => void>();
  private letzter: Rahmen | null = null; private starting: Promise<void> | null = null;
  s: Status = { laeuft: false, url: '', titel: '', laedt: false, zurueck: false, vor: false, blockiert: 0 };
  private opt: BrowserOptionen;
  constructor(opt: BrowserOptionen = {}) { this.opt = opt; }

  onFrame(f: (r: Rahmen) => void) { this.frames.add(f); this.touch(); if (this.letzter) f(this.letzter); return () => { this.frames.delete(f); }; }
  onStatus(f: (s: Status) => void) { this.stat.add(f); f(this.s); return () => { this.stat.delete(f); }; }
  private setS(p: Partial<Status>) { this.s = { ...this.s, ...p, blockiert: this.proxy?.zaehler.blockiert ?? this.s.blockiert }; for (const f of this.stat) f(this.s); }
  private touch() { if (this.idle) clearTimeout(this.idle); const ms = this.opt.leerlaufMs ?? 10 * 60 * 1000; this.idle = setTimeout(() => { void this.stop(); }, ms); this.idle.unref?.(); }

  private send(method: string, params: any = {}, session = this.sid): Promise<any> {
    return new Promise((ok, err) => {
      if (!this.proc) return err(new Error('Browser läuft nicht'));
      const id = ++this.id; this.pend.set(id, { ok, err });
      const m: any = { id, method, params }; if (session) m.sessionId = session;
      (this.proc.stdio[3] as NodeJS.WritableStream).write(JSON.stringify(m) + '\0');
      setTimeout(() => { if (this.pend.delete(id)) err(new Error('Zeitüberschreitung ' + method)); }, 20000).unref?.();
    });
  }

  private onData(d: Buffer) {
    this.buf = Buffer.concat([this.buf, d]);
    for (let i = this.buf.indexOf(0); i >= 0; i = this.buf.indexOf(0)) {
      const raw = this.buf.subarray(0, i).toString('utf8'); this.buf = this.buf.subarray(i + 1);
      let m: any; try { m = JSON.parse(raw); } catch { continue; }
      if (m.id && this.pend.has(m.id)) { const p = this.pend.get(m.id)!; this.pend.delete(m.id); m.error ? p.err(new Error(m.error.message || 'CDP Fehler')) : p.ok(m.result || {}); }
      else if (m.method) void this.ereignis(m.method, m.params || {}, m.sessionId);
    }
  }

  private async ereignis(meth: string, p: any, session?: string) {
    try {
      if (meth === 'Page.screencastFrame' && session === this.sid) {
        this.letzter = { data: p.data, breite: p.metadata?.deviceWidth || 0, hoehe: p.metadata?.deviceHeight || 0, seq: (this.letzter?.seq || 0) + 1 };
        for (const f of this.frames) f(this.letzter);
        void this.send('Page.screencastFrameAck', { sessionId: p.sessionId }).catch(() => {});
      } else if (meth === 'Page.frameNavigated' && !p.frame?.parentId && session === this.sid) {
        this.setS({ url: p.frame.url === 'about:blank' ? '' : p.frame.url, fehler: undefined }); void this.verlauf();
      } else if (meth === 'Page.frameStartedLoading' && session === this.sid) this.setS({ laedt: true });
      else if (meth === 'Page.frameStoppedLoading' && session === this.sid) { this.setS({ laedt: false }); void this.titel(); }
      else if (meth === 'Page.javascriptDialogOpening' && session === this.sid) void this.send('Page.handleJavaScriptDialog', { accept: false }).catch(() => {});
      else if (meth === 'Target.targetCreated' && p.targetInfo?.type === 'page' && this.target && p.targetInfo.targetId !== this.target) {
        // Neue Fenster werden nicht geöffnet: sobald ihre Adresse bekannt ist, Ziel schließen und im selben Tab laden
        const id = p.targetInfo.targetId; this.popups.add(id); this.popupPruefen(id, p.targetInfo.url);
        setTimeout(() => { if (this.popups.delete(id)) void this.send('Target.closeTarget', { targetId: id }, '').catch(() => {}); }, 8000).unref?.();
      } else if (meth === 'Target.targetInfoChanged' && p.targetInfo?.type === 'page' && this.popups.has(p.targetInfo.targetId)) this.popupPruefen(p.targetInfo.targetId, p.targetInfo.url);
      else if (meth === 'Fetch.requestPaused') void this.send('Fetch.failRequest', { requestId: p.requestId, errorReason: 'AccessDenied' }).catch(() => {});
      else if (meth === 'Page.downloadWillBegin') this.setS({ fehler: 'Downloads sind gesperrt' });
    } catch { /* */ }
  }
  private popupPruefen(id: string, url: string) {
    if (!url || url === 'about:blank') return; this.popups.delete(id); const u = erlaubteAdresse(url);
    void this.send('Target.closeTarget', { targetId: id }, '').catch(() => {}); if (u) void this.navigieren(u).catch(() => {});
  }
  private async verlauf() { try { const h = await this.send('Page.getNavigationHistory'); this.setS({ zurueck: h.currentIndex > 0, vor: h.currentIndex < h.entries.length - 1 }); } catch { /* */ } }
  private async titel() { try { const r = await this.send('Runtime.evaluate', { expression: 'document.title', returnByValue: true }); this.setS({ titel: String(r.result?.value || '') }); } catch { /* */ } }

  async start(): Promise<void> {
    if (this.proc) return; if (this.starting) return this.starting;
    this.starting = this.hochfahren().finally(() => { this.starting = null; }); return this.starting;
  }
  private async hochfahren() {
    const exe = this.opt.exe || findeBrowser(); if (!exe) throw new Error('Kein Edge oder Chrome gefunden');
    this.proxy = await startProxy(this.opt.proxy);
    this.profil = fs.mkdtempSync(path.join(os.tmpdir(), 'goose-browser-'));
    const b = this.opt.breite ?? 1280, h = this.opt.hoehe ?? 800;
    const args = [
      '--remote-debugging-pipe', '--user-data-dir=' + this.profil, '--no-first-run', '--no-default-browser-check',
      '--proxy-server=http://127.0.0.1:' + this.proxy.port, '--proxy-bypass-list=<-loopback>',
      '--disable-extensions', '--disable-sync', '--disable-background-networking', '--disable-component-update', '--disable-default-apps',
      '--disable-quic', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp', '--disable-features=Translate,MediaRouter,OptimizationHints,AutofillServerCommunication,PrivacySandboxSettings4',
      '--deny-permission-prompts', '--password-store=basic', '--use-mock-keychain', '--disable-gpu', '--mute-audio',
      '--window-size=' + b + ',' + h, '--hide-scrollbars', '--force-device-scale-factor=1',
    ];
    if (this.opt.headless !== false) args.push('--headless=new');
    if (process.platform === 'linux' && process.env.GOOSE_UI_BROWSER_NOSANDBOX === '1') args.push('--no-sandbox'); // nur für Tests in Containern
    args.push('about:blank');
    this.proc = spawn(exe, args, { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true });
    this.proc.on('exit', () => { this.aufraeumen(); });
    (this.proc.stdio[4] as NodeJS.ReadableStream).on('data', (d: Buffer) => this.onData(d));
    this.proc.on('error', () => { this.aufraeumen(); });
    try {
      await this.send('Target.setDiscoverTargets', { discover: true }, '');
      const t = await this.send('Target.getTargets', {}, ''); this.target = (t.targetInfos.find((x: any) => x.type === 'page') || {}).targetId;
      if (!this.target) this.target = (await this.send('Target.createTarget', { url: 'about:blank' }, '')).targetId;
      this.sid = (await this.send('Target.attachToTarget', { targetId: this.target, flatten: true }, '')).sessionId;
      await this.send('Browser.setDownloadBehavior', { behavior: 'deny' }, '').catch(() => {});
      await this.send('Page.enable'); await this.send('Runtime.enable');
      await this.send('Fetch.enable', { patterns: ['file', 'ftp', 'chrome', 'edge', 'chrome-extension', 'view-source', 'devtools'].map((s) => ({ urlPattern: s + '://*' })) });
      await this.send('Emulation.setDeviceMetricsOverride', { width: b, height: h, deviceScaleFactor: 1, mobile: false });
      await this.send('Page.startScreencast', { format: 'jpeg', quality: 60, maxWidth: b, maxHeight: h, everyNthFrame: 1 });
    } catch (e) { await this.stop(); throw e; }
    this.setS({ laeuft: true }); this.touch();
  }

  async navigieren(eingabe: string) {
    const u = erlaubteAdresse(eingabe); if (!u) throw new Error('Nur http und https sind erlaubt'); await this.start(); this.touch();
    const r = await this.send('Page.navigate', { url: u }); if (r.errorText) this.setS({ fehler: r.errorText.replace(/^net::/, '') });
  }
  async zurueck(d = -1) { await this.start(); this.touch(); const h = await this.send('Page.getNavigationHistory'); const e = h.entries[h.currentIndex + d]; if (e) await this.send('Page.navigateToHistoryEntry', { entryId: e.id }); }
  async neuLaden() { await this.start(); this.touch(); await this.send('Page.reload'); }
  async groesse(b: number, h: number) { b = Math.max(320, Math.min(2560, Math.round(b))); h = Math.max(240, Math.min(1600, Math.round(h))); await this.start(); await this.send('Emulation.setDeviceMetricsOverride', { width: b, height: h, deviceScaleFactor: 1, mobile: false }); await this.send('Page.stopScreencast').catch(() => {}); await this.send('Page.startScreencast', { format: 'jpeg', quality: 60, maxWidth: b, maxHeight: h, everyNthFrame: 1 }); }

  // Eingaben. Koordinaten in Seitenpixeln.
  async maus(art: 'move' | 'down' | 'up' | 'wheel', x: number, y: number, o: { taste?: 'left' | 'middle' | 'right'; klicks?: number; dx?: number; dy?: number; mod?: number } = {}) {
    if (!this.proc) return; this.touch(); const tasten: any = { left: 1, right: 2, middle: 4 };
    const typ = art === 'move' ? 'mouseMoved' : art === 'down' ? 'mousePressed' : art === 'up' ? 'mouseReleased' : 'mouseWheel';
    const p: any = { type: typ, x: +x || 0, y: +y || 0, modifiers: o.mod || 0, button: art === 'move' || art === 'wheel' ? 'none' : o.taste || 'left', buttons: art === 'down' ? tasten[o.taste || 'left'] : 0, clickCount: o.klicks || (art === 'move' || art === 'wheel' ? 0 : 1) };
    if (art === 'wheel') { p.deltaX = +o.dx! || 0; p.deltaY = +o.dy! || 0; }
    await this.send('Input.dispatchMouseEvent', p);
  }
  async taste(art: 'down' | 'up', o: { key: string; code?: string; text?: string; vk?: number; mod?: number }) {
    if (!this.proc) return; this.touch();
    const druck = art === 'down' && !!o.text && !(((o.mod || 0) & 3) !== 0); // mit Ctrl oder Alt keine Zeicheneingabe
    await this.send('Input.dispatchKeyEvent', { type: art === 'up' ? 'keyUp' : druck ? 'keyDown' : 'rawKeyDown', key: o.key, code: o.code || '', text: druck ? o.text : undefined, unmodifiedText: druck ? o.text : undefined, windowsVirtualKeyCode: o.vk || 0, nativeVirtualKeyCode: o.vk || 0, modifiers: o.mod || 0 });
  }
  async einfuegen(text: string) { if (!this.proc) return; this.touch(); await this.send('Input.insertText', { text: String(text).slice(0, 20000) }); }

  // Bild der Seite als PNG. Damit kann ein Agent die Oberflaeche selbst ansehen, statt sie beschreiben zu lassen.
  async bild(): Promise<Buffer> {
    await this.start(); this.touch();
    const r = await this.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false, fromSurface: true });
    return Buffer.from(String(r.data || ''), 'base64');
  }

  // Sichtbarer Text der Seite. Billiger als ein Bild und fuer viele Pruefungen schon ausreichend.
  async text(): Promise<string> {
    await this.start(); this.touch();
    const r = await this.send('Runtime.evaluate', { expression: 'document.body ? document.body.innerText : ""', returnByValue: true });
    return String(r?.result?.value || '');
  }

  // Sichtbarer Zeiger: malt einen Punkt an die Stelle, die der Agent anklickt, damit man die
  // Bewegung im Bild und im laufenden Bildstrom sieht. Der Punkt liegt ueber der Seite, nimmt
  // keine Klicks an und verschwindet mit dem naechsten Seitenaufbau von selbst.
  private async zeiger(x: number, y: number, art: 'move' | 'klick' = 'move'): Promise<void> {
    const js = '(() => {'
      + ' const id = "__goose_zeiger";'
      + ' let z = document.getElementById(id);'
      + ' if (!z) { z = document.createElement("div"); z.id = id;'
      + '   z.style.cssText = "position:fixed;left:0;top:0;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;background:rgba(230,60,60,.9);box-shadow:0 0 0 2px #fff,0 0 10px rgba(0,0,0,.45);z-index:2147483647;pointer-events:none;transition:left .3s ease,top .3s ease";'
      + '   document.body.appendChild(z); }'
      + ' z.style.left = ' + x + ' + "px"; z.style.top = ' + y + ' + "px";'
      + ' if (' + JSON.stringify(art) + ' === "klick") {'
      + '   const w = document.createElement("div");'
      + '   w.style.cssText = "position:fixed;left:" + ' + x + ' + "px;top:" + ' + y + ' + "px;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;border:2px solid rgba(230,60,60,.9);z-index:2147483646;pointer-events:none;transition:transform .45s ease,opacity .45s ease";'
      + '   document.body.appendChild(w);'
      + '   requestAnimationFrame(() => { w.style.transform = "scale(3.2)"; w.style.opacity = "0"; });'
      + '   setTimeout(() => w.remove(), 600); }'
      + ' return true; })()';
    await this.send('Runtime.evaluate', { expression: js, returnByValue: true }).catch(() => {});
  }
  // Element ueber Beschriftung finden und anklicken. Reihenfolge: aria-label genau, title genau,
  // sichtbarer Text genau, sichtbarer Text am Anfang, sichtbarer Text enthalten. Damit trifft ein
  // Agent auch Reiter, die eine Zahl im Namen tragen (z. B. "Abnahme10").
  async klickText(such: string, nr = 0): Promise<{ ok: boolean; text: string; x: number; y: number }> {
    await this.start(); this.touch();
    const js = '(() => {'
      + ' const s = ' + JSON.stringify(String(such)) + ';'
      + ' const alle = Array.from(document.querySelectorAll("button,a,[role=tab],[role=button],[role=menuitem],label,li,span,div"));'
      + ' const sichtbar = (e) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2; };'
      + ' const txt = (e) => (e.textContent || "").trim();'
      + ' const stufen = ['
      + '   (e) => (e.getAttribute("aria-label") || "") === s,'
      + '   (e) => (e.getAttribute("title") || "") === s,'
      + '   (e) => txt(e) === s,'
      + '   (e) => txt(e).startsWith(s),'
      + '   (e) => txt(e).includes(s),'
      + ' ];'
      + ' let treffer = [];'
      + ' for (const pruef of stufen) { treffer = alle.filter((e) => sichtbar(e) && pruef(e)); if (treffer.length) break; }'
      + ' treffer.sort((a, b) => txt(a).length - txt(b).length);'
      + ' const e = treffer[' + Math.max(0, Math.round(nr)) + '] || treffer[0];'
      + ' if (!e) return JSON.stringify({ ok: false, text: "", x: 0, y: 0 });'
      + ' e.scrollIntoView({ block: "center", inline: "center" });'
      + ' const r = e.getBoundingClientRect();'
      + ' return JSON.stringify({ ok: true, text: (e.getAttribute("aria-label") || txt(e)).slice(0, 80), x: r.left + r.width / 2, y: r.top + r.height / 2 });'
      + ' })()';
    const r = await this.send('Runtime.evaluate', { expression: js, returnByValue: true });
    let z: any = {}; try { z = JSON.parse(String(r?.result?.value || '{}')); } catch { z = {}; }
    if (!z.ok) return { ok: false, text: '', x: 0, y: 0 };
    await this.zeiger(z.x, z.y, 'move');
    await new Promise((r) => setTimeout(r, 320));
    await this.maus('move', z.x, z.y);
    await this.maus('down', z.x, z.y, { taste: 'left', klicks: 1 });
    await this.maus('up', z.x, z.y, { taste: 'left', klicks: 1 });
    await this.zeiger(z.x, z.y, 'klick');
    return { ok: true, text: String(z.text || ''), x: z.x, y: z.y };
  }
  // Ausdruck im Seitenkontext auswerten. Damit laesst sich das DOM lesen, ohne Pixel zu raten.
  async js(ausdruck: string): Promise<any> {
    await this.start(); this.touch();
    const r = await this.send('Runtime.evaluate', { expression: String(ausdruck), returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(String(r.exceptionDetails.text || 'Fehler im Ausdruck'));
    return r?.result?.value;
  }
  // Eine Seite aus HTML aufbauen: Grundlage für die Ausgabe als PDF oder PNG. Es entsteht keine Datei und
  // keine Adresse; das HTML liegt nur im Speicher des Wegwerf-Browsers. Netzdateien (React, Babel) laden nach.
  async seiteSetzen(html: string) {
    await this.start(); this.touch();
    const t = await this.send('Page.getFrameTree');
    const frameId = t?.frameTree?.frame?.id;
    if (!frameId) throw new Error('Kein Rahmen für die Seite');
    await this.send('Page.setDocumentContent', { frameId, html: String(html || '') });
  }

  // Warten, bis die Seite fertig ist: Dokument geladen und eine vorhandene React-Wurzel auch gefüllt.
  // Wer nach dem Setzen sofort ein Bild macht, fotografiert sonst eine leere Fläche.
  async warteFertig(ms = 8000): Promise<boolean> {
    const ende = Date.now() + Math.max(500, ms);
    while (Date.now() < ende) {
      await new Promise((r) => setTimeout(r, 150));
      const z = await this.js('(function(){var r=document.getElementById("root");return {s:document.readyState,r:r?r.childElementCount:-1};})()').catch(() => null);
      if (z && z.s === 'complete' && (z.r === -1 || z.r > 0)) return true;
    }
    return false;
  }

  // PDF der Seite. Die Maße stehen in Zoll (Pixel geteilt durch 96). Ohne Ränder, damit eine Folie randlos sitzt.
  async pdf(o: { breite: number; hoehe: number; cssSeite?: boolean }): Promise<Buffer> {
    await this.start(); this.touch();
    const r = await this.send('Page.printToPDF', {
      printBackground: true, preferCSSPageSize: !!o.cssSeite,
      paperWidth: Math.max(1, o.breite / 96), paperHeight: Math.max(1, o.hoehe / 96),
      marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
    });
    return Buffer.from(String(r.data || ''), 'base64');
  }

  // PNG der ganzen Seite, auch über den sichtbaren Bereich hinaus. Die Höhe ist gedeckelt, damit ein
  // endlos langes Dokument nicht den Speicher sprengt.
  async ganzesBild(maxHoehe = 12000, skala = 1): Promise<{ bild: Buffer; breite: number; hoehe: number }> {
    await this.start(); this.touch();
    const m = await this.send('Page.getLayoutMetrics');
    const c = m.cssContentSize || m.contentSize || { width: 800, height: 600 };
    const breite = Math.max(1, Math.ceil(c.width));
    const hoehe = Math.max(1, Math.min(Math.ceil(c.height), maxHoehe));
    const r = await this.send('Page.captureScreenshot', {
      format: 'png', captureBeyondViewport: true, fromSurface: true,
      clip: { x: 0, y: 0, width: breite, height: hoehe, scale: skala === 2 ? 2 : 1 },
    });
    return { bild: Buffer.from(String(r.data || ''), 'base64'), breite, hoehe };
  }

  private aufraeumen() {
    for (const [, p] of this.pend) p.err(new Error('Browser beendet')); this.pend.clear(); this.proc = null; this.sid = ''; this.target = ''; this.letzter = null; this.buf = Buffer.alloc(0);
    if (this.profil) { try { fs.rmSync(this.profil, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* */ } this.profil = ''; }
    const px = this.proxy; this.proxy = null; void px?.close(); this.setS({ laeuft: false, url: '', titel: '', laedt: false, zurueck: false, vor: false });
  }
  async stop() {
    if (this.idle) { clearTimeout(this.idle); this.idle = null; }
    const p = this.proc; if (!p) return; try { await this.send('Browser.close', {}, '').catch(() => {}); } catch { /* */ }
    await new Promise<void>((ok) => { const t = setTimeout(() => { try { p.kill('SIGKILL'); } catch { /* */ } ok(); }, 3000); p.once('exit', () => { clearTimeout(t); ok(); }); });
    this.aufraeumen();
  }
}
