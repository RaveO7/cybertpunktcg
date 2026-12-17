#!/usr/bin/env node
// Train de livraison : un seul train à la fois mène les tâches prêtes jusqu'à la production (docs/livraison.md).
// État partagé par tous les worktrees : <git-common-dir>/claude-train (file/ et trains/). Règles : train-regles.mjs.
//
//   pret --contexte "…" --test "…"       met la tâche courante dans la file (ou la remet après correction)
//   retirer                              sort la tâche courante de la file
//   file                                 liste la file
//   monter                               conducteur d'un nouveau train (toute la file), reprise d'un train dont la
//                                        session conductrice est fermée, ou passager (un train roule : s'arrêter)
//   assembler --train <id> [--sans b1,b2 --raison x]   branche du train = origin/main + wagons (fusions --no-ff)
//   attribuer --train <id>               échec de la vérification train → wagons fautifs mis de côté (rejeu
//                                        seulement si l'attribution est ambiguë)
//   maj --train <id> [--etat e] [--pr u] [--preview u] [--prod u] [--raison x]
//   rapport --train <id>                 résumé de livraison (wagons, durées, tests instables)
//   suivant                              ce qui reste : tâches prêtes (train suivant) et tâches mises de côté
//   ranger --train <id>                  après « termine » : file vidée, worktrees livrés des sessions fermées supprimés
//   nettoyer                             file sans les tâches déjà dans main, anciens trains clos (lancé tout seul)
//   etat [--train <id>]
//
// États d'un train : assemble → verifie → pr → preview (complet) → fusionne → production → termine | echec | annule.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { vivant } from "./banc.mjs";
import { specName } from "./selection-tests.mjs";
import { aEmbarquer, attribuer, ETATS_TERMINAUX, importsRelatifs, role } from "./train-regles.mjs";
import { lireDernierEchec, lireInstables } from "./verify-registre.mjs";

const ETATS = ["assemble", "verifie", "pr", "preview", "fusionne", "production", "termine", "echec", "annule"];
const [commande, ...reste] = process.argv.slice(2);
const opts = {};
for (let i = 0; i < reste.length; i++) {
  if (!reste[i].startsWith("--")) continue;
  const suivant = reste[i + 1];
  opts[reste[i].slice(2)] = suivant === undefined || suivant.startsWith("--") ? true : suivant;
  if (opts[reste[i].slice(2)] !== true) i++;
}

function git(args, { tolerer = false, cwd } = {}) {
  const r = spawnSync("git", args, { encoding: "utf8", cwd });
  const res = { ok: r.status === 0, out: (r.stdout ?? "").trim(), err: (r.stderr ?? "").trim() };
  if (!res.ok && !tolerer) throw new Error(`git ${args.join(" ")} : ${res.err}`);
  return res;
}
const lignes = (texte) => texte.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
const brancheCourante = () => git(["rev-parse", "--abbrev-ref", "HEAD"]).out;
const commun = path.resolve(git(["rev-parse", "--path-format=absolute", "--git-common-dir"]).out);
// TRAIN_DOSSIER : état à part (essais du script sans toucher aux trains réels).
const racine = process.env.TRAIN_DOSSIER ?? path.join(commun, "claude-train");
const dossierVerif = path.join(commun, "claude-verify");
for (const d of ["trains", "file"]) fs.mkdirSync(path.join(racine, d), { recursive: true });

