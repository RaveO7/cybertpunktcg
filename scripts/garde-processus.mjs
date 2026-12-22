// Règles de la garde « arrêt de processus » (hook .claude/hooks/garde-processus.mjs) : fonctions pures.
// Pourquoi : un arrêt global (`taskkill /IM node.exe`, `pkill node`…) tue aussi les vérifications des autres sessions
// (verify --train en cours, banc tenu). Chaque session n'arrête que les PID qu'elle a elle-même lancés.

const CONSEIL = "N'arrête que les PID que tu as lancés toi-même (`taskkill /PID <pid>`, `Stop-Process -Id <pid>`, `kill <pid>`) : jamais par nom ni par filtre, d'autres sessions ont des vérifications en cours.";

// Énumération de processus dans la même commande : le PID visé n'est pas connu d'avance.
const ENUMERATION = /\b(Get-Process|gps|Get-CimInstance|Get-WmiObject|Win32_Process|wmic|pgrep|pidof|tasklist)\b/i;
const FIN_COMMANDE = /[;\n]|&&|\|\|/;

/** Texte d'une commande à partir de `debut`, jusqu'au prochain séparateur (`;`, `&&`, `||`, retour à la ligne ; pas `|`). */
const finDeCommande = (ligne, debut) => ligne.slice(debut).split(FIN_COMMANDE)[0];

/** Vrai si la commande est alimentée par un tube (`… | Stop-Process`). */
const apresUnTube = (ligne, debut) => /\|\s*$/.test(ligne.slice(0, debut).split(FIN_COMMANDE).at(-1) ?? "");

/** Numéros de processus littéraux visés par un arrêt ciblé (taskkill /PID, Stop-Process -Id, kill). */
export function pidsVises(ligne) {
  const pids = [];
  const ajouter = (texte) => {
    for (const n of texte.match(/\d+/g) ?? []) pids.push(Number(n));
  };
  for (const m of ligne.matchAll(/(^|\s)[/-]{1,2}PID\s+(\d+(?:\s*,\s*\d+)*)/gi)) ajouter(m[2]);
  for (const m of ligne.matchAll(/\b(?:Stop-Process|spps)\b([^;\n|]*)/gi)) {
    for (const x of m[1].matchAll(/(?:^|\s)(?:-(?:Id|PID)\s+)?(\d+(?:\s*,\s*\d+)*)(?=\s|$)/gi)) ajouter(x[1]);
  }
  for (const m of ligne.matchAll(/(?:^|[\s;&|])kill\s+((?:-\S+\s+)*)(\d+(?:\s+\d+)*)/g)) ajouter(m[2]);
  return pids;
}

/** Message de refus si la commande arrête des processus en masse ou par nom, sinon null. */
export function arretGlobal(ligne) {
  const refus = (detail) => `${detail} ${CONSEIL}`;

  for (const m of ligne.matchAll(/\btaskkill(?:\.exe)?\b([^;\n|]*)/gi)) {
    const args = m[1];
    if (/(^|\s)[/-]{1,2}(IM|FI)\b/i.test(args)) return refus("`taskkill` par nom d'image ou par filtre arrête les processus de toutes les sessions.");
    if (!/(^|\s)[/-]{1,2}PID\s+\d+/i.test(args) && !/(^|\s)[/-]{1,2}PID\s+\$/i.test(args)) return refus("`taskkill` sans `/PID <pid>` précis.");
  }

  const enumere = ENUMERATION.test(ligne);
  for (const m of ligne.matchAll(/\b(Stop-Process|spps)\b/gi)) {
    const args = finDeCommande(ligne, m.index + m[0].length);
    if (/(^|\s)-Name\b/i.test(args)) return refus("`Stop-Process -Name` arrête les processus de toutes les sessions.");
    if (apresUnTube(ligne, m.index) || enumere) return refus("`Stop-Process` alimenté par une liste de processus (Get-Process, Get-CimInstance…) arrête ceux des autres sessions.");
    if (!/(^|\s)(-(Id|PID)\s+\S+|\d+)/i.test(args)) return refus("`Stop-Process` sans `-Id <pid>` précis.");
  }
  if (/\bkill\b/i.test(ligne) && enumere && /(\|\s*(%|ForEach-Object|foreach)\b|\|\s*kill\b)/i.test(ligne)) {
    return refus("Arrêt de processus en boucle sur une liste (Get-Process, pgrep…).");
  }

  if (/(^|[\s;&|(])(pkill|killall)(\.exe)?\b/.test(ligne)) return refus("`pkill` / `killall` arrêtent les processus par nom, toutes sessions confondues.");
  if (/\bxargs\s+(-\S+\s+)*kill\b/.test(ligne) || /(^|[\s;&|])kill\b[^;\n]*\$\(\s*(pgrep|pidof|ps|tasklist)\b/.test(ligne) || /(^|[\s;&|])kill\b[^;\n]*`\s*(pgrep|pidof|ps)\b/.test(ligne)) {
    return refus("`kill` alimenté par une recherche de processus (pgrep, ps, xargs…).");
  }
  if (/(^|[\s;&|])kill\s+(-\S+\s+)*-1(\s|$)/.test(ligne)) return refus("`kill -1` vise tous les processus.");
  if (/\bwmic\b[^;\n]*\bprocess\b[^;\n]*\b(delete|call\s+terminate)\b/i.test(ligne) || (/\bWin32_Process\b/i.test(ligne) && /\bTerminate\b/i.test(ligne))) {
    return refus("Arrêt de processus par requête WMI.");
  }
  return null;
}

const normaliser = (dossier) => String(dossier ?? "").replaceAll("\\", "/").toLowerCase().replace(/\/+$/, "");
const memeDossier = (a, b) => {
  const [x, y] = [normaliser(a), normaliser(b)];
  return x === y || x.startsWith(`${y}/`) || y.startsWith(`${x}/`);
};

/**
 * Décision pour une commande : { ok: true } ou { ok: false, message }.
 * `tickets` : tickets du banc (pid, libelle, dossier) ; un PID visé qui y figure pour un autre dossier que `dossier`
 * est la vérification d'une autre session.
 * @param {{ ligne: string, tickets?: { pid: number, libelle?: string, dossier: string }[], dossier?: string }} options
 * @returns {{ ok: boolean, message?: string }}
 */
export function decider({ ligne, tickets = [], dossier = "" }) {
  const message = arretGlobal(ligne);
  if (message) return { ok: false, message };
  const pids = pidsVises(ligne);
  const autre = tickets.find((t) => pids.includes(t.pid) && !memeDossier(t.dossier, dossier));
  if (autre) {
    return {
      ok: false,
      message: `le PID ${autre.pid} est la vérification d'une autre session (${autre.libelle ?? "?"}, ${autre.dossier}) : ne pas l'arrêter. ${CONSEIL}`,
    };
  }
  return { ok: true };
}
