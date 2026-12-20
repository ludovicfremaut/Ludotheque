import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { findByEan, fromCatalog, importCsv, isDuplicate, isValidEan, searchCatalog, type CatalogGame, type Game } from '../core';
import { fileToCover } from '../services/image';
import { identifyBox, resolveLumoEndpoint } from '../services/lumoClient';
const scanner = () => import('../services/scanner');
import { catalog, store, useStore } from '../services/store';
import { ask, Cover, Segment, toast } from '../ui/components';
import GameForm, { emptyGame } from '../ui/GameForm';

type Mode = 'saisie' | 'scan' | 'photo' | 'csv';

export default function AddGame() {
  const [mode, setMode] = useState<Mode>('saisie');
  const [draft, setDraft] = useState<Game | null>(null);
  const [formKey, setFormKey] = useState(0);
  const games = useStore((s) => s.games);
  const nav = useNavigate();

  const prefill = (g: Partial<Game>) => {
    setDraft(emptyGame(g));
    setFormKey((k) => k + 1);
    setMode('saisie');
  };
  const save = async (g: Game) => {
    if (isDuplicate(games.filter((x) => x.id !== g.id), g) && !(await ask(`« ${g.name} » semble déjà dans votre ludothèque. L’ajouter quand même ?`))) return;
    store.upsertGame(g);
    toast(`« ${g.name} » ajouté ✨`);
    nav(`/jeu/${g.id}`);
  };

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div>
        <span className="eyebrow">Ajouter</span>
        <h1>Un nouveau jeu sur l’étagère</h1>
      </div>
      <Segment<Mode>
        value={mode}
        onChange={setMode}
        options={[
          { value: 'saisie', label: '⌨️ Saisie' },
          { value: 'scan', label: '▥ Code-barres' },
          { value: 'photo', label: '📷 Photo' },
          { value: 'csv', label: '📄 Import CSV' },
        ]}
      />
      {mode === 'saisie' && <ManualAdd key={formKey} draft={draft} onPick={(c) => save(fromCatalog(c))} onSave={save} />}
      {mode === 'scan' && <ScanAdd onFound={(c) => save(fromCatalog(c))} onUnknown={prefill} />}
      {mode === 'photo' && <PhotoAdd onFound={(c) => save(fromCatalog(c))} onPrefill={prefill} />}
      {mode === 'csv' && <CsvAdd />}
    </div>
  );
}

