import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { decodeCsv, findByEan, fromCatalog, importCsv, isDuplicate, isValidEan, matchCatalogByName, mergeFound, searchCatalog, slugify, uid, type CatalogGame, type Game } from '../core';
import { fileToCover } from '../services/image';
import { canIdentify, enrich, identify, useAi } from '../services/ai';
import { LUMO_ENDPOINT, lookupEanFull, lookupEanOnline, searchOnline, type EanHints, type OnlineHit } from '../services/lumoClient';
const scanner = () => import('../services/scanner');
import { catalog, store, useStore } from '../services/store';
import { ask, Cover, Segment, toast } from '../ui/components';
import GameForm, { emptyGame } from '../ui/GameForm';
import { Shelf } from '../ui/paging';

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
      hints = { publisher: r.suggestions?.length ? r.publisher : undefined, suggestions: r.suggestions ?? [], tried: r.tried };
    } catch {
      hints = { suggestions: [], tried: [{ source: 'lumo', status: 'down' }] };
      /* Lumo injoignable : on tente la base publique directement */
    }
  }
  // Base publique interrogée directement seulement si Lumo n'a pas pu le faire.
  if (!found && (!endpoint || hints?.tried?.[0]?.source === 'lumo')) {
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
    onStep(`« ${found.name} » trouvé, je complète la fiche…`);
    try {
      const g = await enrich(found.name, found.publisher);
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
  const endpoint = LUMO_ENDPOINT;
  const nav = useNavigate();

  const prefill = (g: Partial<Game>, h?: EanHints) => {
    setHints(h);
    setDraft(emptyGame(g));
    setFormKey((k) => k + 1);
    setMode('saisie');
  };
  const save = async (g: Game) => {
    const same = games.filter((x) => x.status !== 'sold' && isDuplicate([x], g));
    const wished = same.find((x) => x.status !== 'owned');
    if (g.status === 'owned' && wished && same.every((x) => x.status !== 'owned')) {
      // Déjà dans les envies : on le fait passer sur l'étagère au lieu de créer un doublon.
      const filled = Object.fromEntries(Object.entries(g).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length)));
      store.upsertGame({ ...wished, ...filled, id: wished.id, favorite: wished.favorite || g.favorite });
      toast(`« ${g.name} » passe de vos envies à l’étagère ✨`);
      return nav(`/jeu/${wished.id}`);
    }
    if (same.length && !(await ask(`« ${g.name} » semble déjà dans votre ludothèque. L’ajouter quand même ?`))) return;
    // Un identifiant déjà pris écraserait la fiche existante (note, favori, notes personnelles).
    if (games.some((x) => x.id === g.id)) g = { ...g, id: `${slugify(g.name)}-${uid().slice(0, 4)}` };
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
    enrich(hit.name, hit.publisher).catch(() => ({}) as Record<string, unknown>),
  ]);
  if (sheet?.publisher) shop.publisher = sheet.publisher;
  const sure = ((ai as { confidence?: number }).confidence ?? 0) >= 0.5;
  return { kind: 'prefill', game: mergeFound(shop, sure ? (ai as Record<string, unknown>) : {}), from: hit.source === 'bgg' ? 'BoardGameGeek' : 'Philibert' };
}

const SOURCE_LABEL: Record<string, string> = { philibert: 'Philibert', upcitemdb: 'UPCitemdb', openproductsfacts: 'Open Products Facts', lumo: 'Serveur Lumo' };
const STATUS_LABEL = { found: 'trouvé', absent: 'absent', down: 'indisponible' } as const;

/** Explique un code-barres non trouvé : ce que chaque source a répondu. */
export function EanDiagnostic({ ean, tried }: { ean: string; tried?: EanHints['tried'] }) {
  // UPCitemdb (base américaine, quota d'essai) est souvent saturé : seule une panne d'une source principale change le conseil.
  const down = tried?.some((t) => t.status === 'down' && t.source !== 'upcitemdb');
  return (
    <div className="stack" style={{ gap: 4 }}>
      <p className="faint" style={{ margin: 0 }}>
        ✓ Code <b>{ean}</b> valide (clé de contrôle correcte). Catalogue intégré : absent
        {tried?.map((t) => ` · ${SOURCE_LABEL[t.source] ?? t.source} : ${STATUS_LABEL[t.status]}`).join('')}.
      </p>
      <p className="faint" style={{ margin: 0 }}>
        {down
          ? 'Une source n’a pas répondu : réessayez dans quelques minutes, ou cherchez le jeu par son nom.'
          : 'Ce code n’est référencé nulle part en ligne (édition récente, exclusive ou étrangère) : cherchez le jeu par son nom, le code sera gardé sur la fiche.'}
      </p>
    </div>
  );
}

