// KApOut — filtre simple des pseudos injurieux (liste modifiable dans Paramètres).
import { normaliserTexte } from './regles';

/** Liste de base (FR + EN), volontairement courte. Les mots ajoutés dans Paramètres s'y ajoutent. */
export const MOTS_INTERDITS_DEFAUT = [
  'connard', 'connasse', 'conne', 'con', 'salope', 'salaud', 'pute', 'putain', 'encule', 'enculer', 'merde',
  'batard', 'bite', 'couille', 'chatte', 'nique', 'niquer', 'ntm', 'fdp', 'pd', 'pede', 'tapette', 'gouine',
  'negre', 'bougnoule', 'youpin', 'nazi', 'hitler', 'pedophile', 'viol', 'violeur', 'branleur', 'cul', 'zizi',
  'fuck', 'shit', 'bitch', 'dick', 'cock', 'pussy', 'asshole', 'cunt', 'nigger', 'nigga', 'fag', 'whore', 'slut'
];

/** Mots si courts qu'on ne les cherche que comme mot entier (sinon « Constance » serait refusé). */
const MOTS_ENTIERS = new Set(['con', 'conne', 'cul', 'pd', 'ntm', 'fdp', 'viol', 'bite', 'dick', 'fag', 'pute', 'nique', 'niquer', 'cock', 'shit', 'pede', 'nazi', 'cunt', 'chatte']);

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '€': 'e', '!': 'i' };

function simplifier(s: string) {
  return String(s || '').toLowerCase().split('').map((c) => LEET[c] ?? c).join('')
    .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/(.)\1{2,}/g, '$1$1');
}

/** true si le pseudo contient un mot interdit */
export function pseudoInjurieux(pseudo: string, liste: string[] = MOTS_INTERDITS_DEFAUT): boolean {
  const s = simplifier(pseudo);
  const colle = s.replace(/[^a-z]/g, '');
  const mots = s.split(/[^a-z]+/).filter(Boolean);
  for (const brut of liste) {
    const m = normaliserTexte(brut).replace(/[^a-z]/g, '');
    if (!m) continue;
    if (MOTS_ENTIERS.has(m) || m.length <= 3) { if (mots.includes(m)) return true; }
    else if (colle.includes(m)) return true;
  }
  return false;
}

/** Nettoie un pseudo : espaces, longueur (2 à 16 caractères visibles). */
export function nettoyerPseudo(p: string): string {
  return String(p || '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);
}
