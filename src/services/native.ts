import { Capacitor, registerPlugin } from '@capacitor/core';

/** Vrai dans l'app installée depuis l'App Store ou Google Play, faux dans le navigateur. */
export const isNative = Capacitor.isNativePlatform();
export const isAndroid = Capacitor.getPlatform() === 'android';

const SITE = 'https://ludovicfremaut.github.io/Ludotheque';
export const PRIVACY_URL = `${SITE}/confidentialite.html`;
export const SUPPORT_URL = `${SITE}/assistance.html`;

export type PhoneAiState = 'available' | 'downloadable' | 'downloading' | 'unavailable';

/** Fonctions du téléphone écrites pour l'app : ios/App/App/PhoneAiPlugin.swift et android/…/PhoneAiPlugin.java. */
export const PhoneAi = registerPlugin<{
  /** État de l'IA intégrée au téléphone (Apple Intelligence ou Gemini Nano). */
  status(): Promise<{ state: PhoneAiState }>;
  /** Android : télécharge Gemini Nano. Se termine quand le modèle est prêt. */
  prepare(): Promise<void>;
  generate(o: { system: string; prompt: string }): Promise<{ text: string }>;
  /** Lit le texte d'une image sur le téléphone. `height` : hauteur de la ligne, pour repérer le titre. */
  readText(o: { image: string }): Promise<{ lines: { text: string; height: number }[] }>;
}>('PhoneAi');

/** Réglages propres à l'app des stores : bouton retour d'Android. */
export async function initNative() {
  if (!isNative || !isAndroid) return;
  const { App } = await import('@capacitor/app');
  await App.addListener('backButton', ({ canGoBack }) => {
    // Une fenêtre ouverte se ferme d'abord, comme dans toute app Android.
    if (document.querySelector('[role="dialog"]')) return void dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    if (canGoBack && location.hash !== '#/' && location.hash !== '') history.back();
    else void App.minimizeApp();
  });
}

/** Enregistre un fichier : téléchargement dans le navigateur, feuille de partage du téléphone dans l'app. */
export async function shareFile(filename: string, content: string) {
  const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
  const { uri } = await Filesystem.writeFile({ path: filename, data: content, directory: Directory.Cache, encoding: Encoding.UTF8 });
  try {
    await Share.share({ title: filename, files: [uri], dialogTitle: 'Enregistrer ou envoyer' });
  } catch (e) {
    if (!/cancel/i.test(String((e as Error)?.message))) throw e; // fermer la feuille de partage n'est pas une erreur
  }
}
