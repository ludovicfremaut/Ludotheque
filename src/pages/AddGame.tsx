import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { findByEan, fromCatalog, importCsv, isDuplicate, isValidEan, matchCatalogByName, mergeFound, searchCatalog, type CatalogGame, type Game } from '../core';
import { fileToCover } from '../services/image';
import { enrichByName, identifyBox, lookupEanFull, lookupEanOnline, resolveLumoEndpoint, searchOnline, type EanHints, type OnlineHit } from '../services/lumoClient';
const scanner = () => import('../services/scanner');
import { catalog, store, useStore } from '../services/store';
import { ask, Cover, Segment, toast } from '../ui/components';
import GameForm, { emptyGame } from '../ui/GameForm';

type Mode = 'saisie' | 'scan' | 'photo' | 'csv';

type Resolved = { kind: 'catalog'; game: CatalogGame } | { kind: 'prefill'; game: Partial<Game>; from?: string } | { kind: 'unknown'; game: Partial<Game>; hints?: EanHints };

/**
 * Retrouve un jeu à partir de son code-barres :
 * catalogue intégré (hors ligne) → Lumo (Philibert, puis bases publiques) → base publique directe.
 * Le nom trouvé est rapproché du catalogue ; sinon Lumo complète la fiche (complexité, catégories…).
 */
async function resolveEan(code: string, endpoint: string, onStep: (s: string) => void): Promise<Resolved> {
  const ean = code.replace(/\D/g, '');
  const local = findByEan(catalog, ean);
  if (local) return { kind: 'catalog', game: { ...local, ean } };

  onStep('Recherche chez Philibert et dans les bases de codes-barres…');
  let found: (Partial<Game> & { name: string; source?: string }) | null = null;
  let hints: EanHints | undefined;
  if (endpoint) {
    try {
      const r = await lookupEanFull(endpoint, ean);
      found = r.game;
      if (r.suggestions?.length) hints = { publisher: r.publisher, suggestions: r.suggestions };
    } catch {
      /* Lumo injoignable : on tente la base publique directement */
    }
  }
  if (!found) {
    const online = await (await scanner()).lookupEan(ean);
    if (online) found = { name: online.title, publisher: online.brand, image: online.image, source: 'upcitemdb' };
  }
  if (!found?.name) return { kind: 'unknown', game: { ean }, hints };

  const shop: Partial<Game> = { ...found, ean };
  delete (shop as { url?: string }).url;
  delete (shop as { source?: string }).source;
  const known = matchCatalogByName(catalog, found.name);
  if (known) return { kind: 'catalog', game: { ...known, ean, image: known.image ?? found.image } };

  let ai: Record<string, unknown> = {};
  if (endpoint) {
    onStep(`« ${found.name} » trouvé, Lumo complète la fiche…`);
    try {
      const g = await enrichByName(endpoint, found.name, found.publisher);
      if ((g.confidence ?? 0) >= 0.5) ai = g as Record<string, unknown>;
    } catch {
      /* quota ou réseau : on garde les données de la boutique */
    }
  }
  const from = found.source === 'philibert' ? 'Philibert' : 'une base de codes-barres';
  return { kind: 'prefill', game: mergeFound(shop, ai), from };
}

export default function AddGame() {
  const [mode, setMode] = useState<Mode>('saisie');
  const [draft, setDraft] = useState<Game | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [hints, setHints] = useState<EanHints | undefined>();
  const games = useStore((s) => s.games);
  const endpoint = resolveLumoEndpoint(useStore((s) => s.settings.lumoEndpoint));
  const nav = useNavigate();

  const prefill = (g: Partial<Game>, h?: EanHints) => {
    setHints(h);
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
      {mode === 'saisie' && <ManualAdd key={formKey} draft={draft} hints={hints} endpoint={endpoint} onPick={(c) => save(fromCatalog({ ...c, ean: draft?.ean ?? c.ean }))} onSave={save} onPrefill={prefill} />}
      {mode === 'scan' && <ScanAdd endpoint={endpoint} onFound={(c) => save(fromCatalog(c))} onPrefill={prefill} />}
      {mode === 'photo' && <PhotoAdd endpoint={endpoint} onFound={(c) => save(fromCatalog(c))} onPrefill={prefill} />}
      {mode === 'csv' && <CsvAdd />}
    </div>
  );
}