function CatalogSearch({ onPick, endpoint, onOnline }: { onPick: (c: CatalogGame) => void; endpoint: string; onOnline: (h: OnlineHit) => void }) {
  const [q, setQ] = useState('');
  const [online, setOnline] = useState<OnlineHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [outcome, setOutcome] = useState<'' | 'empty' | 'error'>('');
  const results = searchCatalog(catalog, q, 6);

  // Recherche en ligne (Philibert, puis BoardGameGeek) dès 2 lettres, après une courte pause de frappe.
  useEffect(() => {
    const term = q.trim();
    setOnline([]);
    setOutcome('');
    if (!endpoint || term.length < 2) return setSearching(false);
    const ctrl = new AbortController();
    setSearching(true);
    const t = setTimeout(() => {
      searchOnline(endpoint, term, ctrl.signal)
        .then((items) => {
          setOnline(items.filter((h) => !results.some((r) => matchCatalogByName([r], h.name))));
          setOutcome(items.length ? '' : 'empty');
        })
        .catch(() => !ctrl.signal.aborted && (setOnline([]), setOutcome('error')))
        .finally(() => !ctrl.signal.aborted && setSearching(false));
    }, 250);
    return () => (clearTimeout(t), ctrl.abort());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, endpoint]);

  const showList = results.length > 0 || online.length > 0 || (q.trim().length >= 2 && (searching || !!outcome));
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
          {!searching && outcome === 'empty' && !results.length && (
            <p className="faint" style={{ padding: '8px 12px' }}>Aucun jeu « {q.trim()} » chez Philibert ni sur BoardGameGeek. Essayez un seul mot du titre, ou son nom anglais.</p>
          )}
          {!searching && outcome === 'error' && <p className="faint" style={{ padding: '8px 12px' }}>Recherche en ligne indisponible (réseau ou serveur) : réessayez dans un instant.</p>}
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
  const { engine } = useAi();
  const smart = engine === 'own' || engine === 'server';
  const fill = async () => {
    const n = name.trim();
    if (!n) return;
    const known = matchCatalogByName(catalog, n);
    if (known) return onPrefill({ ...known, id: '', ean: draft?.ean ?? known.ean });
    if (!smart) return onPrefill({ ean: draft?.ean, name: n });
    setBusy(true);
    try {
      const g = await enrich(n);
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
        {unknownCode && <EanDiagnostic ean={draft!.ean!} tried={hints?.tried} />}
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
            {busy ? 'Lumo cherche…' : smart ? 'Pré-remplir' : 'Créer la fiche'}
          </button>
        </form>
        <p className="faint">{smart ? 'Lumo remplit joueurs, durée, âge, complexité et catégories : vérifiez avant d’enregistrer.' : 'Le nom est repris dans la fiche, à compléter à la main.'}</p>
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
  const [tip, setTip] = useState('');
  const stopRef = useRef<() => void>(undefined);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const clearTimers = () => (timers.current.forEach(clearTimeout), (timers.current = []));
  const stop = () => {
    clearTimers();
    setTip('');
    stopRef.current?.();
    stopRef.current = undefined;
    setActive(false);
  };

  const handle = async (code: string) => {
    stop();
    const ean = code.replace(/\D/g, '');
    navigator.vibrate?.(60);
    setStatus(`✓ Code ${ean} lu. Recherche dans le catalogue…`);
    const r = await resolveEan(ean, endpoint, setStatus);
    if (!mounted.current) return;
    setStatus('');
    if (r.kind === 'catalog') return onFound(r.game as CatalogGame);
    if (r.kind === 'prefill') {
      toast(`Trouvé sur ${r.from} : vérifiez la fiche`);
      return onPrefill(r.game);
    }
    toast(r.hints?.publisher ? `Code de l’éditeur ${r.hints.publisher} : choisissez votre jeu` : 'Code introuvable : tapez le nom du jeu');
    onPrefill(r.game, r.hints);
  };

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimers();
      stopRef.current?.();
    };
  }, []);

  const start = async () => {
    if (!navigator.mediaDevices?.getUserMedia) return setStatus('Caméra indisponible sur cet appareil. Saisissez le code ci-dessous.');
    try {
      setActive(true);
      setTip('');
      setStatus('Ouverture de la caméra…');
      let lastMisread = 0;
      const halt = await (await scanner()).startScan(video.current!, handle, () => {
        // Code aperçu mais flou : on le dit, sans inonder l'écran.
        if (Date.now() - lastMisread < 2500) return;
        lastMisread = Date.now();
        setTip('Code aperçu mais flou : tenez la boîte immobile, à 15–20 cm, sans reflet sur les barres.');
      });
      stopRef.current = halt;
      if (!mounted.current) return halt(); // écran quitté pendant la demande d'autorisation
      setStatus('Caméra active : placez le code-barres dans le cadre, bien à plat.');
      timers.current.push(
        setTimeout(() => setTip((t) => t || 'Toujours rien : rapprochez ou éloignez un peu la boîte, et éclairez-la (le flash du téléphone aide).'), 8000),
        setTimeout(() => setTip('La caméra n’arrive pas à lire ce code. Tapez les chiffres imprimés sous les barres, à droite : c’est aussi fiable.'), 20000),
      );
    } catch (e) {
      stop();
      const name = (e as { name?: string })?.name;
      setStatus(
        name === 'NotAllowedError'
          ? 'Accès à la caméra refusé : autorisez-le dans les réglages du téléphone, ou tapez le code ci-dessous.'
          : name === 'NotFoundError'
            ? 'Aucune caméra trouvée sur cet appareil : tapez le code ci-dessous.'
            : 'La caméra n’a pas pu démarrer (déjà utilisée par une autre app ?). Réessayez ou tapez le code ci-dessous.',
      );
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
          <button className="btn" onClick={() => (stop(), setStatus(''))}>
            Arrêter
          </button>
        )}
        {status && <p className="faint">{status}</p>}
        {tip && <p style={{ margin: 0 }}>💡 {tip}</p>}
      </section>
      <section className="glass card stack">
        <h3>Ou tapez le code EAN</h3>
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            const d = manual.replace(/\D/g, '');
            if (![8, 12, 13].includes(d.length)) return toast(`Il faut 13 chiffres (vous en avez tapé ${d.length})`);
            if (!isValidEan(d)) return toast('Un chiffre semble faux : le dernier chiffre (clé de contrôle) ne correspond pas. Vérifiez la saisie.');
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
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);

  const onFile = async (f: File) => {
    let cover: string;
    try {
      cover = await fileToCover(f, 900);
    } catch {
      return toast('Image illisible : essayez une photo JPEG ou PNG');
    }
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
    if (!canIdentify()) {
      setBusy('');
      return toast('Aucun code-barres lisible sur cette photo : tapez le nom du jeu');
    }
    setBusy('Lumo observe la boîte…');
    try {
      const g = await identify(await fileToCover(f, 1280, 0.85));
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
          return onPrefill({ image: photo }, { suggestions: candidates, title: `Sur la boîte, j’ai lu « ${g.name} ». Choisissez le jeu exact ci-dessous, ou tapez son nom.` });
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
  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = ''; // permet de reprendre la même image
    if (f) void onFile(f);
  };

  return (
    <div className="grid-2" style={{ alignItems: 'start' }}>
      <section className="glass card stack">
        <h3>Photo de la boîte</h3>
        <div
          className="drop"
          onClick={() => !busy && gallery.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files[0];
            if (f) void onFile(f);
          }}
        >
          {image ? <img src={image} alt="Aperçu" style={{ maxHeight: 260, margin: '0 auto', borderRadius: 14 }} /> : <p>🖼️ Choisir ou déposer une image de la boîte</p>}
        </div>
        <div className="row">
          <button type="button" className="btn primary grow" disabled={!!busy} onClick={() => camera.current?.click()}>
            📷 Prendre une photo
          </button>
          <button type="button" className="btn grow" disabled={!!busy} onClick={() => gallery.current?.click()}>
            🖼️ Mes photos
          </button>
        </div>
        <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={pick} />
        <input ref={gallery} type="file" accept="image/*" hidden onChange={pick} />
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
        <p className="faint">2. Sinon, Lumo lit le titre sur la face avant et retrouve le jeu.</p>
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
    const res = importCsv(decodeCsv(await f.arrayBuffer()));
    if (!res.games.length) toast('Aucun jeu trouvé : vérifiez que le fichier a une colonne « Nom »');
    // enrichit avec le catalogue (images, EAN, descriptions) quand le nom correspond
    res.games = res.games.map((g) => {
      const c = searchCatalog(catalog, g.name, 1)[0];
      return c && c.name.toLowerCase() === g.name.toLowerCase() ? { ...c, ...Object.fromEntries(Object.entries(g).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length))), id: g.id } as Game : g;
    });
    setPreview(res);
  };
  const fresh = (preview?.games ?? []).reduce<Game[]>((out, g) => (isDuplicate(games, g) || isDuplicate(out, g) ? out : [...out, g]), []);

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
      <input ref={input} type="file" accept=".csv,text/csv,text/comma-separated-values,application/csv,application/vnd.ms-excel,text/plain,.txt" hidden onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void read(f);
        }} />
      {preview && (
        <div className="stack">
          <p>
            <b>{preview.games.length}</b> jeux lus, <b>{fresh.length}</b> nouveaux
            {preview.skipped ? `, ${preview.skipped} lignes ignorées` : ''}. Colonnes reconnues : <span className="faint">{preview.mapped.join(', ')}</span>
          </p>
          <Shelf id="import-csv" min={110}>
            {fresh.map((g) => (
              <div key={g.id} className="stack" style={{ gap: 6 }}>
                <Cover game={g} />
                <span className="faint shelf-name">{g.name}</span>
              </div>
            ))}
          </Shelf>
          <button
            className="btn primary big"
            disabled={!fresh.length}
            onClick={() => {
              store.addGames(fresh);
              toast(`${fresh.length} jeux importés 🎉`);
              nav('/collection');
            }}
          >
            Importer {fresh.length} {fresh.length > 1 ? 'jeux' : 'jeu'}
          </button>
        </div>
      )}
    </section>
  );
}
