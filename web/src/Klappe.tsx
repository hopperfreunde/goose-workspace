// Ein Bereich, der sich weich auf- und zuklappt, statt hart zu erscheinen oder zu verschwinden.
// Er bleibt im Baum, damit auch das Zuklappen eine Bewegung hat; geschlossen ist er unsichtbar
// und mit der Tastatur nicht erreichbar. Die Höhe wächst über grid-template-rows von 0 auf 1 Anteil.
import React from 'react';
import { css } from './css';

export function Klappe({ auf, aussen, innen, children }: {
  auf: boolean;
  aussen?: string; // Rahmen des Bereichs (Abstand, Trennlinie)
  innen?: string; // Innenleben (Innenabstand)
  children: React.ReactNode;
}) {
  const a = 'display:grid;grid-template-rows:' + (auf ? '1fr' : '0fr') + ';' +
    'transition:grid-template-rows .2s cubic-bezier(.2,.7,.2,1);' + (aussen || '');
  const i = 'overflow:hidden;min-height:0;opacity:' + (auf ? 1 : 0) + ';' +
    'transition:opacity .18s ease,visibility 0s linear ' + (auf ? '0s' : '.2s') + ';' +
    (auf ? '' : 'visibility:hidden;') + (innen || '');
  return (
    <div style={css(a)} aria-hidden={!auf}>
      <div style={css(i)}>{children}</div>
    </div>
  );
}
