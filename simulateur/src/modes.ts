// Modes rapide / normal / long : volumes de parties, IA des étapes publiées et budget de l'IA forte, choisis au
// lancement de guide, meilleur-deck et entrainer. Les durées sont des estimations mesurées sur 20 cœurs.
export type Mode = "rapide" | "normal" | "long";

export type ModeVolumes = {
  /** Multiplie les volumes des étapes jouées par l'IA rapide (étude, versions, side, criblage, évolution). */
  echelle: number;
  /** Matchs Bo3 publiés par adversaire (étude de jeu du guide, validation de la recherche). */
  matchsPublies: number;
  /** Trios retenus pour l'évolution de la recherche du meilleur deck. */
  trios: number;
  /** Simulations de l'IA forte par rapport à son réglage adopté ; null : étapes publiées jouées par l'IA rapide. */
  facteurSimulations: number | null;
  /** Entraînement des réseaux : itérations et matchs d'auto-jeu par itération. */
  entrainement: { iterations: number; matchs: number };
  duree: { guide: string; meilleurDeck: string; entrainer: string };
};

export const MODES: Record<Mode, ModeVolumes> = {
  rapide: {
    echelle: 0.05,
    matchsPublies: 40,
    trios: 4,
    facteurSimulations: null,
    entrainement: { iterations: 3, matchs: 300 },
    duree: { guide: "≈ 5 min", meilleurDeck: "≈ 10 min", entrainer: "≈ 1 h" },
  },
  normal: {
    echelle: 1,
    matchsPublies: 200,
    trios: 8,
    facteurSimulations: 1,
    entrainement: { iterations: 12, matchs: 1500 },
    duree: { guide: "≈ 2 h", meilleurDeck: "≈ 4 h", entrainer: "≈ 4 h" },
  },
  long: {
    echelle: 2,
    matchsPublies: 400,
    trios: 16,
    facteurSimulations: 4,
    entrainement: { iterations: 30, matchs: 3000 },
    duree: { guide: "≈ 6 h", meilleurDeck: "≈ 10 h", entrainer: "≈ 12 h" },
  },
};

export type Commande = keyof ModeVolumes["duree"];

/** Table des modes pour une commande, affichée au lancement ou quand le mode manque. */
export function tableModes(commande: Commande): string {
  return (Object.keys(MODES) as Mode[])
    .map((m) => {
      const v = MODES[m];
      if (commande === "entrainer") return `  --mode ${m.padEnd(7)} ${v.duree.entrainer.padEnd(9)} ${v.entrainement.iterations} itérations de ${v.entrainement.matchs} matchs d'auto-jeu`;
      const ia = v.facteurSimulations === null ? "IA rapide seule" : `IA forte${v.facteurSimulations > 1 ? ` (simulations × ${v.facteurSimulations})` : ""} pour les résultats publiés`;
      return `  --mode ${m.padEnd(7)} ${v.duree[commande].padEnd(9)} échelle ${v.echelle}, ${v.matchsPublies} matchs Bo3 publiés par adversaire, ${ia}`;
    })
    .join("\n");
}

export function lireMode(valeur: string | undefined, commande: Commande): { status: "ok"; mode: Mode; volumes: ModeVolumes } | { status: "error"; message: string } {
  if (valeur === "rapide" || valeur === "normal" || valeur === "long") return { status: "ok", mode: valeur, volumes: MODES[valeur] };
  return { status: "error", message: `${valeur ? `Mode inconnu : ${valeur}` : "Mode manquant"}. Choisir :\n${tableModes(commande)}` };
}
