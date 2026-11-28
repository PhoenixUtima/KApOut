// Clé de l'appli (donnée par la fenêtre Electron dans l'adresse) : ouvre l'API et le rôle animateur.
const q = new URLSearchParams(location.search);
const depuisUrl = q.get('cle');
if (depuisUrl) {
  sessionStorage.setItem('kapout.cle', depuisUrl);
  q.delete('cle');
  history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
}
export const CLE = depuisUrl || sessionStorage.getItem('kapout.cle') || '';
