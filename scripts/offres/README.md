# Annonces Vinted et Leboncoin réunies

Relève les annonces Cyberpunk TCG (cartes et scellé) des deux sites, les cote et construit une page privée à filtrer (artifact claude.ai, avec favoris et notes). Usage personnel et local : jamais branché sur le site.

Depuis le dossier principal, avec le Python de `scripts/leboncoin/.venv` (dépendances : `scripts/vinted/requirements.txt`) et `DATABASE_URL="file:…/data/collection.db"` (lecture seule) :

1. `python scripts/offres/collecter.py` : une trentaine de recherches, Vinted découpé par tranches de prix (960 annonces au plus par recherche) → `data/offres/annonces.json`. Un refus (403, 429) arrête le site concerné ; relancer plus tard avec `--source`.
2. `python scripts/offres/preparer.py` : écarte les autres jeux et objets (`pertinence.py`), télécharge la première photo de chaque annonce.
3. `python scripts/offres/corpus.py` : complète le corpus d'entraînement (`data/annonces/`, `data/annonces-vinted/`). Leboncoin : description et toutes les photos des annonces nouvelles. Vinted : première photo en grand de toutes, puis 25 fiches au plus par passage (Vinted en limite fortement la lecture). Relancer ensuite `preparer.py` pour que la page profite des descriptions. À faire à chaque actualisation.
4. `npx tsx scripts/offres/reconnaitre.ts [--part 0/8]` : cartes vues sur les photos, seulement quand le titre ne suffit pas. Long la première fois, reprenable ; lancer les parts en parallèle.
5. `npx tsx scripts/offres/evaluer.ts` : cote Cardmarket, avis, mêmes articles moins chers.
6. `python scripts/offres/page.py` → `data/offres/page/`, à republier sur le même artifact : favoris et notes sont dans la base de l'artifact et restent.

Depuis un worktree : `OFFRES_RACINE` = dossier principal, où sont les données.
