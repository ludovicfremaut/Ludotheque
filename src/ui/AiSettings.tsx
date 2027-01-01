import { useState } from 'react';
import { connectOwnAi, disconnectOwnAi, preparePhoneAi, useAi } from '../services/ai';
import { isAndroid, isNative } from '../services/native';
import { listModels, PROVIDERS, type Provider } from '../services/ownAi';
import { store, useStore } from '../services/store';
import { ask, toast } from './components';
import { Gobelin } from './Icon';

/** Réglages de l'IA : celle du téléphone, celle de l'utilisateur, ou aucune. */
export default function AiSettings() {
  const { engine, own, phone } = useAi();
  const consent = useStore((s) => s.settings.aiConsent);
  const [provider, setProvider] = useState<Provider>('mistral');
  const [key, setKey] = useState('');
  const [url, setUrl] = useState('');
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState('');
  const [busy, setBusy] = useState(false);
  const p = PROVIDERS[provider];

  const verify = async () => {
    setBusy(true);
    try {
      const list = await listModels({ provider, key: key.trim(), url });
      setModels(list);
      setModel(list[0]);
    } catch (e) {
      setModels([]);
      toast(e instanceof TypeError ? 'Service injoignable' : (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const connect = async () => {
    const ok = await ask(`Gobelune enverra directement à ${p.label} vos messages, la liste de vos jeux, les photos de boîtes que vous choisissez et le nom des jeux à compléter. Leur utilisation dépend des conditions de ce service, qui peut vous facturer selon votre compte.\n\nVotre clé reste sur cet appareil.`, { title: 'Brancher cette IA ?', ok: 'J’accepte', privacy: true });
    if (!ok) return;
    await connectOwnAi({ provider, key: key.trim(), model, url: provider === 'autre' ? url.trim() : undefined });
    setKey('');
    setModels([]);
    toast('Votre IA est branchée');
  };
  const reset = () => setModels([]);

  return (
    <section className="sheet">
      <div className="row between" style={{ flexWrap: 'nowrap', alignItems: 'end' }}>
        <h2>L’IA de Gobelune</h2>
        <Gobelin size={64} />
      </div>
      <p>
        {engine === 'own' && (
          <>
            Gobelune utilise <b>votre IA</b> : {PROVIDERS[own!.provider].label}, modèle {own!.model}.
          </>
        )}
        {engine === 'phone' && (
          <>
            Gobelune utilise <b>l’IA de votre téléphone</b> : gratuite, privée, et vos messages ne quittent pas l’appareil.
          </>
        )}
        {engine === 'server' && (consent ? 'Gobelune utilise l’IA gratuite de la version web.' : 'Gobelune répond sans IA. Vous pouvez activer l’IA gratuite de la version web.')}
        {engine === 'none' && 'Gobelune répond avec le moteur de l’app, sans IA. Vos messages ne quittent pas l’appareil.'}
      </p>

      {isNative && phone === 'downloadable' && (
        <button className="btn primary" style={{ width: 'fit-content' }} onClick={() => preparePhoneAi().catch(() => toast('Téléchargement impossible, réessayez en Wi-Fi'))}>
          Installer l’IA gratuite du téléphone
        </button>
      )}
      {isNative && phone === 'downloading' && <p className="faint">L’IA du téléphone se télécharge. Vous pouvez continuer à utiliser l’app.</p>}
      {isNative && phone === 'unavailable' && !own && (
        <p className="faint">{isAndroid ? 'L’IA gratuite intégrée existe sur les téléphones Android récents équipés de Gemini Nano.' : 'L’IA gratuite intégrée existe sur les iPhone compatibles, quand Apple Intelligence est activé dans les réglages de l’iPhone.'}</p>
      )}
      {engine === 'server' && (
        <label className="check">
          <input type="checkbox" checked={!!consent} onChange={(e) => store.updateSettings({ aiConsent: e.target.checked })} />
          <span>Autoriser l’envoi de mes messages, de la liste de mes jeux et des photos choisies à cette IA</span>
        </label>
      )}

      {own ? (
        <button className="btn" style={{ width: 'fit-content' }} onClick={async () => (await ask('Débrancher votre IA et effacer la clé de cet appareil ?', { ok: 'Débrancher' })) && (await disconnectOwnAi(), toast('Votre IA est débranchée'))}>
          Débrancher mon IA
        </button>
      ) : (
        <details>
          <summary>Brancher ma propre IA (facultatif)</summary>
          <form
            className="stack"
            style={{ marginTop: 14 }}
            onSubmit={(e) => {
              e.preventDefault();
              void (models.length ? connect() : verify());
            }}
          >
            <label className="field">
              Service
              <select className="select" value={provider} onChange={(e) => (setProvider(e.target.value as Provider), reset())}>
                {Object.entries(PROVIDERS).map(([id, x]) => (
                  <option key={id} value={id}>
                    {x.label}
                  </option>
                ))}
              </select>
            </label>
            {provider === 'autre' && (
              <label className="field">
                Adresse du service
                <input className="input" type="url" required placeholder="https://exemple.fr/v1" value={url} onChange={(e) => (setUrl(e.target.value), reset())} autoCapitalize="none" />
              </label>
            )}
            <label className="field">
              Clé API
              <input className="input" type="password" required autoComplete="off" value={key} onChange={(e) => (setKey(e.target.value), reset())} />
            </label>
            {/* iPhone : pas de lien vers un site où l'on peut acheter du crédit (règle 3.1.1 de l'App Store). */}
            {p.keys && (!isNative || isAndroid) && (
              <a href={p.keys} target="_blank" rel="noopener noreferrer">
                Obtenir une clé {p.label}
              </a>
            )}
            {models.length > 0 && (
              <label className="field">
                Modèle
                <select className="select" value={model} onChange={(e) => setModel(e.target.value)}>
                  {models.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </label>
            )}
            <button className="btn primary" type="submit" disabled={busy || !key.trim()}>
              {busy ? 'Vérification…' : models.length ? 'Brancher cette IA' : 'Vérifier la clé'}
            </button>
          </form>
        </details>
      )}
    </section>
  );
}
