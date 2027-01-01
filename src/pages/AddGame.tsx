import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { decodeCsv, findByEan, importCsv, isDuplicate, isValidEan, matchCatalogByName, mergeFound, playersLabel, sameMaker, searchCatalog, sheetOf, slugify, uid, unknownFacts, type CatalogGame, type Game } from '../core';
import { canIdentify, enrich, identify, useAi } from '../services/ai';
import { lookupPublicBase, type PublicProduct } from '../services/barcodes';
import { loadCatalog, useCatalog } from '../services/catalog';
import { fileToCover } from '../services/image';
const scanner = () => import('../services/scanner');
import { store, useStore } from '../services/store';
import { ask, Cover, PageHead, Segment, toast, Upright, uprightWidth } from '../ui/components';
import { Gobelin, Icon } from '../ui/Icon';
import GameForm, { emptyGame } from '../ui/GameForm';
import { Rack, Shelf } from '../ui/paging';

type Mode = 'saisie' | 'scan' | 'photo' | 'csv';

/** Ce qu'on explique à côté d'une fiche pré-remplie. */
interface Notice {
  title?: string;
  /** Jeux proposés, à confirmer d'un geste. */
  suggestions?: CatalogGame[];
  /** Code-barres introuvable, et ce que la base publique a répondu. */
  unknownEan?: 'absent' | 'down';
  /** Caractéristiques absentes du catalogue, à lire sur la boîte. */
  check?: string[];
}
type Pick = (c: CatalogGame, extra?: Partial<Game>) => void;
type Prefill = (g: Partial<Game>, notice?: Notice) => void;

/**
 * Retrouve un jeu à partir de son code-barres : catalogue intégré (hors ligne), puis Open Products Facts.
 * Le nom trouvé est rapproché du catalogue ; sinon l'IA, s'il y en a une, complète la fiche.
 */
async function resolveEan(code: string, onStep: (s: string) => void): Promise<{ game: CatalogGame } | { sheet: Partial<Game>; notice?: Notice }> {
  const ean = code.replace(/\D/g, '');
  const catalog = await loadCatalog();
  const local = findByEan(catalog, ean);
  if (local) return { game: local };

  onStep('Absent du catalogue : je cherche dans Open Products Facts…');
  let found: PublicProduct | null = null;
  let state: Notice['unknownEan'] = 'absent';
  try {
    found = await lookupPublicBase(ean);
  } catch {
    state = 'down';
  }
  if (!found) return { sheet: { ean }, notice: { unknownEan: state, suggestions: sameMaker(catalog, ean) } };
  const known = matchCatalogByName(catalog, found.name);
  // Le nom vient d'une base ouverte à tous : une extension peut y porter le nom du jeu de base. On fait confirmer.
  if (known) return { sheet: { name: known.name, ean }, notice: { title: `« ${found.name} » trouvé dans Open Products Facts. Si c’est bien ce jeu, choisissez-le.`, suggestions: [known], check: ['le nom, les joueurs et la durée'] } };

  onStep(`« ${found.name} » trouvé, je complète la fiche…`);
  const ai = await enrich(found.name, found.publisher).catch(() => ({ confidence: 0 })); // sans IA ou sans réseau : la fiche se complète à la main
  const sure = (ai.confidence ?? 0) >= 0.5;
  return { sheet: mergeFound({ ...found, ean }, sure ? (ai as Record<string, unknown>) : {}), notice: { title: `« ${found.name} » trouvé dans Open Products Facts.`, check: ['toute la fiche'] } };
}