/** Fiche complète d'un jeu choisi dans la recherche en ligne : catalogue, sinon boutique + IA. */
async function resolveOnline(hit: OnlineHit, endpoint: string, keepEan?: string): Promise<Resolved> {
  const known = matchCatalogByName(catalog, hit.name);
  if (known) return { kind: 'catalog', game: { ...known, ean: keepEan ?? hit.ean ?? known.ean, image: known.image ?? hit.image } };
  const shop: Partial<Game> = { ...hit, ean: keepEan ?? hit.ean };
  delete (shop as { url?: string }).url;
  delete (shop as { source?: string }).source;
  const [sheet, ai] = await Promise.all([
    hit.ean ? lookupEanOnline(endpoint, hit.ean).catch(() => null) : Promise.resolve(null),
    enrichByName(endpoint, hit.name, hit.publisher).catch(() => ({}) as Record<string, unknown>),
  ]);
  if (sheet?.publisher) shop.publisher = sheet.publisher;
  const sure = ((ai as { confidence?: number }).confidence ?? 0) >= 0.5;
  return { kind: 'prefill', game: mergeFound(shop, sure ? (ai as Record<string, unknown>) : {}), from: hit.source === 'bgg' ? 'BoardGameGeek' : 'Philibert' };
}

function CatalogSearch({ onPick, endpoint, onOnline }: { onPick: (c: CatalogGame) => void; endpoint: string; onOnline: (h: OnlineHit) => void }) {
  const [q, setQ] = useState('');
  const [online, setOnline] = useState<OnlineHit[]>([]);
  const [searching, setSearching] = useState(false);
  const results = searchCatalog(catalog, q, 6);

  // Recherche en ligne (Philibert, puis BoardGameGeek) dès 2 lettres, après une courte pause de frappe.
  useEffect(() => {
    const term = q.trim();
    setOnline([]);
    if (!endpoint || term.length < 2) return setSearching(false);
    const ctrl = new AbortController();
    setSearching(true);
    const t = setTimeout(() => {
      searchOnline(endpoint, term, ctrl.signal)
        .then((items) => setOnline(items.filter((h) => !results.some((r) => matchCatalogByName([r], h.name)))))
        .catch(() => setOnline([]))
        .finally(() => !ctrl.signal.aborted && setSearching(false));
    }, 350);
    return () => (clearTimeout(t), ctrl.abort());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, endpoint]);

  const showList = results.length > 0 || online.length > 0 || (searching && q.trim().length >= 2);
  return (
    <div className="search" style={{ position: 'relative' }}>
      <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tapez un nom : Colt Express, Dixit, Skyjo…" aria-label="Rechercher un jeu" />
      {showList && (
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
          {online.map((h) => (
            <button key={h.url ?? h.name} onClick={() => (onOnline(h), setQ(''))}>
              <span className="row" style={{ flexWrap: 'nowrap' }}>
                <span style={{ width: 36, flex: 'none' }}>
                  <Cover game={{ ...h, id: h.url ?? h.name } as Game} />
                </span>
                <span>
                  <b>{h.name}</b>{' '}
                  <span className="faint">
                    {h.minPlayers ? `${h.minPlayers}–${h.maxPlayers} j. · ` : ''}
                    {h.source === 'bgg' ? 'BoardGameGeek' : 'Philibert'}
                  </span>
                </span>
              </span>
              <span className="tag">Choisir</span>
            </button>
          ))}
          {searching && <p className="faint" style={{ padding: '8px 12px' }}>Recherche chez Philibert…</p>}
        </div>
      )}
    </div>
  );
}