// ── Stockage (écriture atomique, verrou par dossier exclusif) ──
const lireJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
function ecrireJson(f, v) {
  const tmp = `${f}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(v, null, 2));
  fs.renameSync(tmp, f);
}
function avecVerrou(action) {
  const verrou = path.join(racine, "verrou");
  for (let essai = 0; ; essai++) {
    try {
      fs.mkdirSync(verrou);
      break;
    } catch (erreur) {
      if (erreur.code !== "EEXIST") throw erreur;
      // Verrou d'un processus tué en pleine écriture : abandonné au bout de 30 s.
      if (Date.now() - fs.statSync(verrou).mtimeMs > 30_000) fs.rmSync(verrou, { recursive: true, force: true });
      if (essai > 300) throw new Error("verrou du train occupé");
      spawnSync(process.execPath, ["-e", "setTimeout(()=>{},100)"]);
    }
  }
  try {
    return action();
  } finally {
    fs.rmSync(verrou, { recursive: true, force: true });
  }
}
const fichierFile = (branche) => path.join(racine, "file", `${branche.replace(/[^\w.-]/g, "_")}.json`);
const lireFile = () => fs.readdirSync(path.join(racine, "file")).filter((f) => f.endsWith(".json")).map((f) => lireJson(path.join(racine, "file", f)));
const fichierTrain = (id) => path.join(racine, "trains", `${id}.json`);
const trains = () => fs.readdirSync(path.join(racine, "trains")).filter((f) => f.endsWith(".json")).sort().map((f) => lireJson(path.join(racine, "trains", f)));
function lireTrain(id) {
  if (!id || id === true) throw new Error("préciser --train <id>.");
  if (!fs.existsSync(fichierTrain(id))) throw new Error(`train ${id} inconnu.`);
  return lireJson(fichierTrain(id));
}
function changerEtat(train, etat) {
  if (!ETATS.includes(etat)) throw new Error(`état inconnu « ${etat} » (${ETATS.join(", ")}).`);
  train.etat = etat;
  train.historique.push({ etat, date: new Date().toISOString() });
}
const ecrireTrain = (t) => ecrireJson(fichierTrain(t.id), t);

/** Pid de la session Claude Code qui exécute ce script : premier ancêtre nommé claude(.exe). */
function pidSession() {
  if (process.platform !== "win32") {
    let pid = process.ppid;
    for (let i = 0; i < 12 && pid > 1; i++) {
      const r = spawnSync("ps", ["-o", "ppid=,comm=", "-p", String(pid)], { encoding: "utf8" });
      const [ppid, nom = ""] = r.stdout.trim().split(/\s+/);
      if (/claude/i.test(nom)) return pid;
      pid = Number(ppid);
    }
    return null;
  }
  const r = spawnSync("powershell", ["-NoProfile", "-Command", "Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name | ConvertTo-Json -Compress"], { encoding: "utf8" });
  const parPid = new Map(JSON.parse(r.stdout || "[]").map((p) => [p.ProcessId, p]));
  let p = parPid.get(process.pid);
  for (let i = 0; p && i < 15; i++) {
    if (/^claude(\.exe)?$/i.test(p.Name)) return p.ProcessId;
    p = parPid.get(p.ParentProcessId);
  }
  return null;
}

/** Tout ce qu'une branche a changé depuis sa base est déjà identique dans origin/main (fusion, squash ou train). */
function dejaDansMain(reference) {
  const base = git(["merge-base", reference, "origin/main"], { tolerer: true });
  if (!base.ok) return false;
  const changes = lignes(git(["diff", "--name-only", base.out, reference], { tolerer: true }).out);
  if (changes.length === 0) return false;
  return git(["diff", "--quiet", reference, "origin/main", "--", ...changes], { tolerer: true }).ok;
}
const fichiersDe = (sha) => lignes(git(["diff", "--name-only", `origin/main...${sha}`]).out).map((f) => f.replaceAll("\\", "/"));
const niveauDe = (base, tete, branches) => {
  const r = spawnSync("node", ["scripts/livraison-niveau.mjs", base, tete, "--branches", branches.join(",")], { encoding: "utf8" });
  return r.status === 0 ? JSON.parse(r.stdout).niveau : "complet";
};

// ── Commandes ──
const actions = {
  pret() {
    if (!opts.contexte || !opts.test) throw new Error("préciser --contexte et --test (le conducteur testera la tâche sans cette session).");
    if (git(["status", "--porcelain", "--untracked-files=no"]).out) throw new Error("modifications non commitées : commiter d'abord.");
    git(["fetch", "-q", "origin", "main"], { tolerer: true });
    const branche = brancheCourante();
    const entree = {
      branche,
      sha: git(["rev-parse", "HEAD"]).out,
      worktree: git(["rev-parse", "--show-toplevel"]).out,
      contexte: String(opts.contexte),
      test: String(opts.test),
      niveau: niveauDe("origin/main", "HEAD", [branche]),
      statut: "pret",
      pret: new Date().toISOString(),
    };
    ecrireJson(fichierFile(branche), entree);
    const enCours = trains().find((t) => !ETATS_TERMINAUX.has(t.etat));
    console.log(`${branche} dans la file (niveau ${entree.niveau}).`);
    console.log(enCours ? `Train ${enCours.id} en cours (${enCours.etat}) : la tâche partira dans le suivant.` : "Aucun train en cours : lancer /livrer.");
  },

  retirer() {
    fs.rmSync(fichierFile(brancheCourante()), { force: true });
    console.log(`${brancheCourante()} retirée de la file.`);
  },

  file() {
    const file = lireFile();
    console.log(file.length ? JSON.stringify(file, null, 2) : "File vide.");
  },

  monter() {
    const resultat = avecVerrou(() => {
      const pid = pidSession();
      const r = role({ trains: trains(), estVivant: vivant, pidCourant: pid });
      if (r.role === "passager" || (r.role === "conducteur" && r.train)) return { role: r.role, train: r.train };
      const conducteur = { branche: brancheCourante(), worktree: git(["rev-parse", "--show-toplevel"]).out, pid };
      if (r.role === "reprise") {
        const t = r.train;
        t.historique.push({ etat: `repris (ancien conducteur ${t.conducteur.pid} fermé)`, date: new Date().toISOString() });
        t.conducteur = conducteur;
        ecrireTrain(t);
        return { role: "reprise", train: t };
      }
      const { embarquees, ignorees } = aEmbarquer(lireFile(), (b) => git(["rev-parse", "--verify", "--quiet", `refs/heads/${b}`], { tolerer: true }).out);
      if (embarquees.length === 0) return { role: "rien", ignorees };
      const maintenant = new Date();
      const id = maintenant.toISOString().replace(/\D/g, "").slice(0, 14);
      const t = {
        id,
        version: 2,
        etat: "assemble",
        historique: [{ etat: "cree", date: maintenant.toISOString() }],
        conducteur,
        wagons: embarquees.map((e) => ({ branche: e.branche, sha: e.sha, worktree: e.worktree, contexte: e.contexte, test: e.test, statut: "a-bord", raison: null, echecs: [] })),
        niveau: null,
        brancheTrain: null,
        pr: null,
        preview: null,
        prod: null,
        raison: null,
      };
      ecrireTrain(t);
      return { role: "conducteur", train: t, ignorees };
    });
    const t = resultat.train;
    console.log(JSON.stringify({ role: resultat.role, train: t?.id ?? null, etat: t?.etat ?? null, wagons: t?.wagons.map((w) => w.branche) ?? [], ignorees: resultat.ignorees ?? [] }, null, 2));
    if (resultat.role === "passager") console.log(`Train ${t.id} conduit par une session ouverte (${t.etat}) : ne rien pousser, la tâche partira avec le train suivant. S'arrêter.`);
    if (resultat.role === "rien") console.log("Aucune tâche prête à embarquer.");
    if (resultat.role === "conducteur") console.log(`Conducteur du train ${t.id}. Suite : « assembler --train ${t.id} ».`);
    if (resultat.role === "reprise") console.log(`Train ${t.id} repris à l'état « ${t.etat} » : reprendre le circuit à cette étape (docs/livraison.md).`);
    if (!pidSessionConnu(resultat)) console.log("⚠ session Claude Code introuvable parmi les processus parents : ce train ne pourra être repris que si on l'annule à la main.");
  },

  assembler() {
    const t = lireTrain(opts.train);
    if (!["assemble", "verifie", "pr", "preview"].includes(t.etat)) throw new Error(`train ${t.id} à l'état « ${t.etat} » : rien à assembler.`);
    if (git(["status", "--porcelain", "--untracked-files=no"]).out) throw new Error("modifications non commitées dans ce dossier : les commiter ou les ranger d'abord.");
    const sans = typeof opts.sans === "string" ? opts.sans.split(",").map((b) => b.trim()) : [];
    for (const w of t.wagons) if (sans.includes(w.branche)) Object.assign(w, { statut: "de-cote", raison: opts.raison ?? "mis de côté par le conducteur" });
    const abord = t.wagons.filter((w) => w.statut !== "de-cote");
    if (abord.length === 0) throw new Error("plus aucun wagon à embarquer.");
    git(["fetch", "-q", "origin", "main"]);
    const temporaire = `train-${t.id}-${Date.now()}`;
    git(["switch", "-q", "-c", temporaire, "origin/main"]);
    const conflits = [];
    for (const w of abord) {
      // On fusionne le commit noté à « pret » (celui que sa session a vérifié), pas la tête actuelle de la branche.
      if (git(["merge", "--no-ff", "--no-edit", "-m", `Merge ${w.branche} (train ${t.id})`, w.sha], { tolerer: true }).ok) {
        w.statut = "embarque";
        continue;
      }
      const fichiers = lignes(git(["diff", "--name-only", "--diff-filter=U"], { tolerer: true }).out);
      git(["merge", "--abort"], { tolerer: true });
      Object.assign(w, { statut: "de-cote", raison: `conflit de fusion : ${fichiers.join(", ")}` });
      conflits.push(w.branche);
    }
    const embarques = t.wagons.filter((w) => w.statut === "embarque");
    if (embarques.length === 0) throw new Error(`aucun wagon fusionnable : ${t.wagons.map((w) => `${w.branche} — ${w.raison}`).join(" ; ")}`);
    t.niveau = niveauDe("origin/main", "HEAD", embarques.map((w) => w.branche));
    // Réassemblé (wagon mis de côté) : nouvelle branche, donc nouvelle PR (jamais de force push).
    const assemblages = t.historique.filter((h) => h.etat === "assemble").length;
    t.brancheTrain = `${t.niveau === "complet" ? "livraison" : "rapide"}/${t.id}${assemblages ? `-v${assemblages + 1}` : ""}`;
    git(["branch", "-q", "-M", t.brancheTrain]);
    Object.assign(t, { preview: null, pr: null });
    changerEtat(t, "assemble");
    avecVerrou(() => {
      for (const w of t.wagons.filter((x) => x.statut === "de-cote")) mettreDeCote(w);
      ecrireTrain(t);
    });
    const touche = lignes(git(["diff", "--name-only", "origin/main", "HEAD"]).out);
    console.log(JSON.stringify({ branche: t.brancheTrain, niveau: t.niveau, solo: embarques.length === 1, embarques: embarques.map((w) => w.branche), deCote: t.wagons.filter((w) => w.statut === "de-cote").map((w) => ({ branche: w.branche, raison: w.raison })), aTester: embarques.map((w) => ({ branche: w.branche, contexte: w.contexte, test: w.test })) }, null, 2));
    if (conflits.length) console.log(`Mis de côté (conflit) : ${conflits.join(", ")} — à reprendre après la livraison.`);
    if (touche.some((f) => /(^|\/)package(-lock)?\.json$/.test(f))) console.log("Dépendances modifiées : lancer npm install avant la vérification.");
    console.log(`Suite : « node scripts/verify.mjs --train » (en arrière-plan), puis « maj --train ${t.id} --etat verifie ».`);
  },

  attribuer() {
    const t = lireTrain(opts.train);
    const echec = lireDernierEchec(dossierVerif);
    if (!echec) throw new Error("aucun échec de vérification train enregistré.");
    // Fichier commun à tous les dossiers : il doit décrire ce train-ci (même arbre), pas un autre verify --train.
    const arbreTrain = git(["rev-parse", `${t.brancheTrain}^{tree}`], { tolerer: true }).out;
    if (echec.arbre !== arbreTrain) throw new Error(`dernier échec enregistré pour un autre code que le train ${t.id} : relancer « node scripts/verify.mjs --train » sur sa branche.`);
    const embarques = t.wagons.filter((w) => w.statut === "embarque");
    const specsConnues = lignes(git(["ls-files", "tests/e2e/*.spec.ts"]).out).map(specName);
    const importsDe = (fichier) => (fs.existsSync(fichier) ? importsRelatifs(fichier, fs.readFileSync(fichier, "utf8")) : []);
    const { fautifs, ambigus } = attribuer({ echecs: { e2e: echec.e2e, vitest: echec.vitest }, wagons: embarques.map((w) => ({ branche: w.branche, fichiers: fichiersDe(w.sha) })), specsConnues, importsDe });
    const interactions = [];
    if (ambigus.length) {
      // Rejeu des seuls tests ambigus, sur origin/main + chaque candidat (dans ce dossier, puis retour au train).
      const retour = brancheCourante();
      for (const { echec: e, candidats } of ambigus) {
        let reproduit = false;
        for (const branche of candidats) {
          const w = embarques.find((x) => x.branche === branche);
          const essai = `essai-${t.id}-${Date.now()}`;
          git(["switch", "-q", "-c", essai, "origin/main"]);
          let r;
          try {
            // Seul sur main, le wagon ne se fusionne pas : on ne peut rien rejouer, l'échec reste à départager à la main.
            if (!git(["merge", "--no-ff", "--no-edit", w.sha], { tolerer: true }).ok) {
              git(["merge", "--abort"], { tolerer: true });
              continue;
            }
            r = spawnSync("node", ["scripts/verify.mjs", "--seulement", e.cle], { stdio: "inherit" });
          } finally {
            // Quoi qu'il arrive (conflit, verify interrompu), le dossier revient sur le train et l'essai disparaît.
            git(["switch", "-q", "--discard-changes", retour], { tolerer: true });
            git(["branch", "-q", "-D", essai], { tolerer: true });
          }
          if (r.status !== 0) {
            fautifs.set(branche, [...(fautifs.get(branche) ?? []), e]);
            reproduit = true;
          }
        }
        if (!reproduit) interactions.push(e);
      }
    }
    for (const [branche, echecs] of fautifs) {
      Object.assign(t.wagons.find((w) => w.branche === branche), { statut: "de-cote", raison: `tests en échec : ${echecs.map((e) => `${e.cle} › ${e.test}`).join(" ; ")}`, echecs });
    }
    if (interactions.length) {
      t.raison = `interaction entre wagons : ${interactions.map((e) => `${e.cle} › ${e.test}`).join(" ; ")}`;
      changerEtat(t, "echec");
    }
    avecVerrou(() => {
      for (const w of t.wagons.filter((x) => x.statut === "de-cote")) mettreDeCote(w);
      ecrireTrain(t);
    });
    console.log(JSON.stringify({ deCote: [...fautifs.keys()], interactions }, null, 2));
    if (interactions.length) console.log("Aucun wagon seul ne reproduit l'échec : train en échec, prévenir l'utilisateur.");
    else if (fautifs.size) console.log(`Suite : « assembler --train ${t.id} » (sans les fautifs), revérifier (ciblé), livrer, puis reprendre les fautifs.`);
  },

  maj() {
    avecVerrou(() => {
      const t = lireTrain(opts.train);
      if (typeof opts.etat === "string") changerEtat(t, opts.etat);
      for (const cle of ["pr", "preview", "prod", "raison"]) if (typeof opts[cle] === "string") t[cle] = opts[cle];
      ecrireTrain(t);
      console.log(`Train ${t.id} : ${t.etat}${t.pr ? `, PR ${t.pr}` : ""}${t.preview ? `, preview ${t.preview}` : ""}${t.prod ? `, prod ${t.prod}` : ""}.`);
    });
  },

  rapport() {
    const t = lireTrain(opts.train);
    const debut = new Date(t.historique[0].date);
    const fin = new Date(t.historique.at(-1).date);
    const instables = lireInstables(dossierVerif);
    console.log(JSON.stringify({
      train: t.id,
      etat: t.etat,
      niveau: t.niveau,
      duree_min: Math.round((fin - debut) / 60_000),
      etapes: t.historique.map((h) => `${h.date.slice(11, 16)} ${h.etat}`),
      livres: t.wagons.filter((w) => w.statut === "embarque").map((w) => w.branche),
      deCote: t.wagons.filter((w) => w.statut === "de-cote").map((w) => ({ branche: w.branche, raison: w.raison })),
      pr: t.pr,
      prod: t.prod,
      instables: instables.map((i) => `${i.occurrences}× ${i.fichier} › ${i.test}`),
    }, null, 2));
  },

  suivant() {
    actions.nettoyer({ silencieux: true });
    const file = lireFile();
    const prets = file.filter((e) => e.statut !== "de-cote");
    const deCote = file.filter((e) => e.statut === "de-cote");
    console.log(JSON.stringify({ prets: prets.map((e) => e.branche), deCote: deCote.map((e) => ({ branche: e.branche, worktree: e.worktree, raison: e.raison, echecs: e.echecs })) }, null, 2));
    console.log(prets.length ? "Tâches prêtes : « monter » pour le train suivant." : deCote.length ? "Reprendre les tâches mises de côté." : "File vide.");
  },

  ranger() {
    const t = lireTrain(opts.train);
    if (t.etat !== "termine") throw new Error(`train ${t.id} à l'état « ${t.etat} » : ranger seulement après « termine ».`);
    for (const w of t.wagons.filter((x) => x.statut === "embarque")) fs.rmSync(fichierFile(w.branche), { force: true });
    const r = spawnSync("node", [path.join(process.env.USERPROFILE ?? process.env.HOME ?? "", ".claude", "scripts", "ranger-worktrees.mjs"), git(["rev-parse", "--show-toplevel"]).out], { encoding: "utf8" });
    console.log(`File vidée des tâches livrées.${r.stdout?.trim() ? `\n${r.stdout.trim()}` : ""}`);
  },

  nettoyer({ silencieux = false } = {}) {
    git(["fetch", "-q", "origin", "main"], { tolerer: true });
    const bilan = [];
    avecVerrou(() => {
      for (const e of lireFile()) {
        if (dejaDansMain(e.sha)) {
          fs.rmSync(fichierFile(e.branche), { force: true });
          bilan.push(`file : ${e.branche} retirée (déjà dans main)`);
        }
      }
      for (const t of trains().filter((x) => !ETATS_TERMINAUX.has(x.etat))) {
        // Ancien format (avant la refonte) muet depuis plus d'une heure : clos, ses tâches restent dans la file. Encore
        // vivant (battement récent) : sa session le mène au bout ; d'ici là, le nouveau train attend (pid inconnu → passager).
        const muetDepuis = Date.now() - new Date(t.battement ?? t.cree ?? 0).getTime();
        if (t.version !== 2 && muetDepuis > 60 * 60_000) {
          ecrireJson(fichierTrain(t.id), { ...t, etat: "annule", raison: "format d'avant la refonte du circuit" });
          bilan.push(`train ${t.id} : ancien format, annulé`);
        }
      }
    });
    if (!silencieux) console.log(bilan.join("\n") || "Rien à nettoyer.");
  },

  etat() {
    if (typeof opts.train === "string") return console.log(JSON.stringify(lireTrain(opts.train), null, 2));
    const enCours = trains().filter((t) => !ETATS_TERMINAUX.has(t.etat));
    console.log(enCours.length ? JSON.stringify(enCours, null, 2) : "Aucun train en cours.");
    const file = lireFile();
    console.log(`File : ${file.length ? file.map((e) => `${e.branche} (${e.statut})`).join(", ") : "vide"}.`);
  },
};

/** Wagon mis de côté : remis dans la file avec sa raison et ses échecs, à corriger puis remettre « pret ». */
function mettreDeCote(w) {
  const f = fichierFile(w.branche);
  const entree = fs.existsSync(f) ? lireJson(f) : { branche: w.branche, sha: w.sha, worktree: w.worktree, contexte: w.contexte, test: w.test };
  ecrireJson(f, { ...entree, statut: "de-cote", raison: w.raison, echecs: w.echecs ?? [] });
}
const pidSessionConnu = (resultat) => !resultat.train || resultat.role === "passager" || resultat.train.conducteur?.pid != null;

if (!actions[commande]) {
  console.error(`Commande inconnue « ${commande ?? ""} ». Voir l'en-tête de scripts/train.mjs.`);
  process.exit(2);
}
try {
  if (["pret", "monter"].includes(commande)) actions.nettoyer({ silencieux: true });
  actions[commande]();
} catch (erreur) {
  console.error(`Erreur : ${erreur.message}`);
  process.exit(2);
}