export default function AddGame() {
  const [mode, setMode] = useState<Mode>('saisie');
  // Envie venue de « À découvrir », dont le catalogue ne connaît pas la durée : la fiche s'ouvre pré-remplie.
  const wish = (useLocation().state as { wish?: CatalogGame } | null)?.wish;
  const [draft, setDraft] = useState<Game | null>(() => (wish ? emptyGame({ ...sheetOf(wish), status: 'wishlist' }) : null));
  const [formKey, setFormKey] = useState(0);
  const [notice, setNotice] = useState<Notice | undefined>(() => (wish ? { check: unknownFacts(wish) } : undefined));
  const games = useStore((s) => s.games);
  const nav = useNavigate();

  const prefill: Prefill = (g, n) => {
    setNotice(n);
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
      toast(`« ${g.name} » passe de vos envies à l’étagère`);
      return nav(`/jeu/${wished.id}`);
    }
    if (same.length && !(await ask(`« ${g.name} » semble déjà dans votre ludothèque. L’ajouter quand même ?`))) return;
    // Un identifiant déjà pris écraserait la fiche existante (note, favori, notes personnelles).
    if (games.some((x) => x.id === g.id)) g = { ...g, id: `${slugify(g.name)}-${uid().slice(0, 4)}` };
    store.upsertGame(g);
    toast(`« ${g.name} » ajouté`);
    nav(`/jeu/${g.id}`, { replace: !!wish }); // « Retour » ne rouvre pas une envie déjà enregistrée
  };
  /** Jeu du catalogue : ajouté d'un geste si ses joueurs et sa durée sont connus, sinon fiche à compléter. */
  const pick: Pick = (c, extra = {}) => {
    const sheet = { ...sheetOf(c, extra.ean), ...extra };
    if (c.minPlayers && c.minDuration) return void save(emptyGame(sheet));
    prefill(sheet, { check: unknownFacts(c) });
  };

  return (
    <>
      <PageHead title="Ajouter un jeu">Tapez un nom, scannez le code-barres, photographiez la boîte ou importez un fichier.</PageHead>
      <div className="page">
      <Segment<Mode>
        value={mode}
        onChange={setMode}
        options={[
          { value: 'saisie', label: <><Icon n="clavier" size={18} /> Par son nom</> },
          { value: 'scan', label: <><Icon n="code" size={18} /> Code-barres</> },
          { value: 'photo', label: <><Icon n="photo" size={18} /> Photo</> },
          { value: 'csv', label: <><Icon n="csv" size={18} /> Fichier CSV</> },
        ]}
      />
      {mode === 'saisie' && <ManualAdd key={formKey} draft={draft} notice={notice} onPick={pick} onSave={save} onPrefill={prefill} />}
      {mode === 'scan' && <ScanAdd onPick={pick} onPrefill={prefill} />}
      {mode === 'photo' && <PhotoAdd onPick={pick} onPrefill={prefill} />}
      {mode === 'csv' && <CsvAdd />}
      </div>
    </>
  );
}

/** Une ligne de résultat : vignette, nom, et de quoi distinguer deux jeux proches. */
function CatalogLine({ game, action, onPick }: { game: CatalogGame; action: string; onPick: () => void }) {
  const facts = [game.year, game.minPlayers && `${playersLabel(game.minPlayers, game.maxPlayers!)} j.`, game.categories.includes('Extension') && 'extension'].filter(Boolean).join(' · ');
  return (
    <button type="button" onClick={onPick}>
      <span className="row" style={{ flexWrap: 'nowrap', minWidth: 0 }}>
        <span style={{ width: 36, flex: 'none' }}>
          <Cover game={game} />
        </span>
        <span style={{ minWidth: 0 }}>
          <b>{game.name}</b> <span className="faint">{facts}</span>
        </span>
      </span>
      <span className="tag add">{action}</span>
    </button>
  );
}

