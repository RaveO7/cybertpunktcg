// Guide complet d'un deck par simulation : étude de la liste (matchups, classement, optimisation), versions
// testées, mains de départ, side deck, puis étude de jeu de la version recommandée en matchs Bo3 avec son side
// (tour par tour, adversaire par adversaire), jouée par l'IA publiée. Les étapes de volume sont jouées par l'IA
// rapide. Écrit un JSON par jeu de données du tableau de bord, les visuels et les images des cartes.
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { lire } from "../base";
import { rapide, type AgentSpec, type SimContext } from "../agents";
import { countsOf, expand, type MetaDeck } from "../decks";
import type { DeckList } from "../engine";
import { runStudy } from "../etude";
import type { Plafond } from "../etude/commun";
import { readAiFile } from "../genome-ia";
import type { GreedyOptions } from "../ia";
import type { Pool, Result } from "../pool";
import { miroir } from "../premier-joueur";
import { colonnesBo3, matchsPour, parties, tauxMatchs } from "../resultats";
import { perOpponent } from "./adversaires";
import { analyse, own, perTurn, playsByTurn, profile, r1, reperes, wr, type Defs } from "./analyses";
import { completerDeck, exemplairesManquants, type Retraits } from "./completer";
import { construireDonnees, slug, type Apprentissage, type Variante } from "./donnees";
import { mulliganByOpp, openingStudy } from "./mains";
import { sideDeck, validerSide } from "./side";
import { construireVisuels } from "./visuels";

export type GuideOptions = {
  out: string;
  scale: number;
  /** Matchs Bo3 publiés par adversaire (étude de jeu et validation du side). */
  matchsPublies: number;
  source: string;
  apprentissage: Apprentissage;
  plafond: Plafond;
  /** Exemplaires que le joueur veut sortir du deck (--retirer), remplacés comme les cartes manquantes. */
  retraits: Retraits;
  /** Mode et IA de chaque étape, pour la Méthode. */
  methode: { mode: string; iaVolume: string; iaPubliee: string };
};

/** IA des étapes de volume (rapide) et des résultats publiés (forte si adoptée et si le mode le prévoit). */
export type IasGuide = { rapide: GreedyOptions; publiee: AgentSpec };

const LETTRES = "ABCDEFGHIJ";

function avecEchanges(deck: DeckList, steps: { outCode: string; inCode: string }[]): DeckList {
  const c = countsOf(deck);
  for (const s of steps) {
    c[s.outCode]--;
    c[s.inCode] = (c[s.inCode] ?? 0) + 1;
  }
  for (const k of Object.keys(c)) if (c[k] <= 0) delete c[k];
  return { name: deck.name, legends: deck.legends, cards: expand(c) };
}

/** Matchs Bo3 d'une version contre chaque adversaire (environ `n` parties chacun) : matchs gagnés en %. */
async function jouerVariante(pool: Pool, v: DeckList, metas: MetaDeck[], w: GreedyOptions, n: number) {
  const all: Result[] = [];
  const per: Record<string, number> = {};
  const spec = rapide(w);
  let total = 0;
  for (const m of metas) {
    const ms = await pool.runMatches(
      Array.from({ length: matchsPour(n) }, (_, i) => {
        const { k, first } = miroir(i);
        return { decks: [v, m] as [DeckList, DeckList], seed: 7_000_000 + k * 31 + m.archetype.length, agents: [spec, spec] as [AgentSpec, AgentSpec], first };
      }),
    );
    per[m.archetype] = r1(100 * tauxMatchs(ms));
    total += tauxMatchs(ms);
    all.push(...parties(ms));
  }
  return { all, per, total: r1((100 * total) / metas.length) };
}

const imageSchema = z.object({ code: z.string(), name: z.string(), imagePath: z.string() });

/**
 * Miniatures des cartes : les images téléchargées une fois par l'import des cartes du dépôt (public/card-images),
 * les liens officiels de la base n'étant plus servis. Seul accès du simulateur aux fichiers du dépôt.
 */
const MINIATURES = path.join(__dirname, "..", "..", "..", "public", "card-images", "thumb", "320");

