// Guide complet d'un deck par simulation : étude de la liste (matchups, classement, optimisation), versions
// testées, puis étude de jeu de la version recommandée (tour par tour, adversaire par adversaire, mains de
// départ, side deck). Écrit un JSON par jeu de données du tableau de bord, les visuels et les images des cartes.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { prisma } from "../../../src/lib/prisma";
import { countsOf, expand, type MetaDeck } from "../decks";
import type { DeckList } from "../engine";
import { runStudy, type Plafond } from "../etude";
import type { Weights } from "../ia";
import type { Pool, Result } from "../pool";
import { analyse, own, perOpponent, perTurn, playsByTurn, profile, r1, reperes, wr, type Defs } from "./analyses";
import { construireDonnees, slug, type Apprentissage, type Variante } from "./donnees";
import { mulliganByOpp, openingStudy } from "./mains";
import { sideDeck } from "./side";
import { construireVisuels } from "./visuels";

export type GuideOptions = { out: string; scale: number; source: string; apprentissage: Apprentissage; plafond: Plafond };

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

async function jouerVariante(pool: Pool, v: DeckList, metas: MetaDeck[], w: Weights, n: number) {
  const all: Result[] = [];
  const per: Record<string, number> = {};
  for (const m of metas) {
    const rs = await pool.run(Array.from({ length: n }, (_, i) => ({ decks: [v, m] as [DeckList, DeckList], seed: 7_000_000 + i * 31 + m.archetype.length, agents: [{ weights: w }, { weights: w }] as [{ weights: Weights }, { weights: Weights }] })));
    per[m.archetype] = wr(rs) ?? 0;
    all.push(...rs);
  }
  return { all, per, total: wr(all) ?? 0 };
}

/** Copie la miniature anglaise de chaque carte affichée dans <out>/images (nom : slug de la carte). */
async function copierImages(codes: string[], out: string) {
  const dir = path.join(out, "images");
  mkdirSync(dir, { recursive: true });
  const cards = await prisma.card.findMany({ where: { code: { in: codes } }, include: { printings: { where: { language: "en", imagePath: { not: null } }, orderBy: { createdAt: "asc" } } } });
  const images: Record<string, { n: string; fichier: string }> = {};
  const manquantes: string[] = [];
  for (const card of cards) {
    const file = card.printings[0]?.imagePath?.split("/").pop();
    const thumb = file && path.join("public", "card-images", "thumb", "320", file.replace(/\.[^.]+$/, ".webp"));
    if (!thumb || !existsSync(thumb)) {
      manquantes.push(card.code);
      continue;
    }
    const fichier = `${slug(card.code)}.webp`;
    copyFileSync(thumb, path.join(dir, fichier));
    images[slug(card.code)] = { n: card.name, fichier };
  }
  return { images, manquantes };
}

export async function runGuide(pool: Pool, defs: Defs, origine: DeckList, metas: MetaDeck[], w: Weights, o: GuideOptions) {
  const t0 = Date.now();
  const log = (s: string) => console.log(`[${Math.round((Date.now() - t0) / 1000)} s] ${s}`);
  const n = (x: number) => Math.max(8, Math.round(x * o.scale));
  mkdirSync(path.join(o.out, "donnees"), { recursive: true });

  log(`Étape 1/5 : étude de la liste (${o.source})`);
  const study = await runStudy(pool, defs, origine, metas, w, o.out, o.scale, o.plafond);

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

  log(`Étape 3/5 : étude de jeu de la version ${recommandee.id}`);
  const all: Result[] = [];
  const matchups = [];
  const parAdv: Result[][] = [];
  for (const m of metas) {
    const rs = await pool.run(Array.from({ length: n(600) }, (_, i) => ({ decks: [R, m] as [DeckList, DeckList], seed: 8_000_000 + i * 37 + m.archetype.length, agents: [{ weights: w }, { weights: w }] as [{ weights: Weights }, { weights: Weights }], first: (i % 2) as 0 | 1 })));
    all.push(...rs);
    parAdv.push(rs);
    matchups.push({ adversaire: m.archetype, parties: rs.length, victoires: wr(rs), en_premier: wr(rs.filter((x) => x.first === 0)), en_second: wr(rs.filter((x) => x.first === 1)), tours_moyens: r1(rs.reduce((s, x) => s + own(x.turns, x.first, 0), 0) / rs.length) });
  }
  const rep = reperes(defs, R, all);
  const guide = analyse(defs, R, all, rep);
  const adversaires = metas.map((m, i) => perOpponent(defs, R, m, parAdv[i], rep));
  const profils = { A: profile(defs, variantes[0].all ?? [], rep), R: profile(defs, recommandee.all ?? [], rep) };
  for (const v of variantes) delete v.all;

  log("Étape 4/5 : mains de départ (parties appariées garder / mulligan)");
  const mains = await openingStudy(pool, defs, R, metas, w, n(300), 12);
  const mulligans = await mulliganByOpp(pool, defs, R, metas, w, n(150), 4);

  log("Étape 5/5 : side deck");
  const side = await sideDeck(pool, defs, R, metas, w, { tri: n(200), echanges: n(300), validation: n(1500) }, log, o.plafond);

  const entrees = { defs, study, apprentissage: o.apprentissage, variantes, origine, recommandee, reperes: rep, guide, matchups: matchups.sort((a, b) => (b.victoires ?? 0) - (a.victoires ?? 0)), tours: perTurn(defs, all), actions: playsByTurn(defs, all), adversaires, profils, mains, mulligans, side };
  const donnees = construireDonnees(entrees);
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
        adversaires: metas.length,
        version_recommandee: recommandee.id,
        victoires_origine: profils.A.victoires,
        victoires_recommandee: profils.R.victoires,
        changements: recommandee.changements,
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
  const j = JSON.parse(readFileSync(file, "utf8")) as Apprentissage;
  return { history: j.history, finalVsDefault: j.finalVsDefault };
}