function CatalogSearch({ onPick }: { onPick: (c: CatalogGame) => void }) {
  const [q, setQ] = useState('');
  const catalog = useCatalog();
  const results = catalog && q.trim() ? searchCatalog(catalog, q, 8) : [];
  return (
    <div className="search">
      <Icon n="chercher" />
      <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Colt Express, Dixit, Skyjo…" aria-label="Rechercher un jeu" />
      {q.trim().length >= 2 && (
        <div className="suggest-list">
          {results.map((r) => (
            <CatalogLine key={r.id} game={r} action="Ajouter" onPick={() => (onPick(r), setQ(''))} />
          ))}
          {!results.length && (
            <p className="faint" style={{ padding: '8px 12px' }}>
              {catalog ? `Aucun jeu « ${q.trim()} » dans le catalogue. Essayez un seul mot du titre ou son nom anglais, ou créez sa fiche plus bas.` : 'Ouverture du catalogue…'}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function ManualAdd({ draft, notice, onPick, onSave, onPrefill }: { draft: Game | null; notice?: Notice; onPick: Pick; onSave: (g: Game) => void; onPrefill: Prefill }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLElement>(null);
  const catalog = useCatalog();
  const shelf = useStore((s) => s.games).filter((g) => g.status === 'owned').slice(0, 16);
  // Code et photo déjà obtenus : ils suivent le jeu choisi ensuite.
  const kept = { ...(draft?.ean && { ean: draft.ean }), ...(draft?.image && { image: draft.image }) };
  useEffect(() => {
    if (notice?.suggestions?.length || notice?.unknownEan) window.scrollTo(0, 0); // la question est en haut, la fiche en dessous
    else if (draft) {
      form.current?.scrollIntoView({ block: 'start' });
      form.current?.querySelector('h2')?.focus({ preventScroll: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Pré-remplit la fiche à partir du nom : catalogue intégré, sinon l'IA. */
  const { engine } = useAi();
  const smart = engine === 'own' || engine === 'server';
  const fill = async () => {
    const n = name.trim();
    if (!n) return;
    const known = catalog && matchCatalogByName(catalog, n);
    if (known) return onPrefill({ ...sheetOf(known), ...kept, id: '' }, { check: unknownFacts(known) });
    if (!smart) return onPrefill({ ...kept, name: n });
    setBusy(true);
    try {
      const g = await enrich(n);
      const sure = (g.confidence ?? 0) >= 0.5;
      if (!sure) toast('Gobelune ne connaît pas ce jeu avec certitude : complétez la fiche');
      onPrefill({ ...mergeFound({ name: sure ? undefined : n }, sure ? (g as Record<string, unknown>) : {}), ...kept, id: '' }, sure ? { check: ['toute la fiche, remplie par une IA'] } : undefined);
    } catch (e) {
      toast((e as Error).message);
      onPrefill({ ...kept, name: n });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={draft ? 'add filling' : 'add'}>
      <section className="sheet find">
        {notice?.unknownEan && (
          <p>
            <b>Code {draft?.ean} inconnu.</b>{' '}
            <span className="faint">
              {notice.unknownEan === 'down' ? 'La base publique Open Products Facts ne répond pas (réseau ou panne).' : 'Il n’est ni dans le catalogue intégré, ni dans Open Products Facts.'} Tapez le nom du jeu : le code sera enregistré sur la fiche.
            </span>
          </p>
        )}
        {notice?.title && <p><b>{notice.title}</b></p>}
        {!!notice?.suggestions?.length && (
          <>
            {notice.unknownEan && <p className="faint">Ces jeux ont un code proche. Est-ce l’un d’eux ?</p>}
            <div className="suggest-list" style={{ position: 'static' }}>
              {notice.suggestions.map((c) => (
                <CatalogLine key={c.id} game={c} action="C’est lui" onPick={() => onPick(c, kept)} />
              ))}
            </div>
          </>
        )}
        <h2>Chercher dans le catalogue</h2>
        <p className="faint">Tapez un nom, en français ou en anglais. La recherche marche aussi sans réseau.</p>
        <CatalogSearch onPick={(c) => onPick(c, kept)} />
      </section>
      <section className="sheet absent">
        <h2>Jeu absent du catalogue ?</h2>
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            void fill();
          }}
        >
          <input className="input grow" value={name} onChange={(e) => setName(e.target.value)} placeholder="Nom du jeu, ex. Room 25" aria-label="Nom du jeu à pré-remplir" style={{ width: 'auto' }} />
          <button className="btn" type="submit" disabled={busy || !name.trim()}>
            {busy ? 'Gobelune cherche…' : smart ? 'Pré-remplir' : 'Créer la fiche'}
          </button>
        </form>
        <p className="faint">{smart ? 'Gobelune remplit joueurs, durée, âge, complexité et catégories : vérifiez avant d’enregistrer.' : 'Le nom est repris dans la fiche, à compléter à la main.'}</p>
      </section>
      {draft ? (
      <section className="sheet place" ref={form} style={{ scrollMarginTop: 'calc(16px + var(--safe-t))' }}>
        <h2 tabIndex={-1}>{draft?.name ? `Compléter «\u00a0${draft.name}\u00a0»` : 'Remplir la fiche à la main'}</h2>
        {!!notice?.check?.length && <p className="notice">À lire sur la boîte : {notice.check.join(', ')}.</p>}
        <GameForm initial={draft} onSubmit={onSave} submitLabel="Ajouter à ma ludothèque" />
      </section>
      ) : (
        <section className="stack place">
          <h2>{shelf.length ? 'Une place l’attend' : 'Votre première boîte ira ici'}</h2>
          <Rack
            id="place-libre"
            rows={1}
            items={[null, ...shelf]}
            width={(g) => (g ? uprightWidth(g) : 74)}
            render={(g) =>
              g ? (
                <Upright key={g.id} game={g} />
              ) : (
                <div key="libre" className="upright gone t3" style={{ height: 232 }}>
                  <b>le prochain</b>
                </div>
              )
            }
            end={<Gobelin size={70} />}
          />
          <button className="btn soft" onClick={() => onPrefill({})}>
            <Icon n="modifier" size={18} /> Remplir la fiche à la main
          </button>
        </section>
      )}
    </div>
  );
}

function ScanAdd({ onPick, onPrefill }: { onPick: Pick; onPrefill: Prefill }) {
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
    setStatus(`Code ${ean} lu. Recherche dans le catalogue…`);
    try {
      const r = await resolveEan(ean, setStatus);
      if (!mounted.current) return;
      if ('game' in r) return onPick(r.game, { ean });
      toast(r.sheet.name ? `« ${r.sheet.name} » trouvé : vérifiez la fiche` : 'Code introuvable : tapez le nom du jeu');
      onPrefill(r.sheet, r.notice);
    } catch {
      if (mounted.current) setStatus('Recherche impossible : réessayez, ou tapez le nom du jeu.');
    }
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
    <div className="cols">
      <section className="sheet">
        <h2>Scanner le code-barres</h2>
        {!active && <p>Il est au dos de la boîte. L’image de la caméra ne quitte pas votre appareil.</p>}
        <div className="video-box" style={{ display: active ? 'block' : 'none' }}>
          <video ref={video} playsInline muted />
        </div>
        {!active && (
          <button className="btn primary big" onClick={start}>
            <Icon n="photo" size={26} /> Ouvrir la caméra
          </button>
        )}
        {active && (
          <button className="btn" onClick={() => (stop(), setStatus(''))}>
            Arrêter
          </button>
        )}
        {status && <p className="faint">{status}</p>}
        {tip && <p className="notice">{tip}</p>}
      </section>
      <section className="sheet">
        <h2>Ou taper le code</h2>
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
          <input className="input grow" inputMode="numeric" value={manual} onChange={(e) => setManual(e.target.value)} placeholder="3558380045748" aria-label="Chiffres du code-barres" style={{ width: 'auto' }} />
          <button className="btn primary" type="submit">
            Chercher
          </button>
        </form>
        <p className="faint">Le code est cherché dans le catalogue de l’app, puis dans la base publique Open Products Facts. S’il reste introuvable, il suffit de taper le nom du jeu : le code est gardé sur la fiche.</p>
      </section>
    </div>
  );
}

function PhotoAdd({ onPick, onPrefill }: { onPick: Pick; onPrefill: Prefill }) {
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
    try {
      const code = await (await scanner()).scanImage(cover);
      const photo = await fileToCover(f);
      if (code) {
        const r = await resolveEan(code, setBusy);
        // Le code-barres est au dos : cette photo ne ferait pas une bonne jaquette.
        if ('game' in r) return onPick(r.game, { ean: code });
        if (r.sheet.name) toast(`« ${r.sheet.name} » trouvé : vérifiez la fiche`);
        return onPrefill(r.sheet, r.notice);
      }
      if (!canIdentify()) return toast('Aucun code-barres lisible sur cette photo : tapez le nom du jeu');
      setBusy('Lecture de la boîte…');
      const box = await identify(await fileToCover(f, 1280, 0.85));
      if (!box.title) {
        toast('Titre illisible. Reprenez la boîte de face, ou tapez son nom.');
        return onPrefill({ image: photo });
      }
      // Jamais d'ajout direct depuis une photo : une extension ou une édition absente du catalogue passerait pour le jeu de base.
      onPrefill({ ...(box.guess ?? { name: box.title }), image: photo }, {
        title: box.sure ? `Sur la boîte, j’ai lu « ${box.title} ». Si c’est bien « ${box.candidates[0].name} », choisissez-le. Pour une extension ou une autre édition, complétez la fiche.` : box.candidates.length ? `Sur la boîte, j’ai lu « ${box.title} ». Choisissez le jeu exact, ou complétez la fiche.` : `Sur la boîte, j’ai lu « ${box.title} ». Ce jeu n’est pas dans le catalogue.`,
        suggestions: box.candidates,
        check: [box.guess ? 'toute la fiche, remplie par une IA' : 'le nom, les joueurs et la durée'],
      });
    } catch (e) {
      toast((e as Error).message || 'Lecture impossible, réessayez');
    } finally {
      setBusy('');
    }
  };
  const choose = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = ''; // permet de reprendre la même image
    if (f) void onFile(f);
  };

  return (
    <div className="cols">
      <section className="sheet">
        <h2>Photo de la boîte</h2>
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
          {image ? <img src={image} alt="Aperçu" style={{ maxHeight: 260, margin: '0 auto', borderRadius: 4 }} /> : <p><Icon n="image" /> Choisir ou déposer une image de la boîte</p>}
        </div>
        <div className="row">
          <button type="button" className="btn primary" disabled={!!busy} onClick={() => camera.current?.click()}>
            <Icon n="photo" /> Prendre une photo
          </button>
          <button type="button" className="btn soft" disabled={!!busy} onClick={() => gallery.current?.click()}>
            <Icon n="image" /> Mes photos
          </button>
        </div>
        <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={choose} />
        <input ref={gallery} type="file" accept="image/*" hidden onChange={choose} />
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
      <section className="sheet">
        <h2>Ce que l’app lit sur la photo</h2>
        <p>Au dos, le code-barres. S’il n’est pas dans le catalogue, il est cherché dans la base publique Open Products Facts.</p>
        <p>Sur la face avant, le titre du jeu, cherché dans le catalogue.</p>
        <p>La photo de face devient l’image du jeu. Elle reste sur votre appareil.</p>
        {image && !busy && (
          <button className="btn soft" onClick={() => onPrefill({ image })}>
            Utiliser la photo et compléter à la main
          </button>
        )}
      </section>
    </div>
  );
}

function CsvAdd() {
  const games = useStore((s) => s.games);
  const [preview, setPreview] = useState<(ReturnType<typeof importCsv> & { guessed: number }) | null>(null);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const nav = useNavigate();

  const read = async (f: File) => {
    const [res, catalog] = await Promise.all([f.arrayBuffer().then((b) => importCsv(decodeCsv(b))), loadCatalog()]);
    if (!res.games.length) toast('Aucun jeu trouvé : vérifiez que le fichier a une colonne « Nom »');
    // Le catalogue complète les cases vides du fichier, jamais celles que la personne a remplies.
    let guessed = 0;
    res.games = res.games.map((g) => {
      const c = matchCatalogByName(catalog, g.name);
      if ((res.unknown.players.has(g.id) && !c?.minPlayers) || (res.unknown.duration.has(g.id) && !c?.minDuration)) guessed++;
      if (!c) return g;
      const { id: _i, name: _n, ...sheet } = sheetOf(c, g.ean);
      if (!res.unknown.players.has(g.id)) delete sheet.minPlayers, delete sheet.maxPlayers;
      if (!res.unknown.duration.has(g.id)) delete sheet.minDuration, delete sheet.maxDuration;
      const own = Object.fromEntries(Object.entries(g).filter(([k, v]) => v !== undefined && !(Array.isArray(v) && !v.length) && !(k in sheet && /^(min|max)(Players|Duration)$/.test(k))));
      return { ...g, ...sheet, ...own } as Game;
    });
    setPreview({ ...res, guessed });
  };
  const fresh = (preview?.games ?? []).reduce<Game[]>((out, g) => (isDuplicate(games, g) || isDuplicate(out, g) ? out : [...out, g]), []);

  return (
    <section className="sheet">
      <h2>Importer un fichier CSV</h2>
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
        <Icon n="csv" /> Choisir ou déposer un fichier .csv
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
          {!!preview.guessed && <p className="faint">Joueurs ou durée absents pour {preview.guessed} {preview.guessed > 1 ? 'jeux' : 'jeu'} : l’app met des valeurs par défaut (1 à 4 joueurs, 30 min). À corriger sur leur fiche.</p>}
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
              toast(`${fresh.length} jeux importés`);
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
