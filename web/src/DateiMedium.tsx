// Vorschau für Bilder, GIFs, Filme, Ton und PDF im Reiter Dateien.
// Holt die Rohdatei über files/raw und zeigt sie im Rahmen; Größe und Art stehen darunter.
import React, { useState } from 'react';
import { css } from './css';
import { withToken } from './api';
import { form, NAME, groesseText } from './dateiArten';

const mu = 'font-size:12px;color:var(--mu);';

export function DateiMedium({ projectId, path, stand, groesse }: { projectId: string; path: string; stand: string; groesse?: number }) {
  const [fehler, setFehler] = useState('');
  const [laedt, setLaedt] = useState(true);
  const [masse, setMasse] = useState<{ w: number; h: number } | null>(null);
  const f = form(path);
  const quelle = withToken('/api/projects/' + projectId + '/files/raw?ref=' + encodeURIComponent(stand) + '&path=' + encodeURIComponent(path));
  const rahmen = 'display:block;max-width:100%;margin:0 auto;border-radius:8px;background:var(--pan)';
  const halt = (m: string) => { setFehler(m); setLaedt(false); };

  const fuss = (
    <div style={css('display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:8px 12px;' + mu)}>
      <span>{NAME[f]}{groesse ? ' · ' + groesseText(groesse) : ''}{masse ? ' · ' + masse.w + ' × ' + masse.h + ' Pixel' : ''}</span>
      <span style={css('flex:1 1 0')} />
      <a href={quelle} target="_blank" rel="noreferrer" style={css('color:var(--acc);text-decoration:none;font-size:12px')}>In neuem Fenster öffnen</a>
    </div>
  );

  if (fehler) {
    return (
      <div style={css('padding:12px')}>
        <div style={css('font-size:13px;color:var(--warn);margin-bottom:8px')}>{fehler}</div>
        <a href={quelle} target="_blank" rel="noreferrer" style={css('color:var(--acc);text-decoration:none;font-size:12.5px')}>Datei in neuem Fenster öffnen</a>
      </div>
    );
  }

  return (
    <div style={css('display:flex;flex-direction:column')}>
      <div style={css('position:relative;padding:10px')}>
        {laedt && <div style={css('padding:6px 2px 10px;' + mu)}>Wird geladen …</div>}
        {f === 'bild' && (
          <img src={quelle} alt={path} onLoad={(e) => { const i = e.currentTarget; setLaedt(false); setMasse({ w: i.naturalWidth, h: i.naturalHeight }); }}
            onError={() => halt('Dieses Bild lässt sich nicht anzeigen. Vielleicht ist die Datei beschädigt.')}
            style={css(rahmen + 'max-height:calc(100vh - 300px);object-fit:contain')} />
        )}
        {f === 'video' && (
          <video src={quelle} controls playsInline preload="metadata" onLoadedData={() => setLaedt(false)}
            onError={() => halt('Dieses Video lässt sich im Browser nicht abspielen (etwa .mkv oder .avi).')}
            style={css(rahmen + 'width:100%;background:#000;max-height:calc(100vh - 300px)')} />
        )}
        {f === 'audio' && (
          <div style={css('display:flex;flex-direction:column;gap:8px;padding:10px 4px')}>
            <div style={css('font-size:13px')}>Tonaufnahme</div>
            <audio src={quelle} controls preload="metadata" onLoadedData={() => setLaedt(false)}
              onError={() => halt('Diese Tonaufnahme lässt sich im Browser nicht abspielen (etwa .flac oder .opus).')}
              style={css('width:100%')} />
          </div>
        )}
        {f === 'pdf' && (
          <iframe src={quelle} title={path} onLoad={() => setLaedt(false)} style={css('width:100%;height:calc(100vh - 300px);min-height:320px;border:0;border-radius:8px;background:var(--pan)')} />
        )}
      </div>
      {fuss}
    </div>
  );
}
