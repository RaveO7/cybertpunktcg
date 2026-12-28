# Extension de navigateur : évaluer une annonce

Un clic sur l'extension, depuis une annonce Leboncoin, Vinted ou eBay, ouvre la page Évaluation du site dans un nouvel onglet et y dépose les photos de l'annonce, qui sont analysées aussitôt. L'annonce est lue dans l'onglet déjà ouvert : cela marche aussi quand le site refuse la lecture par le serveur (« Lien d'une annonce » de la page Évaluation).

Lien Leboncoin collé dans « Lien d'une annonce » : si le serveur est refusé, l'extension ouvre l'annonce dans un onglet, en lit les photos et le referme. Si Leboncoin affiche un contrôle, l'onglet passe devant et le membre y répond lui-même (90 s au plus).

## Installer (Chrome, Edge, Brave… sur ordinateur)

1. `npm run extension` construit `extension/dist` pour le site en ligne (`-- --site=http://localhost:3000` pour un essai local).
2. Ouvrir `chrome://extensions` (ou `edge://extensions`), activer le « Mode développeur », puis « Charger l'extension non empaquetée » et choisir `extension/dist`.
3. Épingler l'extension, ouvrir une annonce, cliquer sur l'icône. Il faut être connecté au site ; sinon, les photos arrivent après la connexion dans ce même onglet.

Après une modification : relancer `npm run extension`, puis « Actualiser » dans `chrome://extensions`.

## Fonctionnement

- `src/background.ts` lit la page (`src/read-page.ts`), y cherche les photos avec `parseListing` (`src/lib/listing/parse.ts`, le même code que le serveur), ouvre l'Évaluation et télécharge les photos.
- `src/content.ts`, présent dans les pages du site, les transmet à l'Évaluation. Messages échangés : `src/lib/listing/extension-messages.ts` ; côté page : `src/lib/client/extension-listing.ts`.
- `src/sites.ts` : sites pris en charge et serveurs de leurs photos. Les autorisations du manifeste (`manifest.ts`) en dérivent. Vinted et eBay : l'onglet n'est lu qu'au clic (`activeTab`). Leboncoin : ses photos sont sur le même domaine que ses annonces, l'autorisation couvre donc les deux ; l'extension ne s'en sert que pour un lien collé.
- Rien n'est enregistré, ni par l'extension ni par le site. Au plus 30 photos par annonce.
