import { Design } from './Design';
import { useWorkspace } from './workspace';

export default function App() {
  const vals = useWorkspace();
  // Der Leser für Dokumente (früher ein Fenster über der Seite) ist jetzt ein Reiter im Seitenbereich
  // und wird vom Layout selbst gezeichnet.
  return <Design v={vals} />;
}
