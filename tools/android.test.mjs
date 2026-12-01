// Android-Vorschau: Pfadsuche im SDK, Zerlegen des Videostroms und Anmeldung des Entschlüsslers.
// Aufruf: node --test tools/android.test.mjs
// Der Videostrom ist die heikelste Stelle: falsch zerlegt bleibt das Bild schwarz. Deshalb wird hier mit kleinen,
// selbst gebauten Strömen geprüft, was der Browser später zu sehen bekommt.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as sdk from '../server/android/sdk.ts';
import * as kino from '../server/android/kino.ts';
import * as bauen from '../server/android/bauen.ts';
import { zerlegen, typ, beschreibung, alsBild } from '../web/src/h264.ts';

const kopf = Buffer.from([0, 0, 0, 1]);

// K1: Ein Ordner gilt nur als SDK, wenn adb darin liegt.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'android-'));
const leer = path.join(tmp, 'leer'); fs.mkdirSync(leer);
const echt = path.join(tmp, 'sdk'); fs.mkdirSync(path.join(echt, 'platform-tools'), { recursive: true });
fs.writeFileSync(path.join(echt, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb'), '');
assert.equal(sdk.istSdk(leer), false);
assert.equal(sdk.istSdk(echt), true);
assert.equal(sdk.findeSdk([leer, echt]), path.resolve(echt));
assert.equal(sdk.findeSdk([leer]), null, 'ohne adb kein SDK');

// K1b: Ein JDK erkennt man am Compiler, nicht am Ordner. Genau daran scheiterte der erste Bau auf diesem Rechner:
// nur eine Laufzeit, kein javac – Gradle meldete «does not provide the required capabilities: [JAVA_COMPILER]».
const jdkOrdner = path.join(tmp, 'jdk'); fs.mkdirSync(path.join(jdkOrdner, 'bin'), { recursive: true });
assert.equal(sdk.istJdk(jdkOrdner), false, 'ein Ordner ohne Compiler ist kein JDK');
fs.writeFileSync(path.join(jdkOrdner, 'bin', process.platform === 'win32' ? 'javac.exe' : 'javac'), '');
assert.equal(sdk.istJdk(jdkOrdner), true);
assert.equal(sdk.findeJdk([leer, jdkOrdner]), path.resolve(jdkOrdner));

// K2: Einrichten setzt ANDROID_HOME und ergänzt den Pfad, ohne doppelt zu werden.
const env = { PATH: '/usr/bin' };
const r1 = sdk.richtetEin([leer, echt], env);
assert.equal(r1.ordner, path.resolve(echt));
assert.equal(env.ANDROID_HOME, path.resolve(echt));
const r2 = sdk.richtetEin([echt], env);
assert.deepEqual(r2.gesetzt, [], 'beim zweiten Mal ist nichts mehr zu setzen');

// K3: NAL-Einheiten werden an ihren Startcodes erkannt, die Art steckt im ersten Byte.
const strom = Buffer.concat([
  kopf, Buffer.from([0x67, 0x42, 0xe0]), // 7: Bildbeschreibung
  kopf, Buffer.from([0x68, 0xce]),       // 8: Tabellen
  kopf, Buffer.from([0x65, 0x88, 0x84]), // 5: Schlüsselbild
  kopf, Buffer.from([0x41, 0x9a]),       // 1: Folgebild
]);
const arten = kino.nals(strom).map((x) => x.typ);
assert.deepEqual(arten, [7, 8, 5, 1]);
assert.equal(kino.abschnittStart(strom), 0, 'der Abschnitt beginnt bei der ersten Beschreibung');
// Steht davor noch ein Folgebild, beginnt der zeigbare Abschnitt erst bei der Beschreibung davor.
const mitVorlauf = Buffer.concat([kopf, Buffer.from([0x41, 0x9a]), strom]);
assert.deepEqual(kino.nals(mitVorlauf).map((x) => x.typ), [1, 7, 8, 5, 1]);
assert.equal(kino.abschnittStart(mitVorlauf), 6, 'der Abschnitt beginnt bei der Beschreibung vor dem Schlüsselbild');
assert.equal(kino.abschnittStart(Buffer.concat([kopf, Buffer.from([0x41, 0x9a])])), -1, 'ohne Schlüsselbild kein Anfang');

// K4: Zerlegen trennt die Einheiten und hebt einen unvollständigen Rest auf, statt ihn zu verlieren.
const ganz = new Uint8Array(strom);
const z1 = zerlegen(ganz);
assert.equal(z1.einheiten.length, 3, 'die letzte Einheit ist noch nicht fertig');
assert.deepEqual([...z1.rest], [...strom.subarray(strom.length - 6)]);
assert.equal(typ(z1.einheiten[0]), 7);
const z2 = zerlegen(new Uint8Array([...z1.rest, ...strom]));
assert.equal(typ(z2.einheiten[0]), 1, 'der Rest wird beim nächsten Stück vorne angehängt');

// K5: Die Anmeldung nennt Profil und Stufe und enthält Bildbeschreibung und Tabellen.
const sps = new Uint8Array([0x67, 0x42, 0xe0, 0x1e, 0x11]);
const pps = new Uint8Array([0x68, 0xce, 0x3c, 0x80]);
const b = beschreibung(sps, pps);
assert.equal(b.codec, 'avc1.42E01E');
assert.equal(b.avcC[0], 1, 'Version');
assert.equal(b.avcC[5] & 0x1f, 1, 'eine Bildbeschreibung');
assert.equal(b.avcC[7], sps.length);
assert.deepEqual([...b.avcC.subarray(8, 8 + sps.length)], [...sps]);
assert.equal(b.avcC[8 + sps.length + 2], pps.length, 'nach den Tabellen folgt ihre Länge');

// K6: Ein Bild bekommt Längen statt Startcodes, so wie der Browser es verlangt.
const bild = alsBild([new Uint8Array([0x65, 0x88]), new Uint8Array([0x41])]);
assert.deepEqual([...bild], [0, 0, 0, 2, 0x65, 0x88, 0, 0, 0, 1, 0x41]);

// K7: Ein Projektordner ohne Gradle-Wrapper ist kein Android-Projekt, eines mit allem ist eines.
const projekt = path.join(tmp, 'projekt');
fs.mkdirSync(path.join(projekt, 'app', 'src', 'main'), { recursive: true });
fs.writeFileSync(path.join(projekt, process.platform === 'win32' ? 'gradlew.bat' : 'gradlew'), '');
fs.writeFileSync(path.join(projekt, 'app', 'build.gradle.kts'), '');
assert.equal(bauen.istAndroidProjekt(projekt), false, 'ohne Manifest kein Android-Projekt');
fs.writeFileSync(path.join(projekt, 'app', 'src', 'main', 'AndroidManifest.xml'), '<manifest/>');
assert.equal(bauen.istAndroidProjekt(projekt), true);

// K8: Die neueste APK gewinnt, auch wenn mehrere im Bauordner liegen.
const apkOrdner = path.join(projekt, 'app', 'build', 'outputs', 'apk', 'debug');
fs.mkdirSync(apkOrdner, { recursive: true });
const alt = path.join(apkOrdner, 'alt.apk'); const neu = path.join(apkOrdner, 'neu.apk');
fs.writeFileSync(alt, 'a'); fs.writeFileSync(neu, 'b');
fs.utimesSync(alt, new Date(2020, 1, 1), new Date(2020, 1, 1));
assert.equal(bauen.neuestesApk(projekt), neu);

fs.rmSync(tmp, { recursive: true, force: true });
console.log('Android-Vorschau: alle Prüfungen bestanden');
