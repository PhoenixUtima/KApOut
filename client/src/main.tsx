import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import './lib/cle';
import { Joueur } from './joueur/Joueur';
import { brancherSonsBoutons } from './lib/sons';

brancherSonsBoutons();

// Une seule page pour les 3 interfaces : / = joueur (téléphone), /modo = espace modérateur, /ecran = écran projeté.
// L'espace modérateur et l'écran ne sont chargés que dans l'appli (le téléphone ne télécharge que la partie joueur).
const Modo = lazy(() => import('./modo/Modo'));
const Projection = lazy(() => import('./hote/Projection'));

const chemin = location.pathname.replace(/\/+$/, '');
const page = chemin === '/modo' ? <Modo /> : chemin === '/ecran' ? <Projection /> : <Joueur />;

createRoot(document.getElementById('racine')!).render(
  <StrictMode>
    <Suspense fallback={<div className="fond-jeu h-full" />}>{page}</Suspense>
  </StrictMode>
);
