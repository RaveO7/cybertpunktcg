// Pastille de couleur d'une carte : utilisable par les composants serveur comme client.
export function colorDotClass(color: string | null | undefined) {
  switch ((color ?? "").toLowerCase()) {
    case "red":
      return "bg-card-red";
    case "blue":
      return "bg-card-blue";
    case "green":
      return "bg-card-green";
    case "yellow":
      return "bg-card-yellow";
    default:
      return "bg-cyan";
  }
}
