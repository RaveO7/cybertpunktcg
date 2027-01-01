"""Dit si une annonce vend des cartes ou du scellé du Cyberpunk TCG, et de quel type d'article il s'agit."""

import re
import unicodedata


def simple(texte):
    """Minuscules sans accent ni ponctuation, pour comparer un titre libre."""
    sans_accent = "".join(c for c in unicodedata.normalize("NFKD", texte or "") if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9#βα]+", " ", sans_accent.lower()).strip()


CYBERPUNK = re.compile(r"\bcyber ?punks?\b|\bcyberpunk\w*|\bnight city\b|\bedgerunners?\b")
JEU = re.compile(
    r"\b(tcg|tgc|ctg|jcc|ccg|trading cards?|welcome to (the )?night city|wtnc|wnc|sd01|ms01|weirdco|night city brawl|"
    r"box ?toppers?|pre ?(?:re)?lease|avant premiere|embracing power|the heist|burn bright)\b"
)
CARTE = re.compile(
    r"\b(cartes?|cards?|karten?|carta|cartas|carte|kaart(en)?|kart[ay]?|lots?|lotto|lote|bundle|bulk|set|playset|deck|decks|"
    r"boosters?|busta|buste|bustine|sobres?|display|displays|box|boite|case|kit|blister|etb|foil|holo|iconic|iconique|"
    r"epic|epique|secrete?|secret rare|rare|legend|legende|promo|alpha|beta|retail|playmat|tapis|sleeves?|topper|x ?\d+|\d+ ?x|\d{3})\b"
)
# Autres objets de la licence, et autres jeux de cartes qui citent « cyberpunk ».
AUTRE_OBJET = re.compile(
    r"\b(ps ?[345]|playstation|xbox|switch|steam|pc|jeux? video|video ?game|steelbook|collector s? ?edition|edition collector|"
    r"figurines?|figure|funko|pop|statue|lego|mega|nendoroid|manga|livres?|book|artbook|art book|comics?|bd|roman|"
    r"jeu de roles?|jdr|rpg|cyberpunk red|dvd|blu ?ray|vinyle?|cd|poster|affiche|t ?shirt|tee ?shirt|hoodie|sweat|veste|jacket|"
    r"pantalon|jupe|robe|lunettes|sunglasses|casque|masque|mask|montre|bague|collier|chaussures?|baskets?|bottes|sac|"
    r"carte graphique|rtx|gtx|ssd|ordinateur|souris|clavier|manette|controller|mug|tasse|katana|lampe|led|neon|cosplay|"
    r"porte cles?|keychain|autocollants?|puzzle|jeu de plateau|board ?game|gangs of night city|bicycle|jeu de cartes bicycle|"
    r"tarot|poker|carte 3d|sculpture|skull|modulo|prop|guia|guide|phone tab|familles et parias|blue ray|lcd|core box|biopod|quadra|sweater|carte postale|cartes postales|steam ?key|dlc|briquet|zippo|panini|cartes? sd)\b"
)
AUTRE_JEU = re.compile(
    r"\b(pokemon|yu ?gi ?oh|yugioh|magic|mtg|one piece|lorcana|digimon|dragon ball|naruto|riftbound|weiss|union arena|"
    r"star wars|altered|flesh and blood|neuroscape|battleborn|netrunner|topps|hearthstone|gundam|final fantasy|force of will|"
    r"metazoo|sorcery|grand archive|fab|kakawow|universus|keyforge|vampire|marvel|goat|catch|shadowrun|ghost in the shell|akira|goddess story|steve jackson|hololive|cybercel|initial d|magical girls|wwe|nba|football|adrenalyn)\b"
)
# Accessoire du jeu : gardé, mais rangé à part.
ACCESSOIRE = re.compile(r"\b(play ?mat|tapis|sleeves?|proteges? cartes?|deck ?box|boite a deck|binder|classeur|portfolio|toploader|token|jetons?|gig dice|(plateau|tour) a des|dice|pin|pins|coin)\b")

# Accessoire même quand le titre parle de cartes (« deck box 50+ cartes »), de boosters ou de decks.
ACCESSOIRE_SUR = re.compile(r"\b(deck ?box|boite a deck|porta deck|plateau a des|tour a des|roll ?up|kakemono|displate|dadi|tapete|play ?mat)\b")

SCELLE = [
    ("case", re.compile(r"\b(case(?!.*\b(?:starter|ki[tf]s?)\b)|6 (booster )?(box|boxes|displays?))\b")),
    ("kit", re.compile(r"\bki[tf]s? ap\b|\bcaja pre ?(?:re)?lease\b|\b(pre ?(?:re)?lease|avant premiere|event|alpha|pledge)\b.{0,20}\b(kits?|pack|box|boite|sealed)\b|\bkits?\b.{0,20}\b(pre ?(?:re)?lease|avant premiere|alpha|event)\b")),
    ("display", re.compile(r"\b(displays?|booster ?box(es)?|box (de )?(24|36)|boite (de )?(24|36)|boite de boosters?|beta box|retail box|caja|(24|36) (boosters?|buste|bustine|sobres|packs|pacchetti)|boosters? (24|36))\b")),
    ("starter", re.compile(r"\b(starters?|deck de demarrage|decks? demarrage|starterdeck|theme deck|demo decks?|decks? demo|mazzo demo|(embracing power|the heist|le casse)\b.*\b(decks?|demo)|(decks?|demo)\b.*\b(embracing power|the heist|le casse))\b")),
    ("booster", re.compile(r"\b(boosters?|busta|buste|bustine|sobres?|packs?|blisters?)\b")),
]
# Mots d'un article ouvert ou d'une carte seule tirée d'un produit.
OUVERT = re.compile(r"\b(ouverts?|ouverte|opened|vide|empty|sans booster|box ?toppers?|from|issue?s? d)\b")
LOT = re.compile(r"\b(lots?|lotto|lote|bundle|bulk|sets?|playsets?|collection|cartes|cards|karten|carte miste|x ?\d+|\d+ ?x|\d{2,4} ?(cartes?|cards?|karten))\b")
# « The Heist » et « Embracing Power » sont aussi des cartes : un numéro de carte à côté le dit.
NUMERO = re.compile(r"(^|[^0-9])[bβaα]?\d{3}[ab]?($|[^0-9])")
CARTES_EN_VRAC = re.compile(r"\b\d{2,3} (cartes?|cards?|carte|cartas|karten)\b")
SCELLE_DIT = re.compile(r"\b(scelle\w*|sealed|sigillat\w*|sellad\w*|versiegelt|non ouverts?)\b")


class Pertinence:
    """`noms` : noms (français et anglais) des cartes du catalogue, assez longs pour ne pas être des mots courants."""

    def __init__(self, noms):
        propres = sorted({simple(n) for n in noms if len(simple(n)) >= 7}, key=len, reverse=True)
        self.nom_de_carte = re.compile(r"\b(" + "|".join(map(re.escape, propres)) + r")\b")

    def nomme(self, titre):
        """Nom de carte dans un titre déjà simplifié, sauf ceux qui sont aussi des noms de decks."""
        return any(nom not in ("the heist", "le casse", "embracing power") for nom in self.nom_de_carte.findall(titre))

    def garde(self, a, description=""):
        titre = simple(a["titre"])
        tout = f"{titre} {simple(description)}"
        jeu = bool(JEU.search(titre))
        if AUTRE_JEU.search(titre) and not re.search(r"\bcyber ?punk (tcg|tgc|jcc)\b", titre):
            return False
        if AUTRE_OBJET.search(titre) and not jeu:
            return False
        cyber = bool(CYBERPUNK.search(titre)) or a.get("marque") in ("Cyberpunk", "Weird Co")
        carte = bool(self.nom_de_carte.search(titre))
        rayon = a.get("categorie") == "Cartes à collectionner" or a.get("produit") == "Jeux de cartes"
        if jeu and (cyber or carte):
            return True
        if rayon and (cyber or carte):
            return True
        # Hors du rayon cartes, Vinted mêle vêtements et déco : le nom du jeu y est exigé.
        if a["source"] == "leboncoin" and cyber and CARTE.search(titre):
            return True
        # Titre muet : la description, si elle est connue, tranche.
        return bool(rayon and CYBERPUNK.search(tout) and JEU.search(tout))


def type_article(a, pertinence):
    """« carte », « lot », « scelle:<format> » ou « accessoire », d'après le titre."""
    titre = simple(a["titre"])
    if ACCESSOIRE_SUR.search(titre) or re.match(r"(lot de )?dés\b", a["titre"].lower()):
        return "accessoire"
    if SCELLE_DIT.search(titre) or not OUVERT.search(titre):
        for format_, motif in SCELLE:
            if not motif.search(titre):
                continue
            # « Goro Takemura, promo du kit » vend la carte, pas le kit ; « 29 cartes sorties de booster », un lot.
            if format_ in ("starter", "booster", "kit") and (NUMERO.search(titre) or pertinence.nomme(titre) or CARTES_EN_VRAC.search(titre)):
                break
            return f"scelle:{format_}"
    if ACCESSOIRE.search(titre) and not LOT.search(titre):
        return "accessoire"
    return "lot" if LOT.search(titre) else "carte"
