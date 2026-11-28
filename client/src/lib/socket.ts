import { io, type Socket } from 'socket.io-client';
import type { ClientVersServeur, ServeurVersClient } from '@kapout/shared';
import { CLE } from './cle';

export type SocketK = Socket<ServeurVersClient, ClientVersServeur>;

let joueur: SocketK | null = null;
let hote: SocketK | null = null;

export function socketJoueur(): SocketK {
  if (!joueur) joueur = io({ transports: ['websocket', 'polling'], reconnectionDelay: 500, reconnectionDelayMax: 3000 });
  return joueur;
}
export function socketHote(): SocketK {
  if (!hote) hote = io({ auth: { cle: CLE }, transports: ['websocket', 'polling'], reconnectionDelay: 300, reconnectionDelayMax: 2000 });
  return hote;
}