function CatalogSearch({ onPick }: { onPick: (c: CatalogGame) => void }) {
  const [q, setQ] = useState('');
  const results = searchCatalog(catalog, q, 6);
  return (
    <div className="search" style={{ position: 'relative' }}>
      <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tapez un nom : Azul, Dixit, Wingspan…" aria-label="Rechercher dans le catalogue" />
      {results.length > 0 && (
        <div className="glass suggest-list">
          {results.map((r) => (
            <button key={r.id} onClick={() => (onPick(r), setQ(''))}>
              <span className="row" style={{ flexWrap: 'nowrap' }}>
                <span style={{ width: 36, flex: 'none' }}>
                  <Cover game={r} />
                </span>
                <span>
                  <b>{r.name}</b> <span className="faint">{r.year}</span>
                </span>
              </span>
              <span className="tag teal">Ajouter</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ManualAdd({ draft, onPick, onSave }: { draft: Game | null; onPick: (c: CatalogGame) => void; onSave: (g: Game) => void }) {
  return (
    <div className="grid-2" style={{ alignItems: 'start' }}>
      <section className="glass card stack">
        <h3>⚡ Ajout express</h3>
        <p className="faint">Cherchez dans le catalogue intégré : fiche complète (joueurs, durée, complexité, catégories) en un clic.</p>
        <CatalogSearch onPick={onPick} />
      </section>
      <section className="glass card stack">
        <h3>{draft?.name ? `Compléter « ${draft.name} »` : 'Saisie libre'}</h3>
        <GameForm initial={draft ?? emptyGame()} onSubmit={onSave} submitLabel="Ajouter à ma ludothèque" />
      </section>
    </div>
  );
}

function ScanAdd({ onFound, onUnknown }: { onFound: (c: CatalogGame) => void; onUnknown: (g: Partial<Game>) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [active, setActive] = useState(false);
  const [status, setStatus] = useState('');
  const [manual, setManual] = useState('');
  const stopRef = useRef<() => void>(undefined);

  const handle = async (code: string) => {
    stopRef.current?.();
    setActive(false);
    const ean = code.replace(/\D/g, '');
    setStatus(`Code ${ean} détecté…`);
    const hit = findByEan(catalog, ean);
    if (hit) return onFound(hit);
    setStatus('Recherche en ligne…');
    const online = await (await scanner()).lookupEan(ean);
    if (online) {
      toast('Trouvé en ligne : vérifiez la fiche');
      return onUnknown({ name: online.title, publisher: online.brand, image: online.image, ean });
    }
    toast('Code inconnu : complétez la fiche');
    onUnknown({ ean });
  };

  useEffect(() => () => stopRef.current?.(), []);

  const start = async () => {
    if (!navigator.mediaDevices?.getUserMedia) return setStatus('Caméra indisponible sur cet appareil. Saisissez le code ci-dessous.');
    try {
      setActive(true);
      setStatus('Visez le code-barres au dos de la boîte');
      stopRef.current = await (await scanner()).startScan(video.current!, handle);
    } catch {
      setActive(false);
      setStatus('Accès caméra refusé. Autorisez-le ou saisissez le code.');
    }
  };

  return (
    <div className="grid-2" style={{ alignItems: 'start' }}>
      <section className="glass card stack">
        <h3>Scanner le code-barres</h3>
        <div className="video-box" style={{ display: active ? 'block' : 'none' }}>
          <video ref={video} playsInline muted />
        </div>
        {!active && (
          <button className="btn primary big" onClick={start}>
            ▥ Ouvrir la caméra
          </button>
        )}
        {active && (
          <button className="btn" onClick={() => (stopRef.current?.(), setActive(false))}>
            Arrêter
          </button>
        )}
        {status && <p className="faint">{status}</p>}
      </section>
      <section className="glass card stack">
        <h3>Ou tapez le code EAN</h3>
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            if (!isValidEan(manual)) return toast('Ce code ne semble pas valide (13 chiffres)');
            void handle(manual);
          }}
        >
          <input className="input grow" inputMode="numeric" value={manual} onChange={(e) => setManual(e.target.value)} placeholder="3558380045748" style={{ width: 'auto' }} />
          <button className="btn primary" type="submit">
            Chercher
          </button>
        </form>
        <p className="faint">Le code est d’abord cherché dans le catalogue intégré (hors ligne), puis dans une base publique de codes-barres.</p>
      </section>
    </div>
  );
}

function PhotoAdd({ onFound, onPrefill }: { onFound: (c: CatalogGame) => void; onPrefill: (g: Partial<Game>) => void }) {
  const endpoint = resolveLumoEndpoint(useStore((s) => s.settings.lumoEndpoint));
  const [image, setImage] = useState<string>('');
  const [busy, setBusy] = useState('');
  const input = useRef<HTMLInputElement>(null);

  const onFile = async (f: File) => {
    const cover = await fileToCover(f, 900);
    setImage(cover);
    setBusy('Recherche d’un code-barres sur la photo…');
    const code = await (await scanner()).scanImage(cover);
    if (code) {
      const hit = findByEan(catalog, code);
      setBusy('');
      if (hit) return onFound(hit);
      return onPrefill({ ean: code, image: await fileToCover(f) });
    }
    if (endpoint) {
      setBusy('Lumo observe la boîte…');
      try {
        const g = await identifyBox(endpoint, cover);
        setBusy('');
        const hit = g.name ? searchCatalog(catalog, g.name, 1)[0] : undefined;
        if (hit && (g.confidence ?? 0) > 0.6) return onFound({ ...hit, image: hit.image ?? (await fileToCover(f)) });
        return onPrefill({ ...g, image: await fileToCover(f) });
      } catch (e) {
        toast((e as Error).message);
      }
    }
    setBusy('');
  };

  return (
    <div className="grid-2" style={{ alignItems: 'start' }}>
      <section className="glass card stack">
        <h3>Photo de la boîte</h3>
        <div
          className="drop"
          onClick={() => input.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files[0];
            if (f) void onFile(f);
          }}
        >
          {image ? <img src={image} alt="Aperçu" style={{ maxHeight: 260, margin: '0 auto', borderRadius: 14 }} /> : <p>📷 Prendre une photo ou déposer une image</p>}
        </div>
        <input ref={input} type="file" accept="image/*" capture="environment" hidden onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
        {busy && (
          <p className="faint">
            <span className="typing">
              <span />
              <span />
              <span />
            </span>{' '}
            {busy}
          </p>
        )}
      </section>
      <section className="glass card stack">
        <h3>Comment ça marche</h3>
        <p className="faint">1. Si le dos de la boîte est visible, le code-barres est lu directement sur la photo.</p>
        <p className="faint">2. Sinon, Lumo (IA) reconnaît le jeu sur la face avant et pré-remplit la fiche{endpoint ? '.' : ' : activez-le dans les Réglages.'}</p>
        <p className="faint">3. La photo devient la jaquette du jeu, stockée sur votre appareil.</p>
        {image && !busy && (
          <button className="btn" onClick={() => onPrefill({ image })}>
            Utiliser la photo et compléter à la main
          </button>
        )}
      </section>
    </div>
  );
}

function CsvAdd() {
  const games = useStore((s) => s.games);
  const [preview, setPreview] = useState<ReturnType<typeof importCsv> | null>(null);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const nav = useNavigate();

  const read = async (f: File) => {
    const text = await f.text();
    const res = importCsv(text);
    // enrichit avec le catalogue (images, EAN, descriptions) quand le nom correspond
    res.games = res.games.map((g) => {
      const c = searchCatalog(catalog, g.name, 1)[0];
      return c && c.name.toLowerCase() === g.name.toLowerCase() ? { ...c, ...Object.fromEntries(Object.entries(g).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length))), id: g.id } as Game : g;
    });
    setPreview(res);
  };
  const fresh = preview?.games.filter((g) => !isDuplicate(games, g)) ?? [];

  return (
    <section className="glass card stack">
      <h3>Importer un fichier CSV</h3>
      <p className="faint">Compatible avec les exports Myludo et BoardGameGeek, ou n’importe quel tableur (colonnes Nom, Joueurs, Durée, Âge…). Séparateur virgule ou point-virgule détecté automatiquement.</p>
      <div
        className={`drop ${over ? 'over' : ''}`}
        onClick={() => input.current?.click()}
        onDragOver={(e) => (e.preventDefault(), setOver(true))}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const f = e.dataTransfer.files[0];
          if (f) void read(f);
        }}
      >
        📄 Déposer un fichier .csv ou cliquer pour choisir
      </div>
      <input ref={input} type="file" accept=".csv,text/csv,.txt" hidden onChange={(e) => e.target.files?.[0] && read(e.target.files[0])} />
      {preview && (
        <div className="stack">
          <p>
            <b>{preview.games.length}</b> jeux lus, <b>{fresh.length}</b> nouveaux
            {preview.skipped ? `, ${preview.skipped} lignes ignorées` : ''}. Colonnes reconnues : <span className="faint">{preview.mapped.join(', ')}</span>
          </p>
          <div className="hscroll">
            {fresh.slice(0, 20).map((g) => (
              <div key={g.id} className="stack" style={{ gap: 6 }}>
                <Cover game={g} />
                <span className="faint">{g.name}</span>
              </div>
            ))}
          </div>
          <button
            className="btn primary big"
            disabled={!fresh.length}
            onClick={() => {
              store.addGames(fresh);
              toast(`${fresh.length} jeux importés 🎉`);
              nav('/collection');
            }}
          >
            Importer {fresh.length} jeux
          </button>
        </div>
      )}
    </section>
  );
}
