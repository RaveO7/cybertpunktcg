# tournaments/official-import Specification

## Purpose
Copier chaque jour les boutiques et les tournois à venir publiés sur le localisateur officiel du jeu (cyberpunktcg.com, source Melee), pour pouvoir les montrer dans l'annuaire sans dépendre de ce site à chaque visite.

## Requirements

### Requirement: Import quotidien
Le système MUST récupérer une fois par jour la liste mondiale des boutiques officielles et, pour chacune, ses tournois à venir. Les données importées MUST remplacer celles de l'import précédent. Seuls des appels sans donnée d'utilisateur MUST être envoyés à la source.

#### Scenario: Nouveau tournoi publié
- **WHEN** une boutique officielle publie un tournoi sur Melee
- **THEN** il apparaît dans l'annuaire au plus tard après l'import du lendemain

#### Scenario: Tournoi retiré
- **WHEN** un tournoi n'est plus renvoyé par la source pour une boutique lue avec succès
- **THEN** il est supprimé lors de l'import

### Requirement: Tournois retenus
Seuls les tournois publiés MUST être importés, qu'ils aient leurs inscriptions ouvertes ou qu'ils soient en cours. Les tournois masqués ou annulés MUST être ignorés.

#### Scenario: Tournoi annulé
- **WHEN** la source marque un tournoi comme annulé
- **THEN** il n'est pas importé et disparaît de l'annuaire

### Requirement: Échec partiel de la source
Si les tournois d'une boutique ne peuvent pas être lus, ses tournois de l'import précédent MUST être conservés. Si la liste des boutiques ne peut pas être lue, est illisible ou contient moins de la moitié des boutiques connues, l'import MUST s'arrêter sans rien modifier et l'échec MUST être enregistré.

#### Scenario: Source indisponible
- **WHEN** la source répond en erreur pendant l'import
- **THEN** l'annuaire continue d'afficher les tournois officiels de l'import précédent

#### Scenario: Réponse incomplète
- **WHEN** la source ne renvoie que 100 boutiques alors que 4 800 sont connues
- **THEN** rien n'est supprimé et l'import est noté en échec

### Requirement: Date de mise à jour
Le système MUST conserver la date du dernier import réussi pour l'afficher dans l'annuaire.

#### Scenario: Import réussi
- **WHEN** l'import du jour se termine sans erreur
- **THEN** l'annuaire indique cette date comme dernière mise à jour des tournois officiels
