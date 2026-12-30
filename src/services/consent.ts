import { ask } from '../ui/components';
import { store } from './store';

/** L'utilisateur n'a pas donné son accord : rien n'est envoyé. */
export class ConsentError extends Error {
  constructor() {
    super('L’IA de Gobelune est désactivée. Vous pouvez l’activer dans les Réglages.');
  }
}

let asking: Promise<boolean> | null = null;

/** Version web : accord explicite avant le tout premier envoi à l'IA (RGPD). Modifiable dans les Réglages. */
export async function requireAiConsent() {
  const known = store.get().settings.aiConsent;
  if (known) return;
  if (known === undefined) {
    asking ??= ask(
      'Pour vous répondre ou reconnaître une boîte, Gobelune envoie à son service d’intelligence artificielle vos messages, la liste de vos jeux (noms, notes, catégories), la photo que vous choisissez, ou le nom d’un jeu à compléter.\n\nCe service est géré par letempsdunsite et fonctionne chez Cloudflare, avec des modèles de Google et de Meta. letempsdunsite ne garde ni vos messages ni vos photos.\n\nSans votre accord, l’app fonctionne normalement et Gobelune répond sans IA.',
      { title: 'Activer l’IA de Gobelune ?', ok: 'J’accepte', cancel: 'Non merci', privacy: true },
    ).finally(() => (asking = null));
    const ok = await asking;
    store.updateSettings({ aiConsent: ok });
    if (ok) return;
  }
  throw new ConsentError();
}
