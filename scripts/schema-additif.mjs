// Un changement de prisma/schema.prisma qui ne fait qu'AJOUTER (modèle, champ optionnel ou avec défaut, index)
// ne casse rien de ce que les e2e éprouvent : la base de test suit le schéma et les données existantes restent valides.
// La vérification train n'a alors pas besoin d'être complète (voir choisirMode) ; la suite Vitest « db », qui touche
// vraiment la base, la remplace. Tout le reste (suppression, renommage, changement de type, champ obligatoire sans
// défaut, contrainte d'unicité sur un champ existant) garde la vérification complète : dans le doute, complet.
//
// On compare les deux versions du fichier plutôt qu'un diff : un diff sans contexte ne dit pas dans quel bloc
// se trouve une ligne modifiée.

/** Lignes significatives d'un bloc : sans commentaires, espaces normalisés (l'alignement des colonnes ne compte pas). */
const normaliser = (ligne) => ligne.replace(/\/\/.*$/, "").replace(/\s+/g, " ").trim();

/** Blocs `model X {…}`, `enum X {…}`, `datasource db {…}`… → Map « type nom » → lignes. */
function blocs(schema) {
  const resultat = new Map();
  let courant = null;
  for (const brute of schema.split(/\r?\n/)) {
    const ligne = normaliser(brute);
    if (!ligne) continue;
    const debut = courant ? null : ligne.match(/^(\w+) (\w+) \{$/);
    if (debut) {
      courant = { cle: `${debut[1]} ${debut[2]}`, lignes: [] };
    } else if (courant && ligne === "}") {
      resultat.set(courant.cle, courant.lignes);
      courant = null;
    } else if (courant) {
      courant.lignes.push(ligne);
    }
  }
  return resultat;
}

/** Une ligne ajoutée à un bloc qui existait déjà reste-t-elle sans effet sur les lignes existantes de la table ? */
function ajoutInnocent(cle, ligne) {
  if (cle.startsWith("enum ")) return /^\w+$/.test(ligne);
  if (!cle.startsWith("model ")) return false;
  if (ligne.startsWith("@@")) return ligne.startsWith("@@index(");
  // Un identifiant ou une unicité ajoutés peuvent être refusés par les lignes déjà présentes.
  if (/@(id|unique)\b/.test(ligne)) return false;
  const type = ligne.split(" ")[1] ?? "";
  // Optionnel, liste (relation inverse, pas de colonne) ou avec défaut : les lignes existantes restent valides.
  return type.endsWith("?") || type.endsWith("[]") || ligne.includes("@default(");
}

/**
 * Le passage de `avant` à `apres` (contenus de schema.prisma) est-il purement additif ?
 * @param {string} avant
 * @param {string} apres
 */
export function schemaChangeIsAdditive(avant, apres) {
  const anciens = blocs(avant);
  const nouveaux = blocs(apres);
  if (anciens.size === 0) return false;
  for (const [cle, lignesAvant] of anciens) {
    const lignesApres = nouveaux.get(cle);
    if (!lignesApres) return false; // bloc supprimé ou renommé
    const apresSet = new Set(lignesApres);
    const avantSet = new Set(lignesAvant);
    if (lignesAvant.some((ligne) => !apresSet.has(ligne))) return false; // ligne supprimée ou modifiée (type, renommage…)
    const ajoutees = lignesApres.filter((ligne) => !avantSet.has(ligne));
    // generator et datasource ne doivent pas bouger du tout.
    if (ajoutees.some((ligne) => !ajoutInnocent(cle, ligne))) return false;
  }
  return true;
}
