// Page des annonces : filtres, fiche, favoris et notes. Données dans offres.json (page.py), suivi dans la base de la page.
{
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const plain = (v) => String(v ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replaceAll("β", "b");
  const eur = (n) => (n == null ? "—" : n.toLocaleString("fr-FR", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }) + " €");
  const jour = (iso, long) => new Date(iso).toLocaleDateString("fr-FR", long ? { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short" });
  const JOUR = 864e5;
  const PAS = 48;

  const VERDICTS = { affaire: "Bonne affaire", bon_prix: "Sous la cote", a_verifier: "À vérifier", marche: "Prix du marché", negocier: "À négocier", lot_partiel: "Lot, cote partielle", cher: "Trop cher", sans_cote: "Sans cote" };
  const TYPES = { carte: "Carte", lot: "Lot", display: "Display", booster: "Booster", starter: "Starter", kit: "Kit", case: "Case", accessoire: "Accessoire" };
  const SITES = { vinted: "Vinted", leboncoin: "Leboncoin" };
  const EDITIONS = { retail: "Retail", beta: "Bêta", alpha: "Alpha", promo: "Promo, tournoi", demo: "Démo", inconnue: "Non précisée" };
  const LANGUES = { fr: "Français", en: "Anglais", inconnue: "Non précisée" };
  const RARETES = { iconic: "Iconic", secret: "Secret", nova: "Nova, promo", epic: "Epic", rare: "Rare", commune: "Commune, peu commune" };
  const CONFIANCES = { sure: "Sûre", probable: "Probable", incertaine: "Incertaine" };
  const ALERTES = { reservee: "Réservée", recherche: "Recherche, pas une vente", non_officielle: "Non officielle", a_l_unite: "Prix à l'unité ?", gradee: "Gradée", precommande: "Précommande", abimee: "Défaut signalé", scelle_non_dit: "Scellé à confirmer", echange: "Échange possible" };
  const STATUTS = { "": "À étudier", contacte: "Vendeur contacté", offre: "Offre envoyée", accepte: "Offre acceptée", achete: "Achetée", refuse: "Refusée", ecartee: "Écartée" };
  const TRIS = { interet: "Meilleur intérêt", recent: "Plus récentes", ecart: "Plus gros gain en €", remise: "Plus grosse remise en %", prixA: "Prix croissant", prixD: "Prix décroissant", coteD: "Cote la plus haute", carte: "Prix par carte (lots)", booster: "Prix par booster", desir: "Plus mises en favori sur Vinted" };
  const DATES = { "": "Toutes", 1: "24 heures", 3: "3 jours", 7: "7 jours", 30: "30 jours" };

  const VIDE = { q: "", site: [], type: [], verdict: [], ed: [], lg: [], ra: [], cf: [], pMin: "", pMax: "", cMin: "", gMin: "", rMin: "", carteMax: "", boosterMax: "", date: "", etat: "", dep: "", vendeur: "", pr: "", statut: "", lv: false, ng: false, baisse: false, notes: false, propre: true, nouv: false, favs: false, tri: "interet" };
  const RAPIDES = [
    ["Tout voir", {}],
    ["Nouvelles du dernier relevé", { nouv: true, tri: "interet" }],
    ["Bonnes affaires", { verdict: ["affaire", "bon_prix"], tri: "ecart" }],
    ["Scellé", { type: ["display", "booster", "starter", "kit", "case"], tri: "interet" }],
    ["Displays, du moins cher au booster", { type: ["display", "case"], tri: "booster" }],
    ["Iconic et Secret", { ra: ["iconic", "secret"], tri: "interet" }],
    ["À négocier, cote 10 € et plus", { verdict: ["negocier", "marche"], cMin: "10", tri: "remise" }],
    ["À vérifier à l'œil", { verdict: ["a_verifier"], tri: "ecart" }],
    ["Gros lots, prix par carte", { type: ["lot"], tri: "carte" }],
    ["Nouvelles, 3 jours", { date: "3", tri: "recent" }],
    ["Sans cote, à identifier", { verdict: ["sans_cote"], type: ["carte", "lot"], tri: "recent" }],
  ];

  let offres = [];
  let parCle = new Map();
  let entete = {};
  let f = { ...VIDE };
  let liste = [];
  let montre = PAS;
  let base = null;
  let recherches = [];
  const suivi = new Map();

  // ---- Calculs ----
  const total = (o) => o.tot ?? o.p;
  const rarete = (r) => (!r ? null : /iconic/i.test(r) ? "iconic" : /secret/i.test(r) ? "secret" : /nova|promo/i.test(r) ? "nova" : /epic/i.test(r) ? "epic" : /^rare/i.test(r) ? "rare" : "commune");
  /** Frais de l'acheteur : Vinted prend 0,70 € et 5 % ; ceux de Leboncoin sont lus sur l'annonce. */
  const sansFrais = (o, t) => (o.site === "vinted" ? (t - 0.7) / 1.05 : t - (total(o) - o.p));

  function conseil(o) {
    if (o.res || o.al?.includes("reservee")) return { mot: "Réservée ou achat en cours : à garder en favori si la vente échoue." };
    if (o.al?.includes("recherche")) return { mot: "Le vendeur cherche à acheter, il ne vend pas." };
    if (o.co == null) return { mot: "Pas de cote : demandez la liste des cartes ou plus de photos avant de proposer un prix." };
    if (o.v === "a_verifier" && (o.al.includes("a_l_unite") || o.li.length > 2)) return { mot: "Le prix est peut-être celui d'une seule carte : demandez ce qui est compris." };
    if (o.v === "a_verifier" && o.al.includes("scelle_non_dit")) return { mot: "Rien ne dit qu'il est encore scellé : demandez-le, la cote vaut pour un produit fermé." };
    if (o.v === "a_verifier") return { mot: o.cf === "incertaine" ? "Tirage incertain : faites confirmer le numéro et l'édition avant d'acheter." : "Prix très bas pour cette cote : vérifiez que c'est la bonne carte, et une vraie." };
    const autre = o.al_p?.[0];
    const ailleurs = autre && !o.pt ? autre[1] * (o.li[0][6] || 1) : Infinity;
    const vise = Math.min(0.85 * o.co, ailleurs);
    const offre = Math.max(0, Math.floor(sansFrais(o, vise) * 2) / 2);
    if (o.p <= offre) return { mot: "Déjà sous l'offre conseillée : achetez sans négocier.", offre: o.p, achat: true };
    if (offre < 1) return { mot: "Carte à très faible valeur : intéressante seulement dans un lot." };
    if (offre < 0.6 * o.p) return { mot: `Il faudrait descendre à ${eur(offre)}, soit −${Math.round(100 * (1 - offre / o.p))} % : passez, ou proposez sans y compter.`, offre };
    return { mot: `Proposez ${eur(offre)} (−${Math.round(100 * (1 - offre / o.p))} %)${ailleurs < 0.85 * o.co ? ", le prix du même article ailleurs" : ""}.`, offre };
  }

  function message(o, c) {
    const nom = o.li?.length === 1 ? o.li[0][0] + (o.li[0][1] ? ` (${o.li[0][1]})` : "") : `« ${o.t} »`;
    if (o.co == null || o.v === "a_verifier") return o.li.length > 2 ? `Bonjour, votre annonce « ${o.t} » m'intéresse. Le prix est-il pour toutes les cartes de la photo ? Merci !` : `Bonjour, votre annonce « ${o.t} » m'intéresse. Pourriez-vous m'indiquer le numéro et l'édition de la carte, ou m'envoyer une photo nette recto et verso ? Merci !`;
    if (c.achat) return `Bonjour, votre annonce « ${o.t} » m'intéresse au prix demandé. Est-elle toujours disponible ?`;
    if (!c.offre) return `Bonjour, votre annonce « ${o.t} » est-elle toujours disponible ?`;
    return `Bonjour, votre annonce pour ${nom} m'intéresse. Sur Cardmarket, le prix tendance est d'environ ${eur(o.co)}${o.ba ? ` et le moins cher est à ${eur(o.ba)}` : ""}. Accepteriez-vous ${eur(c.offre)} ? Je peux payer tout de suite. Merci !`;
  }

  function preparer(o) {
    o.site = o.k[0] === "v" ? "vinted" : "leboncoin";
    o.al ??= [];
    o.li ??= [];
    o.gain = o.co == null ? null : o.co - total(o);
    o.pct = o.co ? Math.round(100 * (1 - total(o) / o.co)) : null;
    // Vue pour la première fois au dernier relevé de son site.
    o.nouv = o.vu === entete.releves[o.site].date;
    o.rar = rarete(o.ra);
    o.parCarte = o.ty === "lot" && o.nc > 1 ? total(o) / o.nc : null;
    o.parBooster = o.nb ? total(o) / o.nb : null;
    o.txt = plain([o.t, o.ds, o.vi, o.dp, o.et, ...o.li.map((l) => `${l[0]} ${l[7]} ${l[1]} ${l[2]} ${l[4]}`)].join(" "));
    return o;
  }

  // ---- Filtres ----
  const nombre = (v) => (v === "" ? null : Number(String(v).replace(",", ".")));
  const dans = (choix, v) => choix.length === 0 || choix.includes(v ?? "inconnue");

  function passe(o, sauf) {
    const s = suivi.get(o.k);
    if (f.favs && !s?.favori) return false;
    if (f.notes && !s?.note) return false;
    if (f.statut && (s?.statut ?? "") !== f.statut) return false;
    if (!f.statut && !f.favs && s?.statut === "ecartee") return false;
    if (f.propre && (o.res || o.al.some((a) => a === "reservee" || a === "recherche" || a === "non_officielle"))) return false;
    if (sauf !== "site" && !dans(f.site, o.site)) return false;
    if (sauf !== "type" && !dans(f.type, o.ty)) return false;
    if (sauf !== "verdict" && !dans(f.verdict, o.v)) return false;
    if (sauf !== "ed" && !dans(f.ed, o.ed)) return false;
    if (sauf !== "lg" && !dans(f.lg, o.lg)) return false;
    if (sauf !== "ra" && !dans(f.ra, o.rar)) return false;
    if (sauf !== "cf" && f.cf.length && (o.co == null || !f.cf.includes(o.cf))) return false;
    const t = total(o);
    const [pMin, pMax, cMin, gMin, rMin, carteMax, boosterMax] = ["pMin", "pMax", "cMin", "gMin", "rMin", "carteMax", "boosterMax"].map((n) => nombre(f[n]));
    if ((pMin != null && t < pMin) || (pMax != null && t > pMax)) return false;
    if ((cMin != null && !(o.co >= cMin)) || (gMin != null && !(o.gain != null && o.gain >= gMin)) || (rMin != null && !(o.pct != null && o.pct >= rMin))) return false;
    if ((carteMax != null && !(o.parCarte != null && o.parCarte <= carteMax)) || (boosterMax != null && !(o.parBooster != null && o.parBooster <= boosterMax))) return false;
    if (f.date && !(o.d && Date.now() - new Date(o.d) <= f.date * JOUR)) return false;
    if (f.etat && o.et !== f.etat) return false;
    if (f.dep && o.dp !== f.dep) return false;
    if (f.vendeur && (f.vendeur === "pro") !== !!o.pro) return false;
    if (f.lv && o.site === "leboncoin" && !o.lv) return false;
    if (f.ng && !(o.site === "vinted" || o.ng)) return false;
    if (f.baisse && !(o.pa > o.p)) return false;
    if (f.nouv && !o.nouv) return false;
    for (const mot of plain(f.q).split(/\s+/).filter(Boolean)) {
      if (mot[0] === "-" && mot.length > 1 ? o.txt.includes(mot.slice(1)) : !o.txt.includes(mot)) return false;
    }
    return true;
  }

  const RANG = { affaire: 0, bon_prix: 1, a_verifier: 2, negocier: 3, marche: 3, lot_partiel: 4, sans_cote: 5, cher: 6 };
  const bas = (v) => v ?? Infinity;
  const haut = (v) => v ?? -Infinity;
  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const TRI = {
    interet: (a, b) => RANG[a.v] - RANG[b.v] || cmp(haut(b.v === "cher" || b.v === "negocier" || b.v === "marche" ? b.co : b.gain), haut(a.v === "cher" || a.v === "negocier" || a.v === "marche" ? a.co : a.gain)),
    recent: (a, b) => cmp(b.d ?? "", a.d ?? "") || cmp(Number(b.k.slice(1)), Number(a.k.slice(1))),
    ecart: (a, b) => cmp(haut(b.gain), haut(a.gain)),
    remise: (a, b) => cmp(haut(b.pct), haut(a.pct)),
    prixA: (a, b) => total(a) - total(b),
    prixD: (a, b) => total(b) - total(a),
    coteD: (a, b) => cmp(haut(b.co), haut(a.co)),
    carte: (a, b) => cmp(bas(a.parCarte), bas(b.parCarte)),
    booster: (a, b) => cmp(bas(a.parBooster), bas(b.parBooster)),
    desir: (a, b) => (b.fa ?? 0) - (a.fa ?? 0),
  };

  // ---- Affichage ----
  const photo = (o, tag, attrs) => {
    if (!o.im) return `<${tag} class="ph" ${attrs}>Pas de photo</${tag}>`;
    const [planche, i] = o.im;
    return `<${tag} class="ph" ${attrs} style="background-image:url(photos/${Number(planche)}.webp);background-position:${((i % 6) * 100) / 5}% ${(Math.floor(i / 6) * 100) / 7}%"></${tag}>`;
  };
  const COEUR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7.5-4.6-9.3-9.2C1.4 7.300 3.600 4 7 4c2.100 0 3.900 1.200 5 3 1.100-1.800 2.900-3 5-3 3.400 0 5.600 3.300 4.300 6.800C19.500 15.400 12 20 12 20z"/></svg>';
  const coeur = (o) => `<button class="coeur" data-fav="${esc(o.k)}" aria-pressed="${!!suivi.get(o.k)?.favori}" aria-label="Favori">${COEUR}</button>`;
  const quand = (o) => (o.d ? `${o.de ? "vers le" : "le"} ${jour(o.d)}` : "il y a plus de 10 jours");
  const lien = (o) => (String(o.u).startsWith("https://") ? esc(o.u) : "#");

  function ecart(o) {
    if (o.co == null) return "";
    const max = Math.max(total(o), o.co);
    const signe = o.gain >= 0 ? `<b class="p">${eur(o.gain)} sous la cote (−${o.pct} %)</b>` : `<b class="m">${eur(-o.gain)} au-dessus (+${-o.pct} %)</b>`;
    return `<div class="ec">Cote ${o.pt ? "des cartes vues" : ""} <b>${eur(o.co)}</b> · ${signe}<div class="jauge" title="Barre : prix total. Trait rouge : cote."><i style="width:${(100 * total(o)) / max}%"></i><u style="left:calc(${(100 * o.co) / max}% - 3px)"></u></div></div>`;
  }

  function faits(o) {
    const l = [];
    if (o.parBooster) l.push(`<b>${eur(Math.round(100 * o.parBooster) / 100)} le booster</b>`);
    if (o.parCarte) l.push(`<b>${eur(Math.round(100 * o.parCarte) / 100)} la carte</b> (${o.nc})`);
    if (o.pa) l.push(o.pa > o.p ? `<b class="vert">Baisse : ${eur(o.pa)} avant</b>` : `<b class="rouge">Hausse : ${eur(o.pa)} avant</b>`);
    if (o.et) l.push(esc(o.et));
    l.push(`Publiée ${quand(o)}`);
    if (o.vi) l.push(esc(o.vi));
    if (o.site === "leboncoin") l.push(o.lv ? "Livraison" : "Main propre");
    if (o.nv) l.push(`Vendeur ${o.nv.toLocaleString("fr-FR")}/5 (${o.av ?? 0} avis)`);
    if (o.pro) l.push("Professionnel");
    if (o.fa) l.push(`${o.fa} favoris Vinted`);
    if (o.al_n) l.push(`${o.al_n} autre${o.al_n > 1 ? "s" : ""}, dès ${eur(o.al_p[0][1])}`);
    return l.map((x) => `<span>${x}</span>`).join("");
  }

  const badges = (o) =>
    (o.nouv ? '<span class="b negocier">Nouvelle</span>' : "") +
    `<span class="b ${o.v}">${VERDICTS[o.v]}</span><span class="b">${TYPES[o.ty] ?? esc(o.ty)}</span>` +
    (o.res ? '<span class="b cher">Achat en cours</span>' : "") +
    o.al.map((a) => `<span class="b">${ALERTES[a]}</span>`).join("");

  function carte(o) {
    const s = suivi.get(o.k);
    const nom = o.li.length === 1 ? `${o.li[0][6] > 1 ? o.li[0][6] + " × " : ""}${o.li[0][0]}${o.li[0][1] ? " " + o.li[0][1] : ""}` : o.li.length ? `${o.li.length} cartes reconnues, dont ${o.li[0][0]}` : "";
    return `<article data-k="${esc(o.k)}" class="${s?.statut === "ecartee" ? "ecartee" : ""}">${photo(o, "button", `data-ouvre="${esc(o.k)}" aria-label="Voir le détail de ${esc(o.t)}"`)}<div class="et">${badges(o)}</div>${coeur(o)}
<div class="c"><h3>${esc(o.t)}</h3><div class="prix"><span class="n">${eur(total(o))}</span><span>${o.tot && o.tot !== o.p ? `${eur(o.p)} + frais, ` : ""}hors port · ${SITES[o.site]}</span></div>${ecart(o)}
${nom ? `<div class="s">${esc(nom)}${o.co != null && !o.sc ? ` · ${o.cf === "sure" ? "carte sûre" : o.cf === "probable" ? "carte probable" : "carte incertaine"}` : o.sc && o.cf === "incertaine" ? " · édition à confirmer" : ""}</div>` : ""}
<div class="faits">${faits(o)}</div><div class="of">${esc(conseil(o).mot)}</div>
${s?.statut ? `<div class="s"><b>${STATUTS[s.statut] ?? ""}</b>${s.offre ? ` · mon offre ${eur(Number(s.offre))}` : ""}</div>` : ""}${s?.note ? `<div class="no">${esc(s.note)}</div>` : ""}
<div class="bas"><button data-ouvre="${esc(o.k)}">Détail et notes</button><a class="bt" href="${lien(o)}" target="_blank" rel="noopener noreferrer">Voir l'annonce</a></div></div></article>`;
  }

  /** Favoris dont l'annonce n'est plus dans le relevé : vendue, retirée ou modifiée. */
  function disparus() {
    if (!f.favs) return "";
    return [...suivi]
      .filter(([k, s]) => s.favori && !parCle.has(k))
      .map(([k, s]) => `<article data-k="${esc(k)}"><div class="c"><h3>${esc(s.titre)}</h3><div class="prix"><span class="n">${eur(s.prix)}</span><span>dernier prix vu</span></div><div class="of">Absente du dernier relevé : sans doute vendue ou retirée.</div>${s.note ? `<div class="no">${esc(s.note)}</div>` : ""}<div class="bas"><button data-fav="${esc(k)}">Retirer</button>${String(s.url).startsWith("https://") ? `<a class="bt" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">Vérifier</a>` : ""}</div></div></article>`)
      .join("");
  }

  const GROUPES = [["site", "Site", SITES, "site"], ["type", "Type d'article", TYPES, "ty"], ["verdict", "Avis sur le prix", VERDICTS, "v"], ["ed", "Édition", EDITIONS, "ed"], ["lg", "Langue", LANGUES, "lg"], ["ra", "Rareté", RARETES, "rar"], ["cf", "Carte identifiée", CONFIANCES, "cf"]];
  const NOMBRES = { pMin: "Prix min €", pMax: "Prix max €", cMin: "Cote min €", gMin: "Gain min €", rMin: "Remise min %", carteMax: "Max € par carte", boosterMax: "Max € par booster" };
  const COCHES = { nouv: "Nouvelles du dernier relevé", propre: "Masquer réservées, recherches et copies", baisse: "Prix en baisse", lv: "Livraison possible", ng: "Offre possible en ligne", notes: "Avec une note" };
  const options = (o, v) => Object.entries(o).map(([k, t]) => `<option value="${esc(k)}"${k === v ? " selected" : ""}>${esc(t)}</option>`).join("");

  function dessinerFiltres() {
    const etats = [...new Set(offres.map((o) => o.et).filter(Boolean))].sort();
    const deps = [...new Set(offres.map((o) => o.dp).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
    const liste_ = (l, tout) => ({ "": tout, ...Object.fromEntries(l.map((x) => [x, x])) });
    const num = (n) => `<label>${NOMBRES[n]}<input id="f-${n}" data-n="${n}" type="text" inputmode="decimal" autocomplete="off"></label>`;
    const sel = (n, t, o) => `<label>${t}<select id="f-${n}" data-n="${n}">${options(o, "")}</select></label>`;
    $("filtres").innerHTML =
      `<fieldset><legend>Prix et cote</legend><div class="duo">${Object.keys(NOMBRES).map(num).join("")}</div></fieldset>` +
      GROUPES.map(([n, t]) => `<fieldset><legend>${t}</legend><div class="puces" id="g-${n}"></div></fieldset>`).join("") +
      `<fieldset><legend>Annonce</legend><div class="duo">${sel("date", "Publiée depuis", DATES)}${sel("vendeur", "Vendeur", { "": "Tous", part: "Particulier", pro: "Professionnel" })}</div>${sel("etat", "État déclaré", liste_(etats, "Tous"))}${sel("dep", "Département (Leboncoin)", liste_(deps, "Tous"))}${sel("statut", "Mon suivi", { "": "Tous sauf écartées", ...Object.fromEntries(Object.entries(STATUTS).slice(1)) })}</fieldset>` +
      `<fieldset><legend>Options</legend>${Object.entries(COCHES).map(([n, t]) => `<label class="coche"><input type="checkbox" id="f-${n}" data-n="${n}">${t}</label>`).join("")}</fieldset>` +
      `<fieldset><legend>Recherches enregistrées</legend><div class="rg"><input id="nomRecherche" aria-label="Nom de la recherche" placeholder="Nom" style="flex:1 1 110px"><button id="garder">Enregistrer</button></div><div class="puces" id="mesRecherches" style="margin-top:8px"></div></fieldset><button id="raz">Effacer les filtres</button>`;
    $("tri").innerHTML = options(TRIS, f.tri);
    $("rapides").innerHTML = RAPIDES.map(([t], i) => `<button data-rapide="${i}">${t}</button>`).join("");
  }

  function remplirChamps() {
    for (const el of document.querySelectorAll("[data-n]")) {
      if (el === document.activeElement) continue;
      if (el.type === "checkbox") el.checked = f[el.dataset.n];
      else el.value = f[el.dataset.n];
    }
    if (document.activeElement !== $("q")) $("q").value = f.q;
    $("tri").value = f.tri;
    $("favs").setAttribute("aria-pressed", f.favs);
  }

  function dessinerPuces() {
    for (const [n, , noms, champ] of GROUPES) {
      const c = {};
      // Le compte d'un groupe ignore ses propres choix : il dit ce qu'on trouverait en changeant.
      for (const o of offres) if (passe(o, n)) c[o[champ] ?? "inconnue"] = (c[o[champ] ?? "inconnue"] ?? 0) + 1;
      $(`g-${n}`).innerHTML = Object.entries(noms).filter(([k]) => c[k] || f[n].includes(k)).map(([k, t]) => `<button data-g="${n}" data-v="${k}" aria-pressed="${f[n].includes(k)}">${t} <small>${c[k] ?? 0}</small></button>`).join("");
    }
  }

  function dessinerActifs() {
    const p = [];
    for (const [n, , noms] of GROUPES) for (const v of f[n]) p.push([n, v, noms[v]]);
    for (const n in NOMBRES) if (f[n] !== "") p.push([n, "", `${NOMBRES[n]} : ${f[n]}`]);
    for (const n of ["etat", "dep"]) if (f[n]) p.push([n, "", f[n]]);
    if (f.date) p.push(["date", "", `Depuis ${DATES[f.date]}`]);
    if (f.vendeur) p.push(["vendeur", "", f.vendeur === "pro" ? "Professionnel" : "Particulier"]);
    if (f.statut) p.push(["statut", "", STATUTS[f.statut]]);
    for (const n of ["nouv", "baisse", "lv", "ng", "notes"]) if (f[n]) p.push([n, "", COCHES[n]]);
    if (f.q) p.push(["q", "", `« ${f.q} »`]);
    if (f.favs) p.push(["favs", "", "Favoris"]);
    $("actifs").innerHTML = p.map(([n, v, t]) => `<button data-ote="${n}" data-v="${esc(v)}" aria-label="Retirer ${esc(t)}">${esc(t)} ×</button>`).join("");
  }

  function dessinerListe() {
    $("grille").innerHTML = liste.slice(0, montre).map(carte).join("") + disparus();
    $("plus").hidden = montre >= liste.length;
    $("rien").hidden = $("grille").childElementCount > 0;
  }

  function maj(garder) {
    if (!garder) montre = PAS;
    liste = offres.filter((o) => passe(o)).sort(TRI[f.tri]);
    $("nb").innerHTML = `<b>${liste.length.toLocaleString("fr-FR")}</b> annonce${liste.length > 1 ? "s" : ""}`;
    $("favs").textContent = `Favoris (${[...suivi.values()].filter((s) => s.favori).length})`;
    remplirChamps();
    dessinerPuces();
    dessinerActifs();
    dessinerListe();
    try {
      localStorage.setItem("annonces-filtres", JSON.stringify(f));
    } catch {
      // Stockage du navigateur refusé : les filtres repartent de zéro à la prochaine visite, rien d'autre n'est perdu.
    }
  }

  function redessiner(k) {
    const el = document.querySelector(`article[data-k="${CSS.escape(k)}"]`);
    const o = parCle.get(k);
    if (el && o) el.outerHTML = carte(o);
    $("favs").textContent = `Favoris (${[...suivi.values()].filter((s) => s.favori).length})`;
  }

  // ---- Fiche ----
  let ouverte = null;
  function ouvrir(k) {
    const o = parCle.get(k);
    if (!o) return;
    ouverte = k;
    const s = suivi.get(k) ?? {};
    const c = conseil(o);
    const evol = o.co && o.m30 ? Math.round(100 * (o.co / o.m30 - 1)) : null;
    const kv = [
      ["Site", SITES[o.site] + (o.pro ? ", vendeur professionnel" : "")],
      ["Prix demandé", eur(o.p) + (o.pa ? ` (avant : ${eur(o.pa)})` : "")],
      ["Total avec frais", o.tot ? `${eur(o.tot)}, hors port` : null],
      ["Publiée", quand(o)],
      ["État déclaré", o.et],
      ["Emballage", o.em],
      ["Lieu", [o.vi, o.dp].filter(Boolean).join(", ")],
      ["Remise", o.site === "leboncoin" ? (o.lv ? "Livraison possible" : "Main propre seulement") : "Envoi Vinted"],
      ["Note du vendeur", o.nv ? `${o.nv.toLocaleString("fr-FR")}/5, ${o.av ?? 0} avis` : null],
      ["Favoris Vinted", o.fa ? `${o.fa} : ${o.fa >= 10 ? "article convoité, ne tardez pas" : "peu de concurrence"}` : null],
      ["Photos", o.np],
      ["Première fois vue", jour(o.vu)],
    ].filter(([, v]) => v);
    const autres = (o.al_p ?? []).map(([cle, prix]) => [parCle.get(cle), prix]).filter(([a]) => a);
    const q = o.li.length === 1 ? o.li[0][7] : null;
    $("fiche").innerHTML = `<button class="x" data-ferme aria-label="Fermer">×</button><div class="fi"><div>${photo(o, "div", 'role="img" aria-label="Photo de l\'annonce"')}
<div class="rg" style="margin-top:12px"><a class="bt" style="flex:1" href="${lien(o)}" target="_blank" rel="noopener noreferrer">Ouvrir sur ${SITES[o.site]}</a></div>
<h3>L'annonce</h3><dl class="kv">${kv.map(([a, b]) => `<dt>${a}</dt><dd>${esc(b)}</dd>`).join("")}</dl></div>
<div><h2>${esc(o.t)}</h2><div class="rg" style="margin:8px 0">${badges(o)}</div><div class="prix"><span class="n" style="font-size:34px">${eur(total(o))}</span></div>${ecart(o)}
<h3>Décision</h3><p style="margin:0 0 8px"><b>${esc(c.mot)}</b></p>
${o.co != null ? `<dl class="kv"><dt>Tendance Cardmarket</dt><dd>${eur(o.co)}</dd>${o.ba ? `<dt>Moins cher Cardmarket</dt><dd>${eur(o.ba)}${o.ba < total(o) ? " : moins cher que cette annonce" : ""}</dd>` : ""}${o.m30 ? `<dt>Moyenne 30 jours</dt><dd>${eur(o.m30)}${evol ? ` (la cote ${evol > 0 ? "monte" : "baisse"} de ${Math.abs(evol)} %)` : ""}</dd>` : ""}<dt>Identification</dt><dd>${CONFIANCES[o.cf]}${o.pt ? ", une partie du lot seulement" : ""}</dd></dl>` : ""}
<details><summary>Message prêt à envoyer</summary><textarea id="msg" rows="4" aria-label="Message au vendeur">${esc(message(o, c))}</textarea><button id="copier">Copier le message</button></details>
<h3>Mon suivi</h3><div class="suivi"><div class="rg"><button data-fav="${esc(k)}" id="ficheFav" aria-pressed="${!!s.favori}">${s.favori ? "Dans mes favoris" : "Mettre en favori"}</button><button data-ecarte="${esc(k)}">${s.statut === "ecartee" ? "Ne plus écarter" : "Écarter"}</button></div>
<div class="duo"><label>Étape<select id="sStatut">${options(STATUTS, s.statut ?? "")}</select></label><label>Mon offre €<input id="sOffre" inputmode="decimal" autocomplete="off" value="${esc(s.offre ?? "")}"></label></div>
<label>Mes notes<textarea id="sNote" rows="4" placeholder="Pourquoi elle m'intéresse, ce que je veux demander…">${esc(s.note ?? "")}</textarea></label><span class="s" id="sEtat" role="status">${base ? "Enregistré au fil de la saisie." : "Enregistrement indisponible ici : ouvrez la page connecté à claude.ai."}</span></div>
${o.li.length ? `<h3>${o.sc ? "Produit" : "Cartes reconnues"}</h3><table><thead><tr><th>Article</th><th>Cote</th></tr></thead><tbody>${o.li.map((l) => `<tr><td>${l[6] > 1 ? `${l[6]} × ` : ""}${esc(l[0])} ${esc(l[1] ?? "")}<br><span class="s">${esc([l[2], o.sc ? null : l[3]?.toUpperCase(), l[4]].filter(Boolean).join(" · "))}</span></td><td>${l[5] == null ? "—" : eur(l[5])}</td></tr>`).join("")}</tbody></table>${q ? `<p><a href="https://www.cardmarket.com/fr/Cyberpunk/Products/Search?searchString=${encodeURIComponent(q)}" target="_blank" rel="noopener noreferrer">Comparer sur Cardmarket</a></p>` : ""}` : ""}
${autres.length ? `<h3>Le même article ailleurs</h3><table><tbody>${autres.map(([a, prix]) => `<tr><td><button data-ouvre="${esc(a.k)}" style="text-align:left;width:100%">${esc(a.t)}<br><span class="s">${SITES[a.site]}${a.vi ? ", " + esc(a.vi) : ""}</span></button></td><td>${eur(prix)}</td></tr>`).join("")}</tbody></table>` : ""}
<h3>Description du vendeur</h3><p class="desc">${o.ds ? esc(o.ds) : "Non relevée : ouvrez l'annonce pour la lire."}</p></div></div>`;
    if (!$("fiche").open) $("fiche").showModal();
    $("fiche").scrollTop = 0;
  }

  // ---- Suivi : une fiche par annonce, écritures l'une après l'autre ----
  const enCours = new Map();
  const attente = new Map();
  const chemin = (k) => `suivi/${k}`;

  function dire(texte) {
    $("etat").textContent = texte;
    const e = $("sEtat");
    if (e) e.textContent = texte;
  }

  async function ecrire(doc, valeur) {
    if (enCours.has(doc)) {
      attente.set(doc, valeur);
      return;
    }
    enCours.set(doc, true);
    try {
      if (valeur === null) await base.doc(doc).delete();
      else await base.doc(doc).set(valeur);
      if (!attente.has(doc)) dire("Enregistré.");
    } catch (e) {
      dire(`Non enregistré : ${e?.message ?? "erreur"}. Réessayez.`);
    } finally {
      enCours.delete(doc);
      if (attente.has(doc)) {
        const suite = attente.get(doc);
        attente.delete(doc);
        void ecrire(doc, suite);
      }
    }
  }

  function changer(k, plus) {
    if (!base) {
      dire("Enregistrement indisponible : ouvrez la page connecté à claude.ai.");
      return false;
    }
    const o = parCle.get(k);
    const s = { ...suivi.get(k), ...plus, maj: new Date().toISOString() };
    if (o) Object.assign(s, { titre: o.t, prix: o.p, url: o.u });
    const vide = !s.favori && !s.note && !s.statut && !s.offre;
    if (vide) suivi.delete(k);
    else suivi.set(k, s);
    void ecrire(chemin(k), vide ? null : s);
    return true;
  }

  function favori(k) {
    if (!changer(k, { favori: !suivi.get(k)?.favori })) return;
    if (f.favs) maj(true);
    else redessiner(k);
    const b = $("ficheFav");
    if (b && ouverte === k) {
      const oui = !!suivi.get(k)?.favori;
      b.setAttribute("aria-pressed", oui);
      b.textContent = oui ? "Dans mes favoris" : "Mettre en favori";
    }
  }

  const minuteurs = {};
  const tantot = (nom, fn, ms) => {
    clearTimeout(minuteurs[nom]?.t);
    minuteurs[nom] = { fn, t: setTimeout(() => (delete minuteurs[nom], fn()), ms) };
  };
  /** Une saisie en attente part tout de suite : fiche fermée, onglet quitté. */
  const vider = () => {
    for (const [nom, { t, fn }] of Object.entries(minuteurs)) {
      clearTimeout(t);
      delete minuteurs[nom];
      fn();
    }
  };

  function dessinerRecherches() {
    $("mesRecherches").innerHTML = recherches.map((r) => `<button data-rech="${esc(r.id)}">${esc(r.nom)}</button><button data-suppr="${esc(r.id)}" aria-label="Supprimer ${esc(r.nom)}">×</button>`).join("");
  }

  // ---- Événements ----
  document.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const d = b.dataset;
    if (d.fav) favori(d.fav);
    else if (d.ouvre) {
      vider();
      ouvrir(d.ouvre);
    } else if ("ferme" in d) $("fiche").close();
    else if (d.ecarte) {
      if (changer(d.ecarte, { statut: suivi.get(d.ecarte)?.statut === "ecartee" ? "" : "ecartee" })) {
        $("fiche").close();
        maj(true);
      }
    } else if (d.g) {
      f[d.g] = f[d.g].includes(d.v) ? f[d.g].filter((v) => v !== d.v) : [...f[d.g], d.v];
      maj();
    } else if (d.ote) {
      f[d.ote] = Array.isArray(f[d.ote]) ? f[d.ote].filter((v) => v !== d.v) : VIDE[d.ote];
      maj();
    } else if (d.rapide) {
      f = { ...VIDE, ...structuredClone(RAPIDES[d.rapide][1]) };
      maj();
    } else if (d.rech) {
      f = { ...VIDE, ...structuredClone(recherches.find((r) => r.id === d.rech).filtres) };
      maj();
    } else if (d.suppr) {
      recherches = recherches.filter((r) => r.id !== d.suppr);
      dessinerRecherches();
      void ecrire(`recherches/${d.suppr}`, null);
    } else if (b.id === "raz") {
      f = { ...VIDE };
      maj();
    } else if (b.id === "favs") {
      f.favs = !f.favs;
      maj();
    } else if (b.id === "plus") {
      montre += PAS;
      dessinerListe();
    } else if (b.id === "ouvre") b.setAttribute("aria-expanded", $("filtres").classList.toggle("vu"));
    else if (b.id === "garder") {
      const nom = $("nomRecherche").value.trim();
      if (!base) dire("Enregistrement indisponible : ouvrez la page connecté à claude.ai.");
      else if (!nom) dire("Donnez un nom à la recherche.");
      else {
        const r = { id: `r${Date.now()}`, nom, filtres: structuredClone(f) };
        recherches.push(r);
        dessinerRecherches();
        $("nomRecherche").value = "";
        void ecrire(`recherches/${r.id}`, { nom, filtres: r.filtres });
      }
    } else if (b.id === "copier")
      navigator.clipboard.writeText($("msg").value).then(
        () => (b.textContent = "Message copié"),
        () => ($("msg").select(), (b.textContent = "Copiez le texte sélectionné")),
      );
  });
  $("fiche").addEventListener("click", (e) => e.target === $("fiche") && $("fiche").close());
  $("fiche").addEventListener("close", () => {
    vider();
    if (ouverte) redessiner(ouverte);
    ouverte = null;
  });
  document.addEventListener("input", (e) => {
    const el = e.target;
    const n = el.dataset.n;
    if (el.id === "q") tantot("q", () => ((f.q = el.value), maj()), 180);
    else if (n) {
      f[n] = el.type === "checkbox" ? el.checked : el.value;
      tantot("f", () => maj(), el.type === "text" ? 250 : 0);
    } else if (el.id === "tri") {
      f.tri = el.value;
      maj();
    } else if (el.id === "sNote" || el.id === "sOffre" || el.id === "sStatut") {
      const k = ouverte;
      const champ = { sNote: "note", sOffre: "offre", sStatut: "statut" }[el.id];
      const v = champ === "offre" ? el.value.replace(",", ".").replace(/[^\d.]/g, "") : el.value;
      dire("Enregistrement…");
      tantot(el.id, () => changer(k, { [champ]: v }), champ === "statut" ? 0 : 600);
    } else if (el.id === "carnetTexte") {
      if (!base) return dire("Enregistrement indisponible : ouvrez la page connecté à claude.ai.");
      dire("Enregistrement…");
      tantot("carnet", () => void ecrire("carnet/general", { texte: el.value }), 700);
    }
  });
  addEventListener("pagehide", vider);
  document.addEventListener("visibilitychange", () => document.hidden && vider());

  // ---- Démarrage ----
  async function brancher() {
    base = (await window.claude?.use?.("db")) ?? null;
    if (!base) return dire("Favoris et notes indisponibles ici : ouvrez la page connecté à claude.ai.");
    const echec = () => dire("Lecture des favoris impossible : rechargez la page.");
    base.collection("suivi").onSnapshot((snap) => {
      const change = snap.docs.length !== suivi.size || snap.docs.some((d) => d.data().maj !== suivi.get(d.id)?.maj);
      // Une écriture en route est plus fraîche que ce que la base renvoie.
      if (!change || enCours.size) return;
      suivi.clear();
      for (const d of snap.docs) suivi.set(d.id, { ...d.data() });
      maj(true);
    }, echec);
    base.collection("recherches").onSnapshot((snap) => {
      recherches = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      dessinerRecherches();
    }, echec);
    base.doc("carnet/general").onSnapshot((snap) => {
      if (snap.exists && document.activeElement !== $("carnetTexte")) $("carnetTexte").value = snap.data().texte ?? "";
    }, echec);
  }

  async function demarrer() {
    const lu = await (await fetch("offres.json")).json();
    [entete, ...offres] = lu;
    offres = offres.map(preparer);
    parCle = new Map(offres.map((o) => [o.k, o]));
    try {
      f = { ...VIDE, ...JSON.parse(localStorage.getItem("annonces-filtres") ?? "{}") };
    } catch {
      // Filtres illisibles ou stockage refusé : on part des filtres vides.
      f = { ...VIDE };
    }
    const de = (s) => offres.filter((o) => o.site === s).length.toLocaleString("fr-FR");
    const r = entete.releves;
    $("sous").textContent = `${de("vinted")} annonces Vinted et ${de("leboncoin")} Leboncoin, relevées le ${jour(r.vinted.date, true)}. Cotes Cardmarket du ${jour(entete.prix_du)}`;
    const n = (v) => offres.filter(v).length.toLocaleString("fr-FR");
    $("chiffres").innerHTML = [["Nouvelles", (o) => o.nouv], ["Bonnes affaires", (o) => o.v === "affaire" || o.v === "bon_prix"], ["À négocier", (o) => o.v === "negocier"], ["Scellés", (o) => o.sc]].map(([t, v]) => `<div><dt>${t}</dt><dd>${n(v)}</dd></div>`).join("");
    $("methode").textContent =
      "La cote est le prix tendance Cardmarket du tirage reconnu, dans le titre d'abord, sur la première photo sinon. Elle ne tient compte ni de l'état ni du port. « Sûre » : le titre nomme la carte et son tirage. « Probable » : la photo la montre nettement. « Incertaine » : plusieurs tirages possibles, le moins cher est retenu. Pour un lot, seules les cartes visibles comptent : c'est un minimum. L'offre conseillée vise 85 % de la cote frais compris, ou le même article moins cher ailleurs. Vinted ne donne pas la date de publication : elle est estimée d'après le numéro de l'annonce. Les descriptions Vinted ne sont connues que pour une partie des annonces.";
    dessinerFiltres();
    maj();
    await brancher();
  }
  demarrer().catch((e) => {
    $("sous").textContent = `Les annonces n'ont pas pu être chargées (${e.message}). Rechargez la page.`;
  });
}
