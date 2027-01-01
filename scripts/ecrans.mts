#!/usr/bin/env node
// Contrôle des écrans affichés, aux largeurs de regles/design.md : téléphone (390), tablette (820, et 1180 couchée), ordinateur (1440).
// Pour chaque adresse : une capture par largeur, et ce qu'une machine sait voir. « KO » bloque. « à regarder » demande un œil.
// Le reste se juge sur les captures : ce contrôle trouve des défauts, il ne dit jamais qu'un écran est beau.
// Il compare aussi les largeurs entre elles, boutons « Menu » ouverts un par un : ce que l'ordinateur montre ne se perd pas au téléphone.
// Hors de la machine, il ne fait que lire : aucun formulaire ne part. Une page ouverte en ligne y compte comme une visite.
// Il ne voit ni l'intérieur d'une iframe ou d'un composant fermé (shadow DOM), ni le texte d'exemple d'un champ : à regarder sur la capture.
// Usage : node scripts/ecrans.mts [--suivre] [--session etat.json] [--sortie dossier] [--sombre] [--permis violet,degrade] <adresse ou fichier…>
//   (Node 22.18 ou plus, Playwright 1.48 ou plus et axe-core 4 : ceux du projet, ou « npm install --no-save playwright-core axe-core »)
//   --suivre  : ouvre aussi chaque page du site qu'un lien montre, pour n'en oublier aucune, et dit celles qu'il n'a pas ouvertes.
//               60 pages au plus, ou « --pages 90 » : au-delà, le contrôle n'est pas vert
//   --session : session Playwright déjà connectée (storageState), d'un compte d'essai, jamais celui d'une vraie personne
//   --sombre  : l'écran d'un appareil réglé en mode sombre. Un thème choisi par un bouton de l'app se règle, en plus, dans la session
//   --permis  : les écarts que le DESIGN.md du projet autorise, ou une fausse alerte confirmée ; ils restent affichés.
//               « deborde:/espace/agenda » ne l'autorise que sur cette page, seule forme acceptée pour « menu », « coupe », « hors », « code » et « connexion »
//   Donner la page d'accueil en premier (son menu sert de référence), puis chaque page, et ses autres états : compte neuf, lien périmé, liste vide.
//   Aucun lien ne mène à un autre état : « --suivre » ne les trouve pas, les donner.
//   --essai   : dans Direction, rejoue evaluations/ecrans.json : attrape-t-il ce qu'il doit, et laisse-t-il passer le reste ?
// Sort avec 0 si rien ne bloque, 1 s'il reste un KO, 2 si un écran n'a pas été vu ou si l'appel est mal écrit.
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Browser, BrowserContext, BrowserType, Page } from "playwright-core";

const LARGEURS = [[390, 844], [820, 1180], [1180, 820], [1440, 900]] as const;
const ECARTS = {
  deborde: "la page défile ou se coupe sur le côté",
  colonne: "un élément sort de la colonne des autres",
  bouton: "un bouton de téléphone, étiré sur un grand écran",
  violet: "violet, mauve ou indigo",
  degrade: "dégradé de couleurs",
  emoji: "emoji à la place d'une icône",
  pale: "texte trop pâle sur son fond",
  menu: "une entrée du menu manque à cette largeur, et aucun bouton « Menu » ne la montre",
  coupe: "un nom du menu est coupé",
  hors: "un filtre, un onglet ou un bouton est hors de l'écran : il passe à la ligne",
  connexion: "la première page demande encore une connexion : ce qu'elle protège n'a pas été ouvert",
  code: "un mot du code ou une formule de machine, à l'écran",
  vide: "la page n'utilise pas la largeur de l'écran",
  cartes: "rangée de cartes identiques, une icône en tête",
  adresse: "l'adresse a changé à l'ouverture, vérifier que c'est le bon écran",
  charge: "la page chargeait encore quand elle a été contrôlée, la rouvrir",
  fond: "contraste non mesuré : texte sur une photo, un dégradé, sous un autre élément, ou de la couleur de son fond",
  muette: "la page ne dit pas ce qu'elle est, ni à quoi elle sert",
  etat: "le haut de la page et son message ne disent pas la même chose",
  creux: "une phrase creuse, qui irait à n'importe quelle page",
  produit: "l'accueil d'un produit le montre",
  icone: "un menu s'ouvre par un bouton sans mot écrit",
  perdu: "ce que montre l'ordinateur ne se retrouve pas ici",
  glisse: "des colonnes ou des boutons se cherchent du doigt : ce qu'on vient lire se voit-il à l'ouverture ?",
};
type Ecart = keyof typeof ECARTS;
const A_REGARDER: readonly Ecart[] = ["vide", "cartes", "adresse", "charge", "fond", "muette", "etat", "creux", "produit", "icone", "perdu", "glisse"];
interface Trouve { ecart: Ecart; quoi: string }
/** Ce qu'on touche, lit ou voit à une largeur : son nom, sa destination, où il est (menu du site, menu dans la page, barre fixe, pied de page, ou le reste), et si c'est l'entrée d'un menu. */
interface Repere { nom: string; vers: string; place: "site" | "page" | "barre" | "pied" | ""; entree: boolean }
interface Mesure { trouves: Trouve[]; reperes: Repere[]; boutons: string[]; titre: string; connexion: boolean }
interface Couleur { teinte: number; clarte: number; saturation: number; ecart: number; opacite: number; canaux: [number, number, number]; hexa: string }

