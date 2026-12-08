// Lien « ouvrir dans Google Maps » : recherche par adresse écrite (nom du lieu compris), pour que
// Google affiche la fiche de la boutique (horaires, avis, itinéraire). Sur mobile, ouvre l'app.

export function googleMapsUrl(address: string) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}
