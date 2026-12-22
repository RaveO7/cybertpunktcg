// Logique pure de la vérification de nuit (scripts/verification-nuit.mjs) : ce qu'il faut préparer dans le worktree
// dédié, et la garde qui interdit toute base distante.

/** Première valeur non vide de DATABASE_URL, sources données par priorité décroissante (processus, .env.local, .env). */
export function databaseUrlEffective(sources) {
  for (const source of sources) {
    const url = source?.DATABASE_URL;
    if (url) return url;
  }
  return "";
}

/** Seule une base SQLite locale est acceptée : la vérification de nuit écrit en base (comptes de test, imports). */
export const estBaseLocale = (url) => url.startsWith("file:");

/**
 * Étapes de préparation du worktree de nuit, d'après son état.
 * @param {{ worktreeExiste: boolean, nodeModulesExiste: boolean, empreinteLock: string, empreinteNotee: string, setupFait: boolean }} etat
 */
export function etapesPreparation({ worktreeExiste, nodeModulesExiste, empreinteLock, empreinteNotee, setupFait }) {
  const installer = !worktreeExiste || !nodeModulesExiste || empreinteLock !== empreinteNotee;
  return {
    creer: !worktreeExiste,
    installer,
    // Client Prisma, miniatures, guide de prix : à refaire après une installation, sinon une seule fois.
    setup: installer || !setupFait,
  };
}