function ManualAdd({ draft, hints, endpoint, onPick, onSave, onPrefill }: { draft: Game | null; hints?: EanHints; endpoint: string; onPick: (c: CatalogGame) => void; onSave: (g: Game) => void; onPrefill: (g: Partial<Game>) => void }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const unknownCode = !!draft?.ean && !draft.name;

  const pickOnline = async (h: OnlineHit) => {
    setBusy(true);
    toast(`« ${h.name} » : préparation de la fiche…`);
    try {
      const r = await resolveOnline(h, endpoint, draft?.ean || undefined);
      if (r.kind === 'catalog') return onPick(r.game as CatalogGame);
      onPrefill({ ...r.game, id: '' });
    } finally {
      setBusy(false);
    }
  };

  /** Pré-remplit la fiche à partir du nom : catalogue intégré, sinon Lumo (IA gratuite). */
  const fill = async () => {
    const n = name.trim();
    if (!n) return;
    const known = matchCatalogByName(catalog, n);
    if (known) return onPrefill({ ...known, id: '', ean: draft?.ean ?? known.ean });
    if (!endpoint) return onPrefill({ ean: draft?.ean, name: n });
    setBusy(true);
    try {
      const g = await enrichByName(endpoint, n);
      if ((g.confidence ?? 0) < 0.5) toast('Lumo ne connaît pas ce jeu avec certitude : complétez la fiche');
      onPrefill({ ...mergeFound({ name: (g.confidence ?? 0) >= 0.5 ? undefined : n, ean: draft?.ean }, (g.confidence ?? 0) >= 0.5 ? (g as Record<string, unknown>) : {}), id: '' });
    } catch (e) {
      toast((e as Error).message);
      onPrefill({ ean: draft?.ean, name: n });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid-2" style={{ alignItems: 'start' }}>
      <section className="glass card stack">
        {unknownCode && (
          <p>
            <b>Code {draft!.ean} inconnu des boutiques.</b>{' '}
            <span className="faint">
              {hints?.publisher ? `C’est un code de l’éditeur ${hints.publisher} : choisissez votre jeu ci-dessous, ou tapez son nom.` : 'Tapez le nom du jeu : la fiche se remplit toute seule.'} Le code-barres sera enregistré sur la fiche.
            </span>
          </p>
        )}
        {!unknownCode && !!hints?.suggestions.length && hints.title && <p><b>{hints.title}</b></p>}
        {!!hints?.suggestions.length && (unknownCode || hints.title) && (
          <div className="glass suggest-list" style={{ position: 'static' }}>
            {hints.suggestions.map((h) => (
              <button key={h.url ?? h.name} disabled={busy} onClick={() => void pickOnline(h)}>
                <span className="row" style={{ flexWrap: 'nowrap' }}>
                  <span style={{ width: 36, flex: 'none' }}>
                    <Cover game={{ ...h, id: h.url ?? h.name } as Game} />
                  </span>
                  <b>{h.name}</b>
                </span>
                <span className="tag teal">C’est celui-ci</span>
              </button>
            ))}
          </div>
        )}
        <h3>⚡ Ajout express</h3>
        <p className="faint">Tapez un nom : je cherche dans le catalogue intégré, chez Philibert et sur BoardGameGeek, puis la fiche se remplit toute seule.</p>
        <CatalogSearch onPick={onPick} endpoint={endpoint} onOnline={(h) => void pickOnline(h)} />
        {busy && <p className="faint">Lumo prépare la fiche…</p>}
        <h3>✨ Jeu absent du catalogue ?</h3>
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            void fill();
          }}
        >
          <input className="input grow" value={name} onChange={(e) => setName(e.target.value)} placeholder="Nom du jeu, ex. Room 25" aria-label="Nom du jeu à pré-remplir" style={{ width: 'auto' }} />
          <button className="btn primary" type="submit" disabled={busy || !name.trim()}>
            {busy ? 'Lumo cherche…' : 'Pré-remplir'}
          </button>
        </form>
        <p className="faint">{endpoint ? 'Lumo remplit joueurs, durée, âge, complexité et catégories : vérifiez avant d’enregistrer.' : 'Activez Lumo dans les Réglages pour remplir la fiche automatiquement.'}</p>
      </section>
      <section className="glass card stack">
        <h3>{draft?.name ? `Compléter « ${draft.name} »` : 'Saisie libre'}</h3>
        <GameForm initial={draft ?? emptyGame()} onSubmit={onSave} submitLabel="Ajouter à ma ludothèque" />
      </section>
    </div>
  );
}

