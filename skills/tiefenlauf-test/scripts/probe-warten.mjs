// Probelauf: nur lesen, nichts antworten.
import { APP, tokenAusDb, hole, sende, projektFinden } from './app-api.mjs';

const tk = tokenAusDb();
const p = await projektFinden(APP, tk, 'Agenten Strukturverbesserung');
const v = await sende(APP, tk, '/api/projects/' + p.id + '/verlauf', {});
console.log('Arbeitsverlauf: ' + JSON.stringify(v));
const s = await hole(APP, tk, '/api/chats/' + v.chatId);
const l = s.live || {};
console.log('wartet auf: rueckfrage=' + (l.rueckfrage ? l.rueckfrage.fragen.length + ' Fragen' : 'nein') + ', permission=' + (l.permission ? 'ja' : 'nein') + ', recipeParams=' + (l.recipeParams ? 'ja' : 'nein') + ', prompting=' + !!l.prompting);
if (l.rueckfrage) console.log('Fragen: ' + l.rueckfrage.fragen.map((f) => f.frage + ' -> ' + (f.optionen.find((o) => o.empfohlen) || f.optionen[0] || {}).text).join(' | '));