/** Mesure faite dans la page, à la largeur affichée : rien d'extérieur à cette fonction n'y est visible. */
function mesurer(): Mesure {
  const [L, H] = [innerWidth, innerHeight];
  const trouves: Trouve[] = [];
  const dire = (ecart: Ecart, quoi: string): void => { trouves.push({ ecart, quoi }); };
  const rect = (e: Element): DOMRect => e.getBoundingClientRect();
  const px = (css: string): number => Number.parseFloat(css) || 0;
  const texteDe = (e: Element): string => (e instanceof HTMLElement ? e.innerText : (e.textContent ?? "")).trim();
  const aDuTexte = (e: Element): boolean => [...e.childNodes].some((n) => n instanceof Text && n.data.trim() !== "");
  const nom = (e: Element): string => {
    const texte = (texteDe(e) || e.getAttribute("aria-label") || "").replace(/\s+/g, " ");
    return texte ? `« ${texte.length > 40 ? `${texte.slice(0, 39)}…` : texte} »` : `<${e.tagName.toLowerCase()}>`;
  };
  const visible = (e: Element): boolean => {
    const r = rect(e);
    return r.width > 1 && r.height > 1 && r.right > 0 && r.left < L && r.bottom + scrollY > 0 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  };
  const dansLeFlux = (e: Element): boolean => ["static", "relative"].includes(getComputedStyle(e).position);
  const elements = [document.body, ...document.body.querySelectorAll("*")].filter(visible);

  // Une couleur CSS, quelle que soit son écriture (hex, oklch…), ramenée à teinte, clarté, saturation, écart et opacité.
  const toile = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!toile) throw new Error("ce navigateur ne sait pas lire une couleur");
  const connues = new Map<string, Couleur>();
  const couleur = (css: string): Couleur => {
    const connue = connues.get(css);
    if (connue) return connue;
    toile.clearRect(0, 0, 1, 1);
    toile.fillStyle = css;
    toile.fillRect(0, 0, 1, 1);
    const [r = 0, v = 0, b = 0, a = 0] = toile.getImageData(0, 0, 1, 1).data;
    const [max, min] = [Math.max(r, v, b) / 255, Math.min(r, v, b) / 255];
    const ecart = max - min;
    const clarte = (max + min) / 2;
    let teinte = 0;
    if (ecart) teinte = max === r / 255 ? (v - b) / 255 / ecart : max === v / 255 ? 2 + (b - r) / 255 / ecart : 4 + (r - v) / 255 / ecart;
    const hexa = `#${[r, v, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
    const lue: Couleur = { teinte: (teinte * 60 + 360) % 360, clarte, saturation: ecart ? ecart / (1 - Math.abs(2 * clarte - 1)) : 0, ecart, opacite: a / 255, canaux: [r, v, b], hexa };
    connues.set(css, lue);
    return lue;
  };
  const COULEUR = "(?:rgba?|hsla?|oklch|oklab|lch|lab|color)\\([^()]*\\)|#[0-9a-f]{3,8}\\b";
  // Le bleu pur et le bleu des liens ne sont pas de l'indigo : il leur manque la part de rouge et de vert.
  const estViolet = ({ teinte, saturation, clarte, ecart, opacite }: Couleur): boolean => opacite > 0.1 && saturation >= 0.3 && ecart >= 0.05 && teinte <= 312
    && (teinte >= 241 || (teinte >= 229 && clarte >= 0.7) || (teinte >= 236 && clarte >= 0.45 && saturation >= 0.5 && ecart < 0.72 * (clarte + ecart / 2)));
  // Deux opacités d'une même couleur font un voile, pas un dégradé : la lecture d'une couleur transparente perd en précision.
  const proches = (t: Couleur, u: Couleur): boolean => t.canaux.every((n, i) => Math.abs(n - (u.canaux[i] ?? 0)) <= 4 / Math.min(t.opacite, u.opacite));
  const vifs = (t: Couleur, u: Couleur): boolean => {
    const angle = Math.abs(t.teinte - u.teinte);
    return Math.min(t.ecart, u.ecart) >= 0.12 && (Math.min(angle, 360 - angle) >= 15 || Math.abs(t.clarte - u.clarte) >= 0.15);
  };

  const fond = (e: Element): boolean => {
    const s = getComputedStyle(e);
    return couleur(s.backgroundColor).opacite > 0.1 || s.backgroundImage !== "none";
  };
  const encadre = (e: Element): boolean => fond(e) || (px(getComputedStyle(e).borderLeftWidth) > 0 && px(getComputedStyle(e).borderRightWidth) > 0);
  const estBouton = (e: Element): boolean => (e.matches("button, [role=button], input[type=submit], input[type=button]") && !e.matches("[aria-expanded], [role=tab], [role=option]"))
    || (e.matches("a") && fond(e) && rect(e).height <= 80 && texteDe(e).length > 0 && texteDe(e).length <= 40);

  // Où sont vraiment le texte et les icônes d'un élément, quelle que soit la façon de le mettre en page.
  const contenu = (e: Element, images = "svg, img"): { g: number; d: number } | undefined => {
    const zones = images ? [...e.querySelectorAll(images)].filter(visible).map(rect) : [];
    const textes = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    for (let t = textes.nextNode(); t; t = textes.nextNode()) {
      if (!t.textContent?.trim() || !t.parentElement || !visible(t.parentElement)) continue;
      const zone = document.createRange();
      zone.selectNodeContents(t);
      zones.push(zone.getBoundingClientRect());
    }
    return zones.length ? { g: Math.min(...zones.map((z) => z.left)), d: Math.max(...zones.map((z) => z.right)) } : undefined;
  };

  // 1. La page, ou le cadre qui la remplit, défile de côté ou coupe un texte. Un décor caché ou une bande d'images ne compte pas.
  const page = document.scrollingElement ?? document.documentElement;
  const [html, body] = [getComputedStyle(document.documentElement).overflowX, getComputedStyle(document.body).overflowX];
  const cache = /hidden|clip/.test(html === "visible" ? body : html);
  const aLire = elements.filter((e) => aDuTexte(e) || e.matches("button, input, select, textarea"));
  const dehors = aLire.filter((e) => rect(e).right > L + 4 && dansLeFlux(e)).sort((a, b) => rect(b).right - rect(a).right)[0];
  if (page.scrollWidth > L + 1 && (!cache || dehors)) dire("deborde", `${page.scrollWidth} px pour ${L}${dehors ? `, jusqu'à ${nom(dehors)}` : ""}`);
  for (const e of elements) {
    if (/auto|scroll/.test(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth + 1 && e.clientWidth >= L * 0.6 && (e.matches("main") || e.querySelector("main, h1") || e.clientHeight >= H * 0.95)) dire("deborde", `${e.scrollWidth} px pour ${e.clientWidth}, dans le cadre de l'écran`);
  }
  // Une barre fixe trop large se coupe sans que la page défile : son bouton ne se touche plus, même sorti en entier.
  // Un titre fini par « … », des onglets ou un carrousel qui glissent ne comptent pas ici : un parent les coupe exprès, et « hors » les regarde plus bas.
  const coupe = [...document.body.querySelectorAll("*")].find((e) => {
    const r = rect(e);
    if (!(aDuTexte(e) || e.matches("button, input, select, textarea")) || r.width <= 1 || r.height <= 1 || r.right <= 0) return false;
    if ((r.right <= L + 4 && r.left >= -4) || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    for (let p: Element | null = e; p; p = p.parentElement) {
      const { position, overflowX } = getComputedStyle(p);
      if (position === "fixed") return visible(p) && (p === e || !/auto|scroll/.test(overflowX));
      if (p !== e && overflowX !== "visible") return false;
    }
    return false;
  });
  if (coupe) dire("deborde", `${nom(coupe)} dépasse l'écran, dans une barre fixe`);

  // Des filtres ou des onglets côte à côte dont une partie est hors de l'écran : à l'ouverture, personne ne sait qu'elle existe.
  // Une longue bande (quatorze jours, vingt rubriques), de petites vignettes ou un tableau glissent : quelqu'un regarde ce qui manque.
  // Ne comptent pas : de vraies cartes, un fil d'Ariane, une ligne finie par « … », un bandeau qui avance seul, un volet entier.
  const TOUCHES = "a[href], button, label, summary, input:is([type=submit], [type=button]), [tabindex='0'], [role=button], [role=tab], [role=menuitem], [role=radio], [role=option]";
  const ARIANE = "[class*=crumb i], [class*=ariane i], [aria-label*=crumb i], [aria-label*=ariane i], [aria-label*=chemin i], [itemtype*=BreadcrumbList]";
  const pose = (e: Element): boolean => rect(e).width > 1 && rect(e).height > 1 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const dit = (e: Element): string => (e instanceof HTMLInputElement ? e.value : texteDe(e)).replace(/\s+/g, " ");
  const liste = (tous: Element[]): string => `${tous.slice(0, 3).map((e) => (e instanceof HTMLInputElement ? `« ${e.value} »` : nom(e))).join(", ")}${tous.length > 3 ? ` et ${tous.length - 3} autres` : ""}`;
  const lignes = (e: Element): DOMRect[] => {
    const zones: DOMRect[] = e instanceof HTMLInputElement ? [rect(e)] : [];
    const textes = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    for (let n = textes.nextNode(); n; n = textes.nextNode()) {
      if (!n.textContent?.trim() || !n.parentElement || !pose(n.parentElement)) continue;
      const zone = document.createRange();
      zone.selectNodeContents(n);
      zones.push(zone.getBoundingClientRect());
    }
    return zones;
  };
  for (const b of elements) {
    const s = getComputedStyle(b);
    if (s.overflowX === "visible" || b.scrollWidth <= b.clientWidth + 1 || b.matches("body, main, input, textarea, select") || b.closest(ARIANE) || (s.textOverflow === "ellipsis" && !/flex|grid/.test(s.display))) continue;
    const gauche = rect(b).left + b.clientLeft;
    const droite = gauche + b.clientWidth;
    const manque = (e: Element): boolean => lignes(e).some((z) => z.right > Math.min(L, droite) + 4 || z.left < Math.max(0, gauche) - 4);
    const colonnes = [...b.querySelectorAll("th, [role=columnheader]")].filter((e) => pose(e) && texteDe(e) !== "" && manque(e));
    if (colonnes.length) { dire("glisse", `${liste(colonnes)}, hors de l'écran dans un tableau`); continue; }
    if (b.querySelector("table, [role=grid]") || [...b.querySelectorAll("*")].some((e) => rect(e).width > b.clientWidth && getComputedStyle(e).animationIterationCount.includes("infinite") && getComputedStyle(e).animationName !== "none")) continue;
    // Un tiroir posé par-dessus la page, ou un écran entier dont le bouton n'est qu'une partie.
    const volet = (e: Element): boolean => {
      for (let v: Element | null = e; v && v !== b; v = v.parentElement) {
        if (!dansLeFlux(v) || (rect(v).left >= droite - b.clientWidth / 2 && rect(v).width >= Math.max(b.clientWidth / 2, 1.5 * rect(e).width))) return true;
      }
      return false;
    };
    const suite = [...b.querySelectorAll(TOUCHES)].filter((e) => pose(e) && /\p{L}/u.test(dit(e)) && rect(e).height <= 96 && !e.querySelector(`h2, h3, h4, p, ${TOUCHES}`) && ![...e.querySelectorAll("img, picture, video")].some((i) => rect(i).width > 64) && !volet(e));
    if (suite.length < 2 || b.clientHeight > 4 * Math.max(...suite.map((e) => rect(e).height)) || suite.reduce((n, e) => n + dit(e).length, 0) < texteDe(b).replace(/\s+/g, " ").length * 0.4) continue;
    const caches = suite.filter(manque);
    const vignettes = suite.some((e) => lignes(e).some((z, _, tous) => tous.some((y) => y.top >= z.bottom - 1)));
    if (caches.length) dire(suite.length <= 8 && !vignettes ? "hors" : "glisse", `${liste(caches)}, ${caches.length} sur ${suite.length}`);
  }

  // 2. Un bouton ou un champ plus large que sa boîte, un texte sorti de sa carte.
  for (const e of elements) {
    const commande = e.matches("input, select, textarea") || (estBouton(e) && encadre(e));
    if (!(commande || aDuTexte(e)) || !dansLeFlux(e)) continue;
    const boite = commande ? e.parentElement : e.parentElement?.closest("*");
    if (!boite || boite === document.body || (!commande && !encadre(boite)) || getComputedStyle(boite).overflowX !== "visible" || getComputedStyle(boite).display === "contents") continue;
    const [r, b] = [rect(e), rect(boite)];
    if (b.width > 1 && (r.right > b.right + 4 || r.left < b.left - 4) && !(r.left <= 0 && r.right >= L)) dire("colonne", `${nom(e)} dépasse sa boîte de ${Math.round(Math.max(r.right - b.right, b.left - r.left))} px`);
  }
  // Et des blocs encadrés, au moins deux centrés l'un sous l'autre, avec un bloc qui n'est pas dans leur colonne.
  const deplie = (e: Element): Element => {
    const seul = [...e.children].filter(visible);
    return seul.length === 1 && seul[0] && !encadre(e) && !aDuTexte(e) ? deplie(seul[0]) : e;
  };
  for (const boite of elements) {
    const s = getComputedStyle(boite);
    const [gauche, droite] = [rect(boite).left + px(s.paddingLeft), rect(boite).right - px(s.paddingRight)];
    const blocs = [...boite.children].filter((e) => visible(e) && dansLeFlux(e))
      .filter((e, _, tous) => !tous.some((a) => a !== e && rect(a).top < rect(e).bottom - 2 && rect(e).top < rect(a).bottom - 2))
      .map(deplie).filter(encadre).map((e) => ({ e, g: rect(e).left, d: rect(e).right }));
    const centres = blocs.filter(({ g, d }) => g - gauche >= 24 && Math.abs(g - gauche - (droite - d)) <= 2);
    const [debut, fin] = [Math.min(...centres.map((c) => c.g)), Math.max(...centres.map((c) => c.d))];
    if (centres.length < 2) continue;
    for (const { e, g, d } of blocs) {
      const centre = Math.abs(g - gauche - (droite - d)) <= 2;
      if (!centre && d - g >= (fin - debut) / 2 && (g < debut - 8 || d > fin + 8)) dire("colonne", `${nom(e)} va de ${Math.round(g)} à ${Math.round(d)}, la colonne de ${Math.round(debut)} à ${Math.round(fin)}`);
    }
  }

  // 3. Un bouton étiré, son texte au centre. Une ligne de liste qui se touche, texte à gauche, n'en est pas un.
  if (L >= 800) {
    for (const e of elements) {
      const r = rect(e);
      if (!estBouton(e) || !fond(e) || r.width <= 420 || r.height > 80) continue;
      const c = contenu(e);
      if (c ? c.d - c.g < r.width * 0.75 && Math.abs(c.g - r.left - (r.right - c.d)) <= 4 : /center/.test(getComputedStyle(e).textAlign)) dire("bouton", `${nom(e)}, ${Math.round(r.width)} px de large`);
    }
  }

  // 4 et 5. Violet et dégradés, sur tout ce qui est peint : page, blocs, décors ::before et ::after, dessins, halos.
  const violets = new Map<string, { fois: number; net: boolean }>();
  const noter = (css: string, net: boolean): void => {
    const c = couleur(css);
    if (!estViolet(c)) return;
    const v = violets.get(c.hexa) ?? { fois: 0, net: false };
    violets.set(c.hexa, { fois: v.fois + 1, net: v.net || net });
  };
  const degrade = (etapes: { css: string; place: string }[], force: boolean): boolean => etapes.slice(1).some((u, i) => {
    const t = etapes[i];
    if (!t || (t.place && t.place === u.place)) return false; // deux couleurs au même endroit : un bord net, comme dans un graphique
    const [ct, cu] = [couleur(t.css), couleur(u.css)];
    return Math.min(ct.opacite, cu.opacite) > 0.1 && !proches(ct, cu) && (force || vifs(ct, cu));
  });
  for (const e of [document.documentElement, ...elements]) {
    for (const decor of ["", "::before", "::after"]) {
      const s = getComputedStyle(e, decor || null);
      if (decor && /^(none|normal)$/.test(s.content)) continue;
      const toute = !decor && (e === document.documentElement || e === document.body);
      const [l, h] = toute ? [L, H] : decor ? [px(s.width), px(s.height)] : [rect(e).width, rect(e).height];
      const grand = Math.min(l, L) * Math.min(h, H) >= L * H * 0.01;
      const bouton = !decor && estBouton(e);
      noter(s.backgroundColor, grand || bouton);
      if (!decor && (aDuTexte(e) || e.matches("input, textarea"))) noter(s.color, bouton || px(s.fontSize) >= 24);
      if (px(s.borderTopWidth) > 0) noter(s.borderTopColor, false);
      if (s.boxShadow !== "none") for (const [css] of s.boxShadow.matchAll(new RegExp(COULEUR, "gi"))) noter(css, grand && /[2-9]\dpx|\d{3}px/.test(s.boxShadow));
      const etapes: { css: string; place: string }[] = [];
      if (/(linear|radial|conic)-gradient\(/.test(s.backgroundImage)) {
        for (const [, css = "", place = ""] of s.backgroundImage.matchAll(new RegExp(`(${COULEUR})\\s*(-?[\\d.]+(?:px|%|deg|turn|rad))?`, "gi"))) etapes.push({ css, place });
      }
      if (e instanceof SVGGeometryElement && !decor) {
        const id = /^url\("?#([^")]+)/.exec(s.fill)?.[1];
        const source = id ? document.getElementById(id) : null;
        if (source) for (const arret of source.querySelectorAll("stop")) etapes.push({ css: getComputedStyle(arret).stopColor, place: "" });
        else for (const css of [s.fill, s.stroke]) if (css !== "none" && !css.startsWith("url")) noter(css, grand && css === s.fill);
      }
      for (const { css } of etapes) noter(css, grand || bouton);
      const texte = s.backgroundClip === "text";
      if ((grand || bouton || texte) && degrade(etapes, bouton || texte)) dire("degrade", toute ? "le fond de la page" : nom(e));
    }
  }
  const nets = [...violets].filter(([, v]) => v.fois >= 3 || v.net).sort((a, b) => b[1].fois - a[1].fois); // une pastille parmi d'autres ne compte pas
  if (nets.length) dire("violet", nets.slice(0, 5).map(([hexa, v]) => `${hexa} (${v.fois} fois)`).join(", "));

  // 6. Un emoji en tête ou en fin d'un titre, d'un bouton ou d'un menu, posé seul au-dessus d'un titre ou à côté d'un texte, ou en puce.
  const EMOJI = "(?:\\p{Emoji_Presentation}|\\p{Extended_Pictographic}\\u{FE0F})[\\u{FE0F}\\u{200D}\\p{Extended_Pictographic}\\p{Emoji_Modifier}]*";
  const [auBord, seul, enTete] = [new RegExp(`^${EMOJI}|${EMOJI}$`, "u"), new RegExp(`^${EMOJI}$`, "u"), new RegExp(`^${EMOJI}`, "u")];
  const emojis = elements.filter((e) => {
    const texte = texteDe(e);
    if (e.matches("h1, h2, h3, h4, button, [role=button], [role=tab], nav a, summary, label, th, dt")) return auBord.test(texte);
    if (e.matches("ul > li") && enTete.test(texte) && [...(e.parentElement?.children ?? [])].filter((n) => enTete.test(texteDe(n))).length >= 2) return true;
    if (!e.children.length && seul.test(texte)) {
      let bloc = e.parentElement;
      while (bloc && texteDe(bloc) === texte) bloc = bloc.parentElement;
      const titre = (n: Element | null): boolean => n !== null && n.matches("h1, h2, h3, h4");
      if (bloc && [...bloc.children].some((n) => (titre(n) || n.matches("strong, b") || titre(n.firstElementChild)) && !n.contains(e) && visible(n) && rect(n).top >= rect(e).bottom - 2)) return true;
    }
    const voisin = e.parentElement ? texteDe(e.parentElement).replace(texte, "").trim() : "";
    return !e.children.length && seul.test(texte) && voisin !== "" && [...(e.parentElement?.childNodes ?? [])].some((n) => (n instanceof Text ? n.data.trim() !== "" : n instanceof Element && n !== e && visible(n) && rect(n).top < rect(e).bottom - 2 && rect(e).top < rect(n).bottom - 2));
  });
  if (emojis.length) dire("emoji", emojis.slice(0, 5).map(nom).join(", "));

  // 7. À regarder : la largeur que le contenu occupe, menu de côté compris. Une page de lecture ou un formulaire seul reste étroit.
  if (L >= 800) {
    const barre = (e: Element): boolean => { for (let p: Element | null = e; p; p = p.parentElement) if (p.matches("header, nav, footer") && rect(p).width >= L * 0.9) return true; return false; };
    const bornes = elements.filter((e) => (aDuTexte(e) || e.matches("img, svg, video, canvas, input, select, textarea")) && !barre(e)).map((e) => {
      const zone = document.createRange();
      zone.selectNodeContents(e);
      const r = aDuTexte(e) ? zone.getBoundingClientRect() : rect(e);
      return { g: Math.max(0, r.left), d: Math.min(L, r.right), h: r.top, b: r.bottom, lu: aDuTexte(e) && texteDe(e.closest("p, li, dd, blockquote") ?? e).length > 80 };
    });
    const [g, d] = [Math.min(...bornes.map((r) => r.g)), Math.max(...bornes.map((r) => r.d))];
    const hauteur = Math.max(...bornes.map((r) => r.b)) - Math.min(...bornes.map((r) => r.h));
    const lecture = bornes.filter((r) => r.lu).length >= bornes.length * 0.4 || elements.filter((e) => e.matches("input, select, textarea")).length >= 3;
    if (bornes.length && hauteur > H * 0.6 && !lecture) {
      if (Math.abs(g - (L - d)) > L * 0.3) dire("vide", `contenu collé à ${g < L - d ? "gauche" : "droite"}, de ${Math.round(g)} à ${Math.round(d)} sur ${L}`);
      else if (L >= 1200 && d - g < L / 2) dire("vide", `colonne de téléphone : ${Math.round(((d - g) / L) * 100)} % de la largeur`);
    }
  }

  // 8. À regarder : trois cartes ou plus sur une ligne, même taille, une petite icône au-dessus du titre et du texte.
  for (const boite of elements) {
    const cartes = [...boite.children].filter((e) => {
      const icone = visible(e) && rect(e).width >= 140 && [...e.querySelectorAll("svg, i, img")].find(visible);
      if (!icone || rect(icone).width > 72 || rect(icone).top - rect(e).top > 60) return false;
      const textes = [...e.querySelectorAll("*")].filter((t) => visible(t) && aDuTexte(t));
      return textes.length >= 2 && textes.every((t) => rect(t).top >= rect(icone).bottom - 4);
    });
    const premiere = cartes[0];
    const rang = premiere ? cartes.filter((e) => Math.abs(rect(e).top - rect(premiere).top) <= 4 && Math.abs(rect(e).width - rect(premiere).width) <= 4) : [];
    if (premiere && rang.length >= 3) dire("cartes", `${rang.length} cartes, dont ${nom(premiere)}`);
  }

  // 9. À regarder : une page sans titre, ou sans une phrase à lire en arrivant. Si la phrase est la bonne, seul un lecteur le dit.
  const titre = elements.find((e) => e.matches("h1, [role=heading][aria-level='1']"));
  if (!titre) dire("muette", "aucun titre principal (h1)");
  const flotte = (e: Element | null): boolean => e !== null && ((getComputedStyle(e).position === "fixed" && !(titre && e.contains(titre))) || flotte(e.parentElement)); // un bandeau de cookies
  const phrase = (e: Element): boolean => aDuTexte(e) && texteDe(e).split(/\s+/).length >= 6 && !e.closest("nav, footer, table, ul, ol, dl, button, a, h1, h2, h3, h4, label, [role=dialog]") && !flotte(e);
  if (!elements.some((e) => phrase(e) && rect(e).top < H)) dire("muette", "aucune phrase sur le premier écran");

  // 10. Un mot du code, une variable du serveur, un message brut, « Page demandée : Agenda ». Un extrait de code voulu (code, pre) ne compte pas.
  const CODE = /\[object \w+\]|\b(?:undefined|null|NaN)\b|Invalid Date|\{\{|\}\}|\$\{|&(?:nbsp|amp|lt|gt|quot|[a-z]+(?:acute|grave|circ|cedil)|rsquo|#\d+);|\b[A-Z]{2}[A-Z0-9]*_[A-Z]{2}[A-Z0-9_]*\b|\b(?:Type|Syntax|Reference|Range)Error\b|Failed to fetch|Unexpected token|[Ll]orem ipsum|(?:[Pp]age|[ÉéEe]cran|[Rr]oute|[Rr]essource) (?:demandée?|courante?|actuelle?|cible)\s*:(?!\s*\d)|[Vv]ous avez demandée?\s*:|(?<![\w@/.-])(?!www\.)[a-z]+(?:\.[a-z]+){2,}(?<!\.(?:fr|com|org|net|dev|app|io|eu|be|ch))(?![\w@/.-])/;
  const propre = (e: Element): string => [...e.childNodes].map((n) => (n instanceof Text ? n.data : " ")).join("").replace(/\s+/g, " ").trim();
  const bruts = [...new Set([document.title, ...elements.filter((e) => !e.closest("code, pre, kbd, samp, [contenteditable], style, script")).map(propre)])].filter((t) => CODE.test(t));
  bruts.push(...[document.title, titre ? texteDe(titre) : ""].filter((t) => /^(?:page|écran|rubrique)\s*:/i.test(t)));
  bruts.push(...elements.flatMap((e) => (e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement) && /^(?:undefined|null|NaN|Invalid Date|\[object \w+\])$/.test(e.value) ? [e.value] : []));
  if (bruts.length) dire("code", bruts.slice(0, 5).map((t) => `« ${t.length > 60 ? `${t.slice(0, 59)}…` : t} »`).join(", "));

  // 11. À regarder : une page courte dont le titre promet ce que son message refuse, ou qui dit deux fois la même impasse.
  const IMPASSE = /expirée?s?\b|déjà (?:servi|utilisé)|ne fonctionne (?:plus|pas)|(?:n['’]est|ne sont) (?:plus|pas) (?:valide|valable|disponible)|invalide|introuvable|n['’]existe (?:plus|pas)|indisponible|une erreur est survenue/i;
  const corps = elements.filter((e) => aDuTexte(e) && !e.closest("nav, footer, table, ul, ol, dl, header:not(main header)"));
  const impasses = corps.filter((e) => e !== titre && IMPASSE.test(texteDe(e)));
  if (corps.length <= 20 && titre && impasses[0]) {
    if (!IMPASSE.test(texteDe(titre))) dire("etat", `le titre dit ${nom(titre)}, la page dit ${nom(impasses[0])}`);
    else dire("etat", `la même chose deux fois : ${nom(titre)}, puis ${nom(impasses[0])}`);
  }

  // 12. À regarder : des mots qui n'apprennent rien. Une liste ne les connaît pas tous, un lecteur si.
  const CREUX = /^bienvenue (?:dans|sur|à)\b|^(?:ici|sur cette page),? (?:se|vous|tu|on)\b|^cette (?:page|section|rubrique) (?:vous |te )?(?:permet|sert|affiche|présente|regroupe|contient)|^(?:créez|gérez|retrouvez|consultez|découvrez) ici\b|solutions? (?:innovante|complète)|tout-en-un|en quelques clics|à portée de (?:main|clic)|boostez|révolutionn|niveau supérieur|libérez (?:le|votre) potentiel|nouvelle génération|expérience (?:unique|fluide|incomparable)/i;
  const creuses = elements.filter((e) => aDuTexte(e) && e.matches("h1, h2, h3, p, li, span, div, strong") && CREUX.test(texteDe(e)) && texteDe(e).length <= 300);
  if (creuses.length) dire("creux", creuses.slice(0, 5).map(nom).join(", "));

  // 13. À regarder : l'accueil d'un produit le montre, par une vidéo ou un vrai écran.
  const estImage = (e: Element): boolean => e.matches("img, video, canvas, iframe, svg") && rect(e).width >= 160 && rect(e).height >= 90 && !e.parentElement?.closest("svg");
  if (/^\/(index\.html)?$/.test(location.pathname) && !location.search && !location.hash.startsWith("#/") && !elements.some((e) => estImage(e) && (e.matches("video") || /youtu|vimeo|player|video/i.test(e.getAttribute("src") ?? "")))) dire("produit", elements.some(estImage) ? "aucune vidéo de présentation" : "ni vidéo, ni image de plus de 160 px de large");

  // 14. Ce qu'on touche, lit et voit ici, pour le comparer aux autres largeurs.
  const MENUS = "nav, [role=navigation], [role=menubar], [role=tablist]";
  const dansLaPage = (e: Element): boolean => e.closest("main, article, section, [role=main], dialog, [role=dialog]") !== null;
  const barreFixe = (e: Element | null): boolean => e !== null && (/fixed|sticky/.test(getComputedStyle(e).position) || barreFixe(e.parentElement));
  // Trois de suite ou plus, et presque rien d'autre autour : c'est un menu, même écrit sans <nav>.
  const rang = (e: Element, sorte: string, part: number): boolean => {
    for (let b = e.parentElement, n = 0; b && n < 3; b = b.parentElement, n++) {
      const suite = [...b.querySelectorAll(sorte)].filter((x) => visible(x) && /\p{L}{2}/u.test(texteDe(x)));
      if (suite.length >= 3) return suite.includes(e) && suite.reduce((t, x) => t + texteDe(x).length, 0) >= texteDe(b).replace(/\s+/g, " ").length * part;
    }
    return false;
  };
  const place = (e: Element): Repere["place"] => (e.closest("footer, [role=contentinfo]") ? "pied" : !dansLaPage(e) && (e.closest(`${MENUS}, header, aside, [role=banner]`) || rang(e, "a[href], button", 0.7)) ? "site" : e.closest(MENUS) ? "page" : barreFixe(e) ? "barre" : "");
  // Un bouton seul (« Réduire », « Rechercher ») et un fil d'Ariane ne sont pas les entrées d'un menu.
  const entree = (e: Element): boolean => !e.closest("[aria-label*=ariane i], [aria-label*=breadcrumb i], [class*=ariane i], [class*=breadcrumb i]") && (e.matches("a[href], [role=link], [role=tab], [role=menuitem], [aria-current]") || rang(e, "button, [role=button]", 0));
  const replie = (e: Element | null): boolean => e !== null && ((getComputedStyle(e).overflowY !== "visible" && (e.clientHeight < 2 || e.clientWidth < 2)) || replie(e.parentElement)); // un menu fermé par « max-height: 0 »
  const appel = (e: Element): string => (e.getAttribute("aria-label") || texteDe(e) || e.getAttribute("title") || e.querySelector("img[alt]")?.getAttribute("alt") || "").replace(/\s+/g, " ").trim();
  const vers = (e: Element): string => {
    const lien = e instanceof HTMLAnchorElement ? e.href.replace(/#$/, "") : "";
    return lien === location.href.replace(/#.*$/, "") && e.getAttribute("href") === "#" ? "" : lien;
  };
  // Les parents qui peuvent couper un élément. Posé en « absolute », il échappe à ceux qui n'ont pas de position ; en « fixed », à tous.
  const cadres = (e: Element): Element[] => {
    const liste: Element[] = [];
    let libre = false;
    for (let p: Element | null = e; p && !p.matches("html, body"); p = p.parentElement) {
      const { position } = getComputedStyle(p);
      if (libre && position === "static") continue;
      liste.push(p);
      if (position === "fixed") break;
      libre = position === "absolute";
    }
    return liste;
  };
  // Une entrée sortie en entier de ce que son cadre montre : elle a une place dans la page, et personne ne la voit.
  const cachee = (e: Element): boolean => {
    let r = rect(e);
    for (const p of cadres(e).slice(1)) {
      const [{ overflowX, overflowY }, b] = [getComputedStyle(p), rect(p)];
      if (/hidden|clip/.test(overflowX) && (r.right <= b.left + 1 || r.left >= b.right - 1)) return true;
      if (/hidden|clip/.test(overflowY) && (r.bottom <= b.top + 1 || r.top >= b.bottom - 1)) return true;
      if (/auto|scroll/.test(overflowX + overflowY)) r = b; // on l'y fait venir en défilant
    }
    return false;
  };
  const reperes: Repere[] = [];
  const duMenu: Element[] = [];
  // Ce qui se fait glisser du doigt, à droite de l'écran, ne s'est pas perdu.
  const glisse = (e: Element | null): boolean => e !== null && ((/auto|scroll/.test(getComputedStyle(e).overflowX) && visible(e) && e.scrollWidth > e.clientWidth + 1) || glisse(e.parentElement));
  const aCote = [...document.body.querySelectorAll("*")].filter((e) => !visible(e) && rect(e).width > 1 && rect(e).height > 1 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && glisse(e.parentElement));
  for (const e of [...elements, ...aCote].filter((e) => !replie(e.parentElement))) {
    if (e.matches("select")) for (const o of e.querySelectorAll("option")) reperes.push({ nom: appel(o), vers: "", place: place(e), entree: true });
    else if (e.matches("a[href], button, summary, [role=link], [role=button], [role=tab], [role=menuitem], [aria-current]")) {
      // Le sommaire d'une page et ses numéros se rangent au téléphone : ce n'est pas une perte.
      const ou = place(e);
      if (/site|page/.test(ou) && cachee(e)) continue;
      if (((/site|page/.test(ou) && entree(e)) || e.matches("aside a")) && !e.closest("table") && /\p{L}{2}/u.test(texteDe(e))) duMenu.push(e);
      if (ou !== "page" || (/\p{L}{2}/u.test(appel(e)) && !/^#[^/]/.test(e.getAttribute("href") ?? ""))) reperes.push({ nom: appel(e), vers: vers(e), place: ou, entree: entree(e) });
    } else if (e.matches("h1, h2, h3, h4") || (e.matches("p") && texteDe(e).split(/\s+/).length >= 6)) reperes.push({ nom: texteDe(e).replace(/\s+/g, " "), vers: "", place: "", entree: false });
    else if (estImage(e)) reperes.push({ nom: appel(e) || e.getAttribute("alt") || `une image (${e.tagName.toLowerCase()})`, vers: "", place: "", entree: false });
  }
  // Un nom de menu coupé par le bord de sa liste ou de l'écran. Des onglets côte à côte relèvent de « hors », et un nom fini par « … » est coupé exprès.
  for (const e of duMenu) {
    const c = contenu(e, "");
    if (!c) continue;
    for (const p of [...cadres(e), document.documentElement]) {
      const [ecran, { display, overflowX, textOverflow }] = [p === document.documentElement, getComputedStyle(p)];
      if (!ecran && (display === "inline" || overflowX === "visible")) continue;
      const coteACote = (): boolean => duMenu.some((x) => x !== e && p.contains(x) && rect(x).top < rect(e).bottom - 2 && rect(e).top < rect(x).bottom - 2);
      if (!ecran && (textOverflow === "ellipsis" || (/auto|scroll/.test(overflowX) && coteACote()))) break;
      const bord = ecran ? L : Math.min(L, rect(p).left + p.clientLeft + p.clientWidth);
      if (c.g < bord && c.d > bord + 1) { dire("coupe", `${nom(e)}, de ${Math.round(c.d - bord)} px, par le bord ${ecran ? "de l'écran" : "du menu"}`); break; }
    }
  }
  // Les boutons qui ouvrent un menu, marqués une fois : on les touchera un par un. Ceux qu'un menu ouvert découvre sont ses sous-menus.
  const marque = document.querySelector("[data-ecrans-menu]") ? "data-ecrans-sous-menu" : "data-ecrans-menu";
  if (!document.querySelector(`[${marque}]`)) {
    elements.filter((e) => !e.hasAttribute("data-ecrans-menu") && /site|page|barre/.test(place(e)) && !replie(e.parentElement) && (e.matches("summary, [aria-expanded=false], [aria-haspopup]:not([aria-haspopup=false])") || (e.matches("a, button, [role=button]") && /^(?:ouvrir le |afficher le )?(?:menu|plus)$/i.test(appel(e).replace(/[^\p{L} ]/gu, "").trim()))))
      .slice(0, 6).forEach((e, n) => { e.setAttribute(marque, String(n)); });
  }
  return { trouves, reperes, boutons: [...document.querySelectorAll("[data-ecrans-menu]")].map(texteDe), titre: `${titre ? texteDe(titre) : ""} ${document.title}`, connexion: elements.some((e) => e.matches("input[type=password]")) };
}

/** La fenêtre des cookies couvre parfois le bouton « Menu ». On n'y touche que si elle parle bien de cookies : ailleurs, « Refuser » refuserait un rendez-vous. */
function refuserLesCookies(): boolean {
  const bouton = [...document.querySelectorAll<HTMLElement>("button, [role=button], a")].find((e) => /^(?:tout )?refuser|^continuer sans accepter/i.test(e.innerText.trim())
    && /cookie|traceur|mesur(?:e|ons)/i.test(e.closest<HTMLElement>("[role=dialog], dialog, [class*=cookie i], [id*=cookie i], [class*=consent i], [id*=consent i], [id*=tarteaucitron i]")?.innerText ?? ""));
  bouton?.click();
  return bouton !== undefined;
}

/** « Mes réglages » et « Réglage du cabinet » ont un mot en commun. « Agenda » et « Semaine du 4 janvier », non. */
function seRepondent(nom: string, titre: string): boolean {
  const mots = (t: string): string[] => (t.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").match(/[a-z]{3,}/g) ?? []).map((m) => m.slice(0, 5));
  const dits = mots(titre);
  return !mots(nom).length || mots(nom).some((m) => dits.includes(m));
}

const sansBarre = (adresse: string): string => adresse.replace(/\/$/, "");

/** Ce que l'écran le plus large montre, et qu'un plus étroit ne montre plus, même derrière son bouton « Menu ». */
function comparer(large: Repere[], etroit: Repere[], origine: string): Trouve[] {
  const mot = (nom: string): string => nom.toLowerCase().normalize("NFD").replace(/\p{M}|\d+/gu, "").replace(/\s+/g, " ").trim(); // « Alertes 3 » est « Alertes »
  const memes = (r: Repere, p: Repere): boolean => (r.vers !== "" && sansBarre(r.vers) === sansBarre(p.vers)) || (mot(r.nom) !== "" && mot(r.nom) === mot(p.nom));
  // Une entrée du menu du site se cherche dans un menu : ni le texte de la page, ni le pied de page ne la remplacent. Un lien vers un autre site peut y descendre.
  const dehors = (r: Repere): boolean => /^https?:/.test(r.vers) && !r.vers.startsWith(origine);
  const absents = large.filter((r) => (r.vers || mot(r.nom)) && !etroit.some((p) => (r.place !== "site" || /site|page|barre/.test(p.place) || (p.place === "pied" && dehors(r))) && memes(r, p)));
  const citer = (liste: Repere[]): string => {
    const uniques = [...new Set(liste.map((r) => r.nom || sansCode(r.vers)))].map((n) => `« ${n.length > 40 ? `${n.slice(0, 39)}…` : n} »`);
    return `${uniques.slice(0, 8).join(", ")}${uniques.length > 8 ? ` et ${uniques.length - 8} autres` : ""}`;
  };
  const duMenu = (r: Repere): boolean => r.entree && /site|page/.test(r.place);
  const [menu, reste] = [absents.filter(duMenu), absents.filter((r) => !duMenu(r))];
  return [...(menu.length ? [{ ecart: "menu" as const, quoi: citer(menu) }] : []), ...(reste.length ? [{ ecart: "perdu" as const, quoi: citer(reste) }] : [])];
}

/** Le premier de ces paquets qui se trouve dans le projet, sinon à côté de ce fichier. */
function trouver<T>(paquets: string[], prendre: (charger: NodeJS.Require, paquet: string) => T): T {
  for (const racine of [join(process.cwd(), "x"), import.meta.url]) {
    for (const paquet of paquets) {
      try { return prendre(createRequire(racine), paquet); } catch { /* essayer le suivant */ }
    }
  }
  throw new Error(`${paquets[0]} est introuvable : npm install --no-save playwright-core axe-core`);
}

/** Les textes trop pâles, mesurés par axe-core, l'outil de référence. Là où il ne sait pas mesurer, il le dit et l'œil juge. */
async function tropPales(page: Page, axeCore: string): Promise<Trouve[]> {
  await page.evaluate(axeCore);
  return page.evaluate(async () => {
    const { axe } = globalThis as unknown as { axe: typeof import("axe-core") };
    const { violations, incomplete } = await axe.run(document, { runOnly: ["color-contrast"], resultTypes: ["violations", "incomplete"], iframes: false });
    const citer = (cibles: unknown[]): string => {
      const textes = cibles.map((c) => (document.querySelector(String(c))?.textContent ?? "").trim().replace(/\s+/g, " ")).map((t) => `« ${t.length > 40 ? `${t.slice(0, 39)}…` : t} »`);
      return `${textes.slice(0, 3).join(", ")}${textes.length > 3 ? ` et ${textes.length - 3} autres` : ""}`;
    };
    const groupes = new Map<string, unknown[]>();
    for (const { any, target } of violations.flatMap((v) => v.nodes)) {
      const { fgColor, bgColor, contrastRatio, expectedContrastRatio } = any[0]?.data as Record<string, string | number>;
      const cle = `${fgColor} sur ${bgColor}, ${contrastRatio} pour ${Number.parseFloat(String(expectedContrastRatio))} attendu`.replaceAll(".", ",");
      groupes.set(cle, [...(groupes.get(cle) ?? []), target[0]]);
    }
    // Un signe seul ou un emoji n'est pas un texte à lire.
    const inconnus = incomplete.flatMap((i) => i.nodes).filter(({ any }) => !["shortTextContent", "nonBmp"].includes((any[0]?.data as { messageKey?: string } | null)?.messageKey ?? "")).map(({ target }) => target[0]);
    return [...[...groupes].map(([cle, cibles]) => ({ ecart: "pale" as const, quoi: `${cle} : ${citer(cibles)}` })), ...(inconnus.length ? [{ ecart: "fond" as const, quoi: citer(inconnus) }] : [])];
  });
}

type Source = { adresse: string; suivie?: boolean } | { html: string };
type Vu = Trouve & { largeur: number };

const surCetteMachine = (u: string): boolean => /^(file:|(https?|wss?):\/\/(localhost|127\.0\.0\.1|\[::1\])[:/])/.test(u);

/** L'adresse sans ses codes : le jeton d'une invitation ne va ni dans un nom de capture, ni dans la sortie de la CI. */
function sansCode(adresse: string): string {
  let lisible = adresse;
  try { lisible = decodeURI(adresse); } catch { /* adresse mal codée : lue telle quelle */ }
  const [, debut = "", reste = ""] = /^(file:.*|[a-z]+:\/\/[^/?#]*)?(.*)$/i.exec(lisible) ?? [];
  const code = (mot: string): boolean => mot.length >= 20 || (mot.length >= 6 && /[a-z]/i.test(mot) && /\d|[a-z][A-Z]/.test(mot));
  return debut + reste.replace(/[^/?#&=]+/g, (bout) => (bout.split(/[-_.]/).some(code) ? "…" : bout));
}

const noms = new Map<string, string>();
/** Le nom de la capture, tiré de l'adresse. Deux adresses n'ont jamais le même : l'une effacerait l'autre. */
function nomDeCapture(adresse: string): string {
  const { protocol, pathname, search, hash } = new URL(adresse);
  const chemin = pathname.replace(/\/(index\.html)?$/, "");
  const lisible = protocol === "file:" ? (chemin.split("/").at(-1) ?? "") : sansCode(`${chemin}${search}${hash}`);
  const base = lisible.replaceAll("…", "code").replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "") || "accueil";
  let nom = base;
  for (let n = 2; (noms.get(nom) ?? adresse) !== adresse; n++) nom = `${base}-${n}`;
  noms.set(nom, adresse);
  return nom;
}

const titres = new Map<string, string>();
let accueil: { adresse: string; menu: Repere[] } | undefined;
/** Les liens du même site, vus en ouvrant les pages. */
const liens = new Set<string>();

/** Une adresse qui mène ailleurs. Trouvée par un lien, on va où elle mène ; donnée à la main, l'écran voulu n'a pas été vu. */
class Renvoi extends Error {
  vers: string;
  constructor(vers: string) {
    super(`renvoie vers ${sansCode(vers)}`);
    this.vers = vers;
  }
}

/** Ouvre un écran aux quatre largeurs en même temps, enregistre les captures et rend chaque écart avec sa largeur. Écran pas vu : une erreur. */
async function controler(nav: Browser, axeCore: string, source: Source, sombre: boolean, session?: string, sortie?: string): Promise<Vu[]> {
  const ouverts: BrowserContext[] = [];
  const parLargeur = await Promise.all(LARGEURS.map(async ([width, height]) => {
    const vus: Vu[] = [];
    const poser = (): Promise<void> => page.evaluate(() => {
      // Un texte qui entre en scène ou qui pulse se mesure une fois posé. Une animation sans fin ne se termine pas : on l'arrête.
      for (const animation of document.getAnimations()) {
        try { animation.finish(); } catch { animation.cancel(); }
      }
    });
    const capture = sortie && "adresse" in source ? join(sortie, `${nomDeCapture(source.adresse)}${sombre ? "-sombre" : ""}-${width}`) : undefined;
    const contexte = await nav.newContext({ viewport: { width, height }, reducedMotion: "reduce", serviceWorkers: "block", colorScheme: sombre ? "dark" : "light", ...(session ? { storageState: session } : {}) });
    ouverts.push(contexte);
    const page = await contexte.newPage();
    // Vers un autre serveur que cette machine : des lectures, jamais un envoi, même depuis une page locale.
    await contexte.route("**/*", (r) => (surCetteMachine(r.request().url()) || r.request().method() === "GET" ? r.continue() : r.abort()));
    await contexte.routeWebSocket(/.*/, (w) => { if (surCetteMachine(w.url())) w.connectToServer(); });
    if ("html" in source) await page.setContent(source.html);
    else {
      const reponse = await page.goto(source.adresse, { waitUntil: "load", timeout: 30_000 });
      // 410 : un lien périmé, donné exprès pour contrôler ce que la page en dit.
      if (reponse && reponse.status() >= 400 && (source.suivie || reponse.status() !== 410)) throw new Error(`répond ${reponse.status()}`);
      await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => vus.push({ ecart: "charge", quoi: "le réseau n'est pas resté calme en 15 secondes", largeur: width }));
    }
    await page.waitForFunction(() => {
      const texte = document.body.innerText.trim();
      return texte ? !/^(chargement|loading)\W*$/i.test(texte) : document.querySelector("img, canvas, video");
    }, undefined, { timeout: "html" in source ? 3_000 : 15_000 })
      .catch(() => { throw new Error(`reste vide à ${width} px`); });
    // Descendre une fois la page et chaque cadre qui défile, quarante pas au plus : beaucoup de sections n'apparaissent qu'en arrivant à l'écran.
    await page.evaluate(async () => {
      const pause = (ms: number): Promise<void> => new Promise((fin) => { setTimeout(fin, ms); });
      await document.fonts.ready;
      const cadres = [...document.querySelectorAll("*")].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.clientHeight >= innerHeight / 2);
      for (const cadre of new Set([document.scrollingElement ?? document.documentElement, ...cadres])) {
        const pas = Math.min(cadre.clientHeight, innerHeight) / 2;
        for (let n = 0; n < 40 && n * pas < cadre.scrollHeight; n++) {
          cadre.scrollTo({ top: n * pas, behavior: "instant" });
          await pause(40);
        }
        cadre.scrollTo({ top: 0, behavior: "instant" });
      }
      await pause(300);
    });
    await poser();
    if ("adresse" in source) {
      const [voulu, vu] = [new URL(source.adresse), new URL(page.url())];
      const lieu = ({ host, pathname, hash }: URL): string => `${host}${pathname.replace(/\/(index\.html)?$/, "")}${hash}`;
      const perdu = [...voulu.searchParams].some(([cle, valeur]) => !vu.searchParams.getAll(cle).includes(valeur));
      if (lieu(voulu) !== lieu(vu) || perdu) throw new Renvoi(page.url());
      if (voulu.search !== vu.search) vus.push({ ecart: "adresse", quoi: sansCode(vu.search), largeur: width });
      // L'onglet et l'historique du navigateur ne montrent que ce titre.
      const titre = (await page.title()).trim();
      const autre = titres.get(titre) ?? source.adresse;
      titres.set(titre, autre);
      if (!titre || autre !== source.adresse) vus.push({ ecart: "muette", quoi: titre ? `même titre d'onglet que ${sansCode(autre)} : « ${titre} »` : "aucun titre d'onglet", largeur: width });
      if (capture) await page.screenshot({ path: `${capture}.png`, fullPage: true });
    }
    const { trouves, reperes, boutons, titre: annonce, connexion } = await page.evaluate(mesurer);
    if (connexion && "adresse" in source) vus.push({ ecart: "connexion", quoi: session ? "la session donnée ne l'ouvre pas : l'enregistrer de nouveau" : "relancer avec --session", largeur: width });
    // Une app qui défile dans son propre cadre cache le bas de sa page à la capture et à axe-core : on allonge l'écran d'autant.
    const enPlus = await page.evaluate(() => Math.max(0, ...[...document.querySelectorAll("*")].filter((e) => e !== document.scrollingElement && /auto|scroll/.test(getComputedStyle(e).overflowY) && e.clientHeight >= innerHeight / 2).map((e) => e.scrollHeight - e.clientHeight)));
    if (enPlus > 8) {
      await page.setViewportSize({ width, height: height + Math.min(enPlus, 10_000) });
      await page.waitForTimeout(300);
      if (capture) await page.screenshot({ path: `${capture}-entiere.png` });
    }
    for (const t of [...trouves, ...(await tropPales(page, axeCore))]) vus.push({ ...t, largeur: width });
    // Un menu rangé derrière un bouton se compte ouvert, sur l'ordinateur aussi. « Plus » peut aussi mener à une page qui liste le reste.
    let couverts = 0;
    const toucher = (choix: string): Promise<boolean> => page.locator(choix).click({ timeout: 2_000 }).then(() => true, () => false);
    for (const [n, ecrit] of boutons.entries()) {
      const [bouton, depart] = [`[data-ecrans-menu="${n}"]`, page.url()];
      if (!(await toucher(bouton)) && !((await page.evaluate(refuserLesCookies)) && (await toucher(bouton)))) { couverts++; continue; }
      const deja = new Map<string, number>();
      for (const { nom, vers } of reperes) deja.set(`${vers} ${nom}`, (deja.get(`${vers} ${nom}`) ?? 0) + 1);
      const montres: Repere[] = [];
      const lire = async (): Promise<void> => {
        await page.waitForTimeout(350);
        if (page.url() !== depart) await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => undefined);
        await poser();
        const ici = await page.evaluate(mesurer);
        vus.push(...ici.trouves.filter((t) => t.ecart === "coupe").map((t) => ({ ...t, largeur: width })));
        montres.push(...ici.reperes.filter(({ nom, vers, place }) => {
          const fois = deja.get(`${vers} ${nom}`) ?? 0;
          deja.set(`${vers} ${nom}`, fois - 1);
          return fois <= 0 || /site|page|barre/.test(place);
        }));
      };
      await lire();
      if (capture && montres.length > 0) await page.screenshot({ path: `${capture}-menu${n ? `-${n + 1}` : ""}.png` });
      if (!/\p{L}{2}/u.test(ecrit) && montres.filter((m) => m.entree).length >= 3) vus.push({ ecart: "icone", quoi: "écrire « Menu » à côté du dessin", largeur: width });
      for (let m = 0; page.url() === depart && m < 6 && (await page.locator(`[data-ecrans-sous-menu="${m}"]`).count()); m++) if (await toucher(`[data-ecrans-sous-menu="${m}"]`)) await lire();
      reperes.push(...montres.map((r) => ({ ...r, place: "site" as const })));
      if (page.url() !== depart) { await page.goBack().catch(() => undefined); break; }
      await page.evaluate(() => { for (const e of document.querySelectorAll("[data-ecrans-sous-menu]")) e.removeAttribute("data-ecrans-sous-menu"); });
      await page.keyboard.press("Escape");
      await page.locator(`${bouton}[aria-expanded=true], details[open] > ${bouton}`).click({ timeout: 500 }).catch(() => undefined);
    }
    await contexte.close();
    return { vus, reperes, width, couverts, annonce };
  })).finally(() => Promise.allSettled(ouverts.map((c) => c.close())));
  const vus = parLargeur.flatMap((l) => l.vus);
  const large = parLargeur.at(-1);
  if (!large) return vus;
  const origine = "adresse" in source ? new URL(source.adresse).origin : "";
  for (const { vers } of parLargeur.flatMap((l) => l.reperes)) if (/^https?:/.test(vers) && new URL(vers).origin === origine) liens.add(vers.replace(/#(?!\/).*$/, ""));
  for (const { reperes, width, couverts } of parLargeur.slice(0, -1)) {
    for (const t of comparer(large.reperes, reperes, origine)) vus.push({ ...t, quoi: `${t.quoi}${couverts && t.ecart === "menu" ? ` (${couverts} bouton de menu impossible à toucher : quelque chose le couvre)` : ""}`, largeur: width });
  }
  // D'une page à l'autre, le menu garde ses liens : la première adresse donnée sert de référence. Une page sans menu, comme une connexion, n'est pas comparée.
  const menu = large.reperes.filter((r) => r.place === "site");
  if ("adresse" in source && menu.length) {
    accueil ??= { adresse: source.adresse, menu };
    // Le menu de « /espace » n'est pas celui du site public.
    const espace = (adresse: string): string => new URL(adresse).pathname.split("/")[1] ?? "";
    const [manque] = ["", espace(source.adresse)].includes(espace(accueil.adresse)) ? comparer(accueil.menu, menu, origine) : [];
    if (manque) vus.push({ ecart: "perdu", quoi: `le menu de ${sansCode(accueil.adresse)} a aussi ${manque.quoi}`, largeur: large.width });
  }
  // On arrive par un nom : la page le reprend, dans son titre ou dans l'onglet.
  const nomme = "adresse" in source ? accueil?.menu.find((r) => r.vers && new URL(r.vers).pathname !== "/" && sansBarre(r.vers) === sansBarre(source.adresse))?.nom : undefined;
  if (nomme && !seRepondent(nomme, large.annonce)) vus.push({ ecart: "muette", quoi: `le menu l'appelle « ${nomme} », ni son titre ni son onglet ne le disent`, largeur: large.width });
  return vus;
}

/** Une page par modèle : /clients/12 et /clients/13 montrent le même écran. /guide/chapitre1 et ?page_id=2, l'adresse d'une page WordPress, non. */
const modele = (adresse: string): string => sansBarre(adresse).replace(/(?<=[/=])(?:\d[\d-]*|[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}|(?=\w*\d)(?=\w*[a-z])\w{16,})(?=[/?&#]|$)/gi, (id: string, place: number) => (/[?&](?:page_id|p|cat)=$/.test(adresse.slice(0, place)) ? id : "n"));
/** Ce qu'on n'ouvre pas de soi-même : ce qui déconnecte, supprime, annule ou envoie, et un fichier à télécharger. */
const aLaisser = (adresse: string): boolean => {
  const { pathname, search } = new URL(adresse);
  let mots = pathname + search;
  try { mots = decodeURIComponent(mots); } catch { /* adresse mal codée : lue telle quelle */ }
  return /deconne|log-?out|sign-?out|supprim|delete|remove|desinscri|desabonn|unsubscribe|annul|cancel|resili|effac|retir|desactiv|archiver|envoyer|vider|quitter/i.test(mots.normalize("NFD").replace(/\p{M}/gu, "")) || /\.(?!html?$)[a-z\d]{2,5}$/i.test(pathname);
};
interface Parcours { suivre: boolean; pages: number; sombre: boolean; session?: string; sortie?: string; permis: Set<string>; dire: (ligne: string) => void }

/** Ouvre chaque adresse donnée, puis les pages que leurs liens montrent, et dit ce qui bloque et ce qui n'a pas été vu. */
async function parcourir(nav: Browser, axeCore: string, adresses: string[], { suivre, pages, sombre, session, sortie, permis, dire }: Parcours): Promise<{ mauvais: number; pasVus: number }> {
  let [mauvais, pasVus] = [0, 0];
  const file = adresses.map((adresse) => ({ adresse, suivie: false }));
  const [deja, modeles] = [new Set(adresses.map(sansBarre)), new Set(adresses.map(modele))];
  const [laissees, semblables, renvois, portes]: [string[], string[], string[], Set<string>] = [[], [], [], new Set()];
  const ouvrir = async ({ adresse, suivie }: (typeof file)[number]): Promise<string[]> => {
    const lignes = new Map<string, { ecart: Ecart; largeurs: Set<number> }>();
    try {
      for (const { ecart, quoi, largeur } of await controler(nav, axeCore, { adresse, suivie }, sombre, session, sortie)) {
        if (ecart === "connexion" && !((suivre || session) && adresse === adresses[0])) { portes.add(sansCode(adresse)); continue; }
        const detail = `${ECARTS[ecart]}. ${quoi}`;
        const ligne = lignes.get(detail) ?? { ecart, largeurs: new Set<number>() };
        lignes.set(detail, { ecart, largeurs: ligne.largeurs.add(largeur) });
      }
    } catch (erreur) {
      const message = (erreur instanceof Error ? erreur.message : String(erreur)).split("\n")[0] ?? "";
      if (suivie && erreur instanceof Renvoi) {
        renvois.push(`${sansCode(adresse)} ${message}`);
        if (new URL(erreur.vers).origin === new URL(adresse).origin) liens.add(erreur.vers.replace(/#(?!\/).*$/, ""));
        return [];
      }
      if (suivie && message.includes("Download is starting")) { laissees.push(sansCode(adresse)); return []; }
      pasVus++;
      return [`PAS VU ${sansCode(adresse)} : ${message.replace(/\w+:\/\/\S+/g, sansCode)}`];
    }
    const { pathname, hash } = new URL(adresse);
    const lieu = `${pathname.replace(/\/$/, "")}${hash.startsWith("#/") ? hash : ""}` || "/";
    const admis = (ecart: Ecart): boolean => permis.has(ecart) || permis.has(`${ecart}:${lieu}`);
    const bloquants = [...lignes.values()].filter(({ ecart }) => !A_REGARDER.includes(ecart) && !admis(ecart)).length;
    mauvais += bloquants;
    return [`${bloquants ? "KO  " : "ok  "} ${sansCode(adresse)}`, ...[...lignes].map(([detail, { ecart, largeurs }]) => `       ${admis(ecart) ? "permis" : A_REGARDER.includes(ecart) ? "à regarder" : "KO"}, ${ecart} (${[...largeurs].join(", ")}) : ${detail}`)];
  };
  const limite = Math.max(pages, adresses.length);
  let faites = 0;
  while (faites < Math.min(file.length, limite)) {
    // La première seule, son menu sert de référence. Ensuite trois à la fois.
    const lot = file.slice(faites, Math.min(limite, faites ? faites + 3 : 1));
    faites += lot.length;
    for (const ligne of (await Promise.all(lot.map(ouvrir))).flat()) dire(ligne);
    for (const lien of suivre ? liens : []) {
      if (deja.has(sansBarre(lien))) continue;
      deja.add(sansBarre(lien));
      if (modeles.has(modele(lien))) { semblables.push(sansCode(lien)); continue; }
      modeles.add(modele(lien));
      if (aLaisser(lien)) laissees.push(sansCode(lien));
      else file.push({ adresse: lien, suivie: true });
    }
  }
  // Ce qui n'a pas été ouvert se dit toujours, avec sa raison.
  if (renvois.length) dire(`Des liens mènent ailleurs, à une connexion par exemple : ${renvois.join(", ")}`);
  if (portes.size) dire(`Derrière la connexion, rien n'a été ouvert : ${[...portes].join(", ")}. Le contrôler dans un second appel, avec ${session ? "une session qui les ouvre" : "--session"}`);
  if (laissees.length) dire(`Pas ouvertes d'office, elles peuvent déconnecter, supprimer, annuler, envoyer ou télécharger. À donner si ce sont des pages : ${laissees.join(", ")}`);
  if (semblables.length) dire(`Pas ouvertes, même modèle qu'une page ouverte : ${semblables.length}, comme ${semblables.slice(0, 5).join(", ")}`);
  if (file.length > faites) dire(`PAS VU ${file.length - faites} pages de plus que la limite. Monter --pages, ou les donner dans un second appel : ${file.slice(faites).map(({ adresse }) => sansCode(adresse)).join(", ")}`);
  return { mauvais, pasVus: pasVus + file.length - faites };
}

const args = process.argv.slice(2);
const option = (nom: string): string | undefined => {
  const i = args.indexOf(`--${nom}`);
  if (i < 0) return undefined;
  const valeur = args.splice(i, 2)[1];
  if (valeur && !valeur.startsWith("--")) return valeur;
  console.error(`--${nom} attend une valeur. Vide, une session absente passerait pour un écran vu.`);
  process.exit(2);
};
const drapeau = (nom: string): boolean => args.includes(`--${nom}`) && args.splice(args.indexOf(`--${nom}`), 1).length > 0;
const [essai, sombre, suivre] = [drapeau("essai"), drapeau("sombre"), drapeau("suivre")];
const permis = new Set((option("permis") ?? "").split(",").filter(Boolean));
const session = option("session");
const pages = Number(option("pages") ?? 60);
const sortie = resolve(option("sortie") ?? "ecrans");
// Les bases ne se permettent que page par page (regles/design.md, point 9).
const malPermis = (p: string): boolean => !/^\w+(:\/.*)?$/.test(p) || !((p.split(":")[0] ?? "") in ECARTS) || ["menu", "coupe", "hors", "code", "connexion"].includes(p);
if ((!essai && !args.length) || args.some((a) => a.startsWith("--") || (suivre && !/^https?:/.test(a))) || [...permis].some(malPermis) || !(pages > 0)) {
  console.error(`Usage : node scripts/ecrans.mts [--suivre [--pages 60]] [--session etat.json] [--sortie dossier] [--sombre] [--permis ${Object.keys(ECARTS).join(",")}] <adresse…>\n--suivre demande une adresse http. « menu », « coupe », « hors », « code » et « connexion » ne se permettent que sur une page : code:/chemin.`);
  process.exit(2);
}

/** Un petit site servi ici : un défaut sur une page que l'accueil ne montre pas, un autre permis sur sa seule page, des liens à ne pas toucher, et des pages à dire quand elles ne sont pas vues. */
async function rejouerSuivi(nav: Browser, axeCore: string): Promise<number> {
  const liste = (vers: string[]): string => `<ul>${vers.map((v) => `<li><a href="${v}">${v.replace(/[^a-z]+/gi, " ")}</a></li>`).join("")}</ul>`;
  const servies: Record<string, string> = {
    "/": liste(["/clients", "/ancien", "/prive", "/contact/", "/#haut", "/d%C3%A9connexion", "/rendez-vous/12/annuler", "/guide.pdf", "/export", "https://exemple.test/"]),
    "/clients": liste(["/clients/12", "/clients/13", "/clients?tri=nom", "/?page_id=2", "/?page_id=3"]),
    "/clients/12": "<p>undefined</p>",
    "/clients?tri=nom": "", "/connexion": "", "/contact/": "", "/?page_id=2": "", "/?page_id=3": "",
    "/agenda": "<p>null</p>",
    "/entree": "<form><label>Mot de passe <input type='password'></label></form>",
  };
  const renvois: Record<string, string> = { "/ancien": "/agenda", "/prive": "/connexion" };
  const demandees = new Set<string>();
  const serveur = createServer((q, r) => {
    const url = q.url ?? "/";
    if (url !== "/favicon.ico") demandees.add(url);
    if (renvois[url]) r.writeHead(302, { location: renvois[url] }).end();
    else if (url === "/export") r.writeHead(200, { "content-type": "application/json", "content-disposition": "attachment; filename=export.json" }).end("{}");
    else r.writeHead(url === "/perime" ? 410 : url in servies ? 200 : 404, { "content-type": "text/html; charset=utf-8" }).end(`<!doctype html><html lang="fr"><title>${url}</title>${url === "/" ? `<nav><a href="/clients">Factures</a> <a href="/agenda">Mon agenda</a></nav>` : ""}<main><h1>Titre ${url}</h1><p>Une phrase de sept mots, pour lire.</p>${servies[url] ?? ""}</main></html>`);
  });
  await new Promise<void>((pret) => { serveur.listen(0, "127.0.0.1", pret); });
  const racine = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
  const essayer = async (adresses: string[], pages: number, session = ""): Promise<{ mauvais: number; pasVus: number; dit: string; vues: string }> => {
    const lignes: string[] = [];
    demandees.clear();
    liens.clear();
    accueil = undefined;
    const bilan = await parcourir(nav, axeCore, adresses.map((a) => racine + a), { suivre: true, pages, session, sombre: false, permis: new Set(["code:/agenda"]), dire: (l) => { lignes.push(l); } });
    return { ...bilan, dit: lignes.join("\n"), vues: [...demandees].sort().join(" ") };
  };
  const tout = await essayer(["/"], 60);
  const court = await essayer(["/clients", "/perime", "/invitation/Ab3dEf6hIj9kLmN0pQrS"], 3);
  const [ferme, donnee] = [await essayer(["/entree"], 3), await essayer(["/perime", "/entree"], 3)];
  const vieille = join(mkdtempSync(join(tmpdir(), "ecrans-")), "etat.json");
  writeFileSync(vieille, '{"cookies":[],"origins":[]}');
  const perimee = await essayer(["/entree"], 3, vieille);
  serveur.close();
  accueil = undefined;
  const attendus: [string, boolean][] = [
    ["chaque page suivie, aucune à laisser", tout.vues === "/ /?page_id=2 /?page_id=3 /agenda /ancien /clients /clients/12 /clients?tri=nom /connexion /contact/ /export /prive"],
    ["un seul bloquant, le défaut permis ne l'est que sur sa page", tout.mauvais === 1 && tout.pasVus === 0 && tout.dit.includes("permis, code")],
    ["ce qui n'est pas ouvert est dit", /mènent ailleurs.*\/prive/.test(tout.dit) && /Pas ouvertes d'office.*déconnexion.*annuler.*guide\.pdf.*export/.test(tout.dit) && /même modèle.*clients\/13/.test(tout.dit)],
    ["un nom de menu que la page ne reprend pas est signalé", (tout.dit.match(/le menu l'appelle « Factures »/g) ?? []).length === 1 && !tout.dit.includes("« Mon agenda »")],
    ["l'accueil sans vidéo est signalé", tout.dit.includes("à regarder, produit")],
    ["au-delà de la limite, rien n'est vert", court.pasVus > 1 && /PAS VU \d+ pages de plus/.test(court.dit)],
    ["un lien périmé, donné exprès, est contrôlé", /ok {3}\S+\/perime/.test(court.dit)],
    ["un parcours qui commence par une connexion, sans session, n'est pas vert", ferme.mauvais === 1 && ferme.dit.includes("KO, connexion")],
    ["une session périmée ne fait pas passer la page de connexion pour l'app", perimee.mauvais === 1 && perimee.dit.includes("la session donnée ne l'ouvre pas")],
    ["une page de connexion donnée en plus est contrôlée, et ce qu'elle protège est dit", donnee.mauvais === 0 && /Derrière la connexion.*\/entree/.test(donnee.dit)],
    ["le code d'une invitation ne s'écrit pas", /PAS VU \S+\/invitation\/… : répond 404/.test(court.dit) && !court.dit.includes("Ab3dEf")],
  ];
  const rates = attendus.filter(([, bon]) => !bon);
  for (const [quoi] of rates) console.log(`KO   suivre les liens : ${quoi}`);
  if (rates.length) console.log(`${tout.vues}\n${[tout, court, ferme, perimee, donnee].map(({ dit }) => dit).join("\n--\n")}`);
  return rates.length;
}

/** Rejoue les cas connus : chaque page à refuser doit l'être pour sa raison, chaque page correcte doit passer sans KO. */
async function rejouer(nav: Browser, axeCore: string): Promise<number> {
  const cas = JSON.parse(readFileSync(new URL("../evaluations/ecrans.json", import.meta.url), "utf8")) as { attendu: Ecart | "pas vu" | null; sans?: Ecart; quoi: string; html: string; sombre?: true }[];
  let rates = 0;
  const juger = async ({ attendu, sans, quoi, html, sombre }: (typeof cas)[number]): Promise<void> => {
    const page = `<!doctype html><html lang="fr"><meta charset="utf-8"><style>body{margin:0;font:16px/1.5 sans-serif;color:#222}main{padding:40px 5vw}</style>${html}</html>`;
    const vus: string[] = await controler(nav, axeCore, { html: page }, sombre ?? false).then((v) => v.map((t) => t.ecart), () => ["pas vu"]);
    const bon = attendu ? vus.includes(attendu) : vus.every((e) => e !== sans && (A_REGARDER as readonly string[]).includes(e));
    if (!bon) { rates++; console.log(`KO   ${quoi} : attendu ${attendu ?? "aucun écart"}, vu ${[...new Set(vus)].join(", ") || "aucun écart"}`); }
  };
  for (let n = 0; n < cas.length; n += 4) await Promise.all(cas.slice(n, n + 4).map(juger));
  rates += await rejouerSuivi(nav, axeCore);
  if (!rates) console.log(`ok   contrôle des écrans : ${cas.length} cas, dont ${cas.filter((c) => c.attendu).length} à refuser`);
  return rates;
}

try {
  const chromium = trouver(["playwright", "@playwright/test", "playwright-core"], (charger, paquet) => (charger(paquet) as { chromium: BrowserType }).chromium);
  const axeCore = trouver(["axe-core"], (charger, paquet) => readFileSync(charger.resolve(`${paquet}/axe.min.js`), "utf8"));
  const nav = await chromium.launch().catch(() => chromium.launch({ channel: "chrome" }));
  let [mauvais, pasVus] = [0, 0];
  if (essai) mauvais = await rejouer(nav, axeCore);
  else {
    mkdirSync(sortie, { recursive: true });
    const adresses = args.map((a) => (/^https?:\/\//.test(a) ? a : pathToFileURL(resolve(a)).href));
    const lignes: string[] = [];
    ({ mauvais, pasVus } = await parcourir(nav, axeCore, adresses, { suivre, pages, sombre, session, sortie, permis, dire: (l) => { console.log(l); lignes.push(l); } }));
    // Sur GitHub, chaque ligne « à regarder » se lit sur la page du contrôle, même vert.
    if (process.env["GITHUB_STEP_SUMMARY"]) appendFileSync(process.env["GITHUB_STEP_SUMMARY"], `\`\`\`\n${lignes.join("\n")}\n\`\`\`\n`);
    console.log(`Captures dans ${sortie} : les regarder toutes avant de rendre.`);
  }
  await nav.close();
  process.exit(pasVus ? 2 : mauvais ? 1 : 0);
} catch (erreur) {
  console.error((erreur instanceof Error ? erreur.message : String(erreur)).split("\n")[0]);
  process.exit(2);
}
