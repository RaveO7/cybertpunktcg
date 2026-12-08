// Lien « ouvrir dans Google Maps » : recherche par adresse écrite (nom du lieu compris), pour que
// Google affiche la fiche de la boutique (horaires, avis, itinéraire). Sur mobile, ouvre l'app.
// Avec l'identifiant Google du lieu, la fiche exacte s'ouvre directement.

export function googleMapsUrl(address: string, placeId?: string | null) {
  const place = placeId ? `&query_place_id=${encodeURIComponent(placeId)}` : "";
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}${place}`;
}