/** Copie la miniature anglaise de chaque carte affichée dans <out>/images (nom : slug de la carte). */
export async function copierImages(codes: string[], out: string) {
  const dir = path.join(out, "images");
  mkdirSync(dir, { recursive: true });
  const cartes = z.array(imageSchema).parse(
    await lire(
      `SELECT DISTINCT ON (c.code) c.code, c.name, p."imagePath"
         FROM "Card" c JOIN "Printing" p ON p."cardId" = c.id
        WHERE c.code = ANY($1) AND p.language = 'en' AND p."imagePath" IS NOT NULL
        ORDER BY c.code, p."createdAt"`,
      [codes],
    ),
  );
  const images: Record<string, { n: string; fichier: string }> = {};
  const trouvees = new Set<string>();
  for (const carte of cartes) {
    const miniature = path.join(MINIATURES, path.basename(carte.imagePath).replace(/\.[^.]+$/, ".webp"));
    // Miniature absente (dépôt sans images générées) : la carte est signalée dans images_manquantes.
    if (!existsSync(miniature)) continue;
    const fichier = `${slug(carte.code)}.webp`;
    copyFileSync(miniature, path.join(dir, fichier));
    images[slug(carte.code)] = { n: carte.name, fichier };
    trouvees.add(carte.code);
  }
  return { images, manquantes: codes.filter((c) => !trouvees.has(c)) };
}

