# Adam Smasher / Padre / V : ce que disent 80 000 parties simulées

Deck étudié : la liste « Adam Smasher / Padre / V » du 2026-12-08. Adversaires : les 18 archétypes des decks méta
classés en base (un représentant par trio de Legends). Toutes les parties sont jouées par la même IA des deux côtés.

- Tableaux complets : [tableaux.md](tableaux.md). Données brutes : [resultats.json](resultats.json), [variantes.json](variantes.json), [variantes-2.json](variantes-2.json).
- Parties commentées tour par tour : [partie-1.txt](partie-1.txt), [partie-2.txt](partie-2.txt), [partie-3.txt](partie-3.txt).
- Pour relancer : `npx tsx scripts/simulate-matchs.ts etude` (environ 12 min sur 20 cœurs). `demo --vs <archétype>` joue une partie commentée.

## En bref

1. **Ta liste gagne 55,9 % contre le méta** (± 0,9 %, 10 800 parties). Elle est 7e sur 19 au classement toutes rondes.
   Les versions méta du même trio (Smasher / Padre / V) font mieux : ta liste gagne seulement 42,8 % contre elles.
2. **Une liste corrigée passe à 63,7 %** (+6,7 points, 7 200 parties appariées, mêmes graines) :
   −2 Meredith Stout, −1 Carnage at the Colosseum, +1 Animals Wrecker, +1 Valentino Street Racer, +1 Swordwise Huscle.
3. **Mains de départ** : garde dès que tu as 2 Units dont une à 4 €$ ou moins. Mulligan sans Unit (−23 points si tu
   gardes) ou avec seulement des Units à 5 €$ et plus (−7 points).
4. **Adam Smasher en Go Solo dès que tu peux le payer** (tour 6 : 64 % de victoires, tour 7 : 54 %).
   **V en Go Solo pas avant ton 4e tour** (tours 2-3 : 40 %, tours 5-6 : 54-58 %).
5. **Vends une carte à chaque tour** : pour l'IA apprise, un Eddie vaut plus qu'une Unit de 5 de puissance. Les cartes
   à vendre en priorité sont les Programmes et les Gear (Memory Relapse, Industrial Assembly, Synapse Burnout, Carnage).

## La liste recommandée (63,7 %)

| Carte | Ta liste | Recommandée |
| --- | --- | --- |
| Meredith Stout | 3 | **1** |
| Carnage at the Colosseum | 3 | **2** |
| Animals Wrecker | 2 | **3** |
| Valentino Street Racer | 2 | **3** |
| Swordwise Huscle | 0 | **1** |
| Tout le reste | identique | identique |

Pourquoi :

- **Meredith Stout perd ses blocages.** Elle a 5 de puissance ; Pepe Najarro (6), joué en 3 exemplaires par presque
  tout le méta, la bat. Quand l'IA bloque avec elle, elle meurt sans rien prendre. C'est la carte au plus mauvais
  impact du deck (−10,7 points quand elle est vue).
- **Animals Wrecker est la meilleure carte du deck** (+7,3 points quand vue, +8,1 points en main de départ) :
  10 de puissance = 2 Gigs volés par attaque, et rien de bon marché ne la bat.
- **Valentino Street Racer** donne Adrenaline à une Unit jouée le même tour : la combinaison Valentino + Yorinobu
  gagne 71,6 % (+14 points au-dessus de la moyenne des deux cartes).
- **Carnage** est surtout vendue (1,2 vente par partie où elle est vue) : à 6 €$ elle arrive trop tard.

Ce qui n'a **pas** aidé : 3 × 6th Street Recruits (la carte de toutes les listes méta) à la place de MaxTac AV et du
Radioport ne change rien (56,7 % contre 57,0 %). Un 3e Satori à la place d'un Synapse Burnout non plus (62,0 % contre 62,3 %).

## Matchups (ta liste actuelle)

| Adversaire | Ta liste | Liste recommandée |
| --- | --- | --- |
| River / Rogue / V Corpo | 76,5 % | 80,5 % |
| Muamar / River / Smasher | 76,3 % | 79,0 % |
| Muamar / River / Rogue | 70,7 % | 72,3 % |
| River / Smasher / Viktor | 68,3 % | 79,5 % |
| Muamar / River / V Corpo | 67,8 % | 76,3 % |
| Jackie Mama / Padre / V Streetkid | 67,0 % | 77,8 % |
| Hanako / Jackie Pour / Judy | 65,3 % | 69,0 % |
| Dexter / Jackie Mama / Padre | 61,7 % | 73,0 % |
| Hanako / Padre / Smasher | 53,7 % | 62,3 % |
| Dexter / Muamar / V Streetkid | 51,8 % | 58,8 % |
| Alt / Hanako / Jackie Pour | 51,3 % | 50,0 % |
| Rogue / V Corpo / Wakako | 50,0 % | 63,3 % |
| Jackie Pour / River / V Corpo | 49,5 % | 61,0 % |
| Saburo / Smasher / V Streetkid | 45,8 % | 49,5 % |
| **Padre / Smasher / V Streetkid (miroir méta)** | **42,8 %** | **56,3 %** |
| Dexter / Padre / V Streetkid | 39,7 % | 51,3 % |
| Dum Dum / Smasher / V Streetkid | 37,5 % | 50,5 % |
| **Dexter / Saburo / Smasher** | **29,5 %** | **36,5 %** |

La première colonne vient de l'étude (600 parties par matchup, ± 4 points) ; la seconde, du test des variantes
(400 parties par matchup, autres graines). Le pire matchup reste **Dexter / Saburo / Smasher**, 1er du classement
(66,3 % contre le méta) : Saburo donne +1 aux Units ARASAKA qui attaquent et Dexter +2 à l'appel, ce qui fait passer
leurs attaquants au-dessus de tes bloqueurs.

