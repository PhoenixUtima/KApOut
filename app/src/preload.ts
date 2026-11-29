// Pont entre les pages de KApOut et le programme (réglages, plein écran, dossiers, écran projeté)
import { contextBridge, ipcRenderer } from 'electron';
const inv = (canal: string, ...a: unknown[]) => ipcRenderer.invoke(canal, ...a);

contextBridge.exposeInMainWorld('kapoutApp', {
  params: { get: () => inv('params:get'), set: (p: unknown) => inv('params:set', p) },
  pleinEcran: (v?: boolean) => inv('fenetre:pleinEcran', v),
  estPleinEcran: () => inv('fenetre:estPleinEcran'),
  surPleinEcran: (cb: (v: boolean) => void) => { ipcRenderer.on('fenetre:pleinEcran', (_e, v) => cb(v)); },
  projection: {
    ouvrir: () => inv('projection:ouvrir'),
    fermer: () => inv('projection:fermer'),
    etat: () => inv('projection:etat'),
    surEtat: (cb: (v: boolean) => void) => { ipcRenderer.on('projection:etat', (_e, v) => cb(v)); }
  },
  donnees: { ouvrir: () => inv('donnees:ouvrir'), choisir: () => inv('donnees:choisir'), defaut: () => inv('donnees:defaut') },
  pareFeu: () => inv('parefeu:autoriser'),
  tunnel: {
    etat: () => inv('tunnel:etat'),
    activer: (v: boolean) => inv('tunnel:activer', v),
    surEtat: (cb: (e: unknown) => void) => { ipcRenderer.on('tunnel:etat', (_e, v) => cb(v)); }
  },
  majs: {
    verifier: () => inv('majs:verifier'),
    installer: () => inv('majs:installer'),
    etat: () => inv('majs:etat'),
    surEtat: (cb: (e: unknown) => void) => { ipcRenderer.on('majs:etat', (_e, v) => cb(v)); }
  },
  redemarrer: () => inv('app:redemarrer'),
  quitter: () => inv('app:quitter')
});