export async function runGuide(pool: Pool, ctx: SimContext, liste: DeckList, metas: MetaDeck[], ias: IasGuide, o: GuideOptions) {
  const defs: Defs = ctx.defs;
  const w = ias.rapide;
  const t0 = Date.now();
  const log = (s: string) => console.log(`[${Math.round((Date.now() - t0) / 1000)} s] ${s}`);
  const n = (x: number) => Math.max(8, Math.round(x * o.scale));
  mkdirSync(path.join(o.out, "donnees"), { recursive: true });

  // Avec une collection : les exemplaires qui manquent au joueur sont d'abord remplacés par ses meilleures cartes.
  if (Object.keys(exemplairesManquants(liste, o.plafond)).length + Object.keys(o.retraits).length > 0) log("Étape 0/5 : remplacement des cartes manquantes ou retirées par les meilleures cartes permises");
  const { deck: origine, remplacements } = await completerDeck(pool, defs, liste, metas, w, o.plafond, o.retraits, n(200), log);

  log(`Étape 1/5 : étude de la liste (${o.source})`);
  const study = await runStudy(pool, ctx, origine, metas, w, o.out, o.scale, o.plafond);

  log("Étape 2/5 : versions du deck (échanges retenus par l'optimisation, cumulés)");
  const steps = study.optimization.steps;
  const nv = n(400);
  const variantes: (Variante & { all?: Result[] })[] = [];
  for (let k = 0; k <= steps.length && k < LETTRES.length; k++) {
    const deck = avecEchanges(origine, steps.slice(0, k));
    const r = await jouerVariante(pool, deck, metas, w, nv);
    const s = steps[k - 1];
    variantes.push({
      id: LETTRES[k],
      nom: k === 0 ? "Ta liste actuelle" : `${LETTRES[k - 1]} + ${s.in}`,
      changements: k === 0 ? "—" : steps.slice(0, k).map((x) => `−1 ${x.out}, +1 ${x.in}`).join(" ; "),
      deck,
      parties: r.all.length,
      total: r.total,
      per: r.per,
      all: r.all,
    });
    log(`  ${LETTRES[k]} : ${r1(r.total)} %`);
  }
  // Recommandée : la meilleure version si elle gagne au moins 1 point sur la liste d'origine, sinon la liste elle-même.
  const best = variantes.slice(1).sort((a, b) => b.total - a.total)[0];
  const recommandee = best && best.total - variantes[0].total >= 1 ? best : variantes[0];
  if (recommandee !== variantes[0]) recommandee.nom = "Recommandée";
  const R = { ...recommandee.deck, name: "Recommandée" };

  log("Étape 3/5 : mains de départ (parties appariées garder / mulligan)");
  const mains = await openingStudy(pool, defs, R, metas, w, n(300), 12);
  const mulligans = await mulliganByOpp(pool, defs, R, metas, w, n(150), 4);

  log("Étape 4/5 : side deck (calcul par l'IA rapide)");
  const sideCalcule = await sideDeck(pool, defs, R, metas, w, { tri: n(200), echanges: n(300) }, log, o.plafond);

  log(`Étape 5/5 : étude de jeu de la version ${recommandee.id} (${o.matchsPublies} matchs Bo3 par adversaire, ${o.methode.iaPubliee}), sans puis avec side`);
  const validation = await validerSide(pool, defs, R, metas, sideCalcule, ias.publiee, o.matchsPublies);
  const side = { ...sideCalcule, resultat: validation.resultat };
  const parAdv: Result[][] = validation.avec.map((ms) => parties(ms));
  const all: Result[] = parAdv.flat();
  const matchups = metas.map((m, i) => {
    const rs = parAdv[i];
    return { adversaire: m.archetype, ...colonnesBo3(validation.avec[i]), parties: rs.length, en_premier: wr(rs.filter((x) => x.first === 0)), en_second: wr(rs.filter((x) => x.first === 1)), tours_moyens: r1(rs.reduce((s, x) => s + own(x.turns, x.first, 0), 0) / rs.length) };
  });
  const rep = reperes(defs, R, all);
  const guide = analyse(defs, R, all, rep);
  const adversaires = metas.map((m, i) => {
    const fiche = perOpponent(defs, R, m, parAdv[i], rep);
    return { ...fiche, resume: { ...fiche.resume, ...colonnesBo3(validation.avec[i]) } };
  });
  const profils = { A: profile(defs, variantes[0].all ?? [], rep), R: profile(defs, recommandee.all ?? [], rep) };
  for (const v of variantes) delete v.all;

  const entrees = { defs, study, apprentissage: o.apprentissage, variantes, origine, recommandee, reperes: rep, guide, matchups: matchups.sort((a, b) => (b.victoires ?? 0) - (a.victoires ?? 0)), tours: perTurn(defs, all), actions: playsByTurn(defs, all), adversaires, profils, mains, mulligans, side };
  const donnees = construireDonnees(entrees);
  if (remplacements.length > 0) donnees.remplacements = remplacements.map((r) => ({ ...r, options: r.options.map((x) => `${x.carte} ${x.victoires} %`).join(", ") }));
  for (const [k, rows] of Object.entries(donnees)) writeFileSync(path.join(o.out, "donnees", `${k}.json`), JSON.stringify(rows));
  const visuels = construireVisuels(entrees);
  const { images, manquantes } = await copierImages(visuels.codes, o.out);
  const { codes: _codes, ...page } = visuels;
  writeFileSync(path.join(o.out, "visuels.json"), JSON.stringify({ ...page, cards: images }, null, 1));
  writeFileSync(
    path.join(o.out, "resume.json"),
    JSON.stringify(
      {
        date: new Date().toISOString(),
        source: o.source,
        deck: origine.name,
        legends: origine.legends.map((c) => defs.get(c)?.name ?? c),
        echelle: o.scale,
        mode: o.methode.mode,
        ia_volume: o.methode.iaVolume,
        ia_publiee: o.methode.iaPubliee,
        matchs_publies_par_adversaire: o.matchsPublies,
        format: "matchs Bo3 : partie 1 sans connaître la liste adverse, parties 2-3 en la connaissant, side appliqué entre les parties",
        adversaires: metas.length,
        version_recommandee: recommandee.id,
        victoires_origine: profils.A.victoires,
        victoires_recommandee: profils.R.victoires,
        changements: recommandee.changements,
        remplacements: remplacements.map((r) => `${r.sortie} (${r.raison}) → ${r.remplacant}`),
        reperes: { units_cles: rep.unitsCles.map((c) => defs.get(c)?.name), go_solo: rep.goSolo.map((c) => defs.get(c)?.name) },
        images_manquantes: manquantes,
        jeux_de_donnees: Object.keys(donnees),
      },
      null,
      1,
    ),
  );
  log(`Terminé : ${Object.keys(donnees).length} jeux de données et ${Object.keys(images).length} images dans ${o.out}`);
}

export function lireApprentissage(file: string): Apprentissage {
  const j = readAiFile(file);
  if (!j) throw new Error(`IA apprise introuvable : ${file}`);
  return { history: j.history, finalVsDefault: j.finalVsDefault };
}
