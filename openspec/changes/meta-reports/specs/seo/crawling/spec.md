# Spec Delta

## ADDED Requirements

### Requirement: Rapports méta dans le sitemap
Le sitemap MUST lister, dans chacune des 5 langues avec leurs alternatives, l'index des rapports méta et chaque page de rapport méta. Chaque page de rapport MUST être datée par le dernier import de son rapport, et l'index par l'import le plus récent parmi tous les rapports listés.

#### Scenario: Nouveau rapport
- **WHEN** le robot importe un nouveau rapport hebdomadaire
- **THEN** sa page apparaît dans le sitemap dans les 5 langues au plus tard une heure après, datée de cet import, et la date de l'index devient celle de cet import

#### Scenario: Classement LJD
- **WHEN** le classement LJD est mis à jour
- **THEN** aucune entrée de rapport LJD n'apparaît dans le sitemap