**Premier ou second ?** Ta liste gagne 60,5 % en jouant second et 51,2 % en jouant premier. Le premier joueur commence
avec 2 Legends épuisées, donc avec 1 €$ de moins au tour 1. Si tu gagnes le dé, laisse commencer l'adversaire.

## Mains de départ

Étude causale : 300 mains tirées au hasard, chacune jouée 12 fois en la gardant et 12 fois en faisant mulligan, avec
les mêmes graines (7 200 parties).

| Main | Garder | Mulligan | Verdict |
| --- | --- | --- | --- |
| 4 Units ou plus | 63,7 % | 49,5 % | **garder** (+14 points) |
| 2-3 Units dont 1 à ≤4 €$ | 58,9 % | 53,2 % | **garder** (+6 points) |
| 1 seule Unit (≤4 €$) | 48,6 % | 50,0 % | indifférent, léger avantage au mulligan |
| Units à 5 €$ et plus seulement | 44,7 % | 51,9 % | **mulligan** (−7 points si gardée) |
| Aucune Unit | 30,4 % | 53,4 % | **mulligan** (−23 points si gardée) |

Cartes qui rendent une main gardable : Animals Wrecker (+8,1), MaxTac AV (+6,9), Pepe Najarro (+6,0). Cartes qui ne
la sauvent pas : Radioport (−5,2), Synapse Burnout (−4,4), Mantis Blades (−4,2), Carnage (−3,5).
Appliquer cette règle rapporte +2,4 points par rapport à ne jamais faire de mulligan (56,3 % contre 53,9 %).

Exemple de main à renvoyer (16,7 % gardée, 50 % après mulligan) :
Mantis Blades, Bonnie and Clyde, Carnage, Memory Relapse, Satori, Radioport.
Exemple de main idéale (100 %) : Yorinobu, MaxTac AV, Bonnie and Clyde, Industrial Assembly, Animals Wrecker, Pepe Najarro.

## Comment jouer le deck

- **Plan de jeu.** Une Unit à 4 €$ au tour 2 (Pepe en priorité), vendre à chaque tour, puis Animals Wrecker et
  Yorinobu. Adam Smasher en Go Solo dès que 9 €$ sont disponibles : son effet « détruire une Unit adverse » enlève le
  meilleur bloqueur, puis il vole directement. Les victoires arrivent en moyenne à ton 6e-7e tour.
- **Tours forts** (même tour, écart de victoires par rapport à la moyenne des deux cartes) :
  Pepe + Yorinobu (72,9 %, +14,5), Valentino + Yorinobu (71,6 %, +14), appeler V puis jouer Yorinobu (69,6 %, +14),
  Meredith + Go Solo de V (66,9 %, +14,8), appeler V puis Animals Wrecker (68,3 %, +10,9).
  Yorinobu est le pivot : il rejoue gratuitement une Unit ≤4 €$ (Pepe, Meredith, Valentino) depuis la main ou la défausse.
- **Legends** : l'ordre d'appel est aléatoire, mais appeler tôt sert : V (piocher un Programme Braindance) et Padre
  (épuiser un bloqueur adverse pendant ton tour pour l'attaquer). Garde Padre face visible pour sa capacité
  « régler un Gig » : créer une paire de valeurs active Pepe Najarro (il redresse V et Adam, deux €$ de plus).
- **Ordre des dés** : sans importance mesurable (55,5 à 56,3 % selon la règle, écart dans la marge d'erreur).
- **Ce que l'IA a appris en jouant** (poids de son évaluation, après 25 générations d'auto-jeu) : les Eddies (6,0) et
  la puissance de tes Units sur le terrain (5,5) comptent plus que les cartes en main (0,1) ; le Street Cred ne compte
  presque pas (0) en dehors des effets qui le demandent ; tuer des Units adverses (−2,9 par Unit adverse) compte plus
  que réduire leur puissance totale. L'IA apprise bat l'IA de départ à 71,9 % (2 000 parties).

## Méthode

- **Moteur** : règles du guide officiel et de la FAQ officielle (7 Gigs au début de ton tour, prolongation après le 7e
  tour de chaque joueur, deck vide, vente une fois par tour, Legends payant 1 €$, Lag, Blocker, Quick, Go Solo).
  Les 150 cartes du set ont leur effet codé d'après leur texte (`scripts/simulateur/cards.ts`).
- **IA** : à chaque décision, elle joue chaque action possible sur une copie de la partie où les informations cachées
  sont remélangées (main adverse, ordre des decks), anticipe la réaction adverse, puis évalue la position avec 25
  critères pondérés. Les poids sont appris par auto-jeu (stratégie d'évolution : des variantes affrontent le champion,
  la gagnante est revalidée sur des parties neuves avant d'être adoptée).
- **Preuves** : chaque chiffre vient de parties jouées ; les comparaisons de listes et de mains utilisent les mêmes
  graines pour réduire le hasard. Un écart de moins de 2 points sur 7 200 parties reste dans la marge d'erreur.

## Limites

- L'IA joue bien les tours simples mais ne planifie pas sur plusieurs tours : elle sous-estime sans doute les decks
  qui demandent de préparer un combo (bleus à Gigs « min », Alt Cunningham). Les écarts entre decks sont plus fiables
  que les pourcentages absolus.
- Quelques petits choix internes suivent une règle fixe (quel dé voler : le plus gros ; quelle carte défausser : la
  moins chère). Panam Palmer (Nomad Cavalry), Evelyn Parker (Legend) et Kiroshi Optics ne sont pas codées.
- Les decks méta viennent des classements importés en base (38 listes, 18 trios de Legends) : un trio n'y est
  représenté que par sa liste la plus jouée.