function ScanAdd({ endpoint, onFound, onPrefill }: { endpoint: string; onFound: (c: CatalogGame) => void; onPrefill: (g: Partial<Game>, h?: EanHints) => void }) {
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
    const r = await resolveEan(ean, endpoint, setStatus);
    setStatus('');
    if (r.kind === 'catalog') return onFound(r.game as CatalogGame);
    if (r.kind === 'prefill') {
      toast(`Trouvé sur ${r.from} : vérifiez la fiche`);
      return onPrefill(r.game);
    }
    toast(r.hints?.publisher ? `Code de l’éditeur ${r.hints.publisher} : choisissez votre jeu` : 'Code introuvable : tapez le nom du jeu');
    onPrefill(r.game, r.hints);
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
        <p className="faint">Le code est cherché dans le catalogue intégré, puis chez Philibert et dans les bases publiques de codes-barres. S’il reste introuvable, il suffit de taper le nom du jeu.</p>
      </section>
    </div>
  );
}

function PhotoAdd({ endpoint, onFound, onPrefill }: { endpoint: string; onFound: (c: CatalogGame) => void; onPrefill: (g: Partial<Game>, h?: EanHints) => void }) {
  const [image, setImage] = useState<string>('');
  const [busy, setBusy] = useState('');
  const input = useRef<HTMLInputElement>(null);

  const onFile = async (f: File) => {
    const cover = await fileToCover(f, 900);
    setImage(cover);
    setBusy('Recherche d’un code-barres sur la photo…');
    const code = await (await scanner()).scanImage(cover);
    if (code) {
      const r = await resolveEan(code, endpoint, setBusy);
      setBusy('');
      if (r.kind === 'catalog') return onFound(r.game as CatalogGame);
      if (r.kind === 'prefill') toast(`Trouvé sur ${r.from} : vérifiez la fiche`);
      return onPrefill({ ...r.game, image: r.game.image ?? (await fileToCover(f)) }, r.kind === 'unknown' ? r.hints : undefined);
    }
    if (!endpoint) {
      setBusy('');
      return toast('Aucun code-barres lisible, et Lumo IA n’est pas branché (Réglages → Lumo IA).');
    }
    setBusy('Lumo observe la boîte…');
    try {
      const g = await identifyBox(endpoint, await fileToCover(f, 1280, 0.85));
      setBusy('');
      if (!g.name) {
        toast('Lumo n’a pas reconnu la boîte. Reprenez-la de face, titre bien lisible, ou tapez son nom.');
        return onPrefill({ image: await fileToCover(f) });
      }
      const { candidates, exact, ...found } = g;
      if (!exact) {
        // Pas de certitude : on ne choisit pas à la place de l'utilisateur (base, édition et extension sont différentes).
        const photo = await fileToCover(f);
        if (candidates?.length)
          return onPrefill({ image: photo }, { suggestions: candidates, title: `Lumo hésite (il a lu « ${g.name} »). Choisissez le jeu exact ci-dessous, ou tapez son nom.` });
        toast(`Lumo pense à « ${g.name} », sans certitude : vérifiez le nom`);
        return onPrefill({ ...found, image: photo });
      }
      const hit = matchCatalogByName(catalog, g.name);
      if (hit) return onFound({ ...hit, ean: hit.ean ?? g.ean, image: g.image ?? hit.image ?? (await fileToCover(f)) });
      toast(`« ${g.name} » reconnu : vérifiez la fiche`);
      return onPrefill({ ...found, image: g.image || (await fileToCover(f)) });
    } catch (e) {
      toast((e as Error).message);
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
