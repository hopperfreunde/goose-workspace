import { Design } from './Design';
import { DocFenster } from './DocFenster';
import { useWorkspace } from './workspace';

export default function App() {
  const vals = useWorkspace();
  // Das Fenster für Verweise (Nr. N, .md Pfade) hängt über allem und braucht keinen Platz im Layout.
  return <><Design v={vals} /><DocFenster /></>;
}
