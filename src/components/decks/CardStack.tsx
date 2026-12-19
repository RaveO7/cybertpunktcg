import { CardImage } from "@/components/CardImage";

/**
 * Recouvrement des exemplaires d'une pile : marge négative en % de la largeur (hauteur d'une carte
 * 88/63 ≈ 139,7 %), seule une bande de 12 % de chaque exemplaire du dessous reste visible.
 */
const STACK_OFFSET = "-127.7%";

/**
 * Exemplaires d'une carte de deck empilés, les manquants grisés : possédés au fond, manquants devant,
 * la carte entière visible dit s'il en manque.
 */
export function CardStack({
  imagePath,
  name,
  quantity,
  missing,
  sizes,
}: {
  imagePath: string | null | undefined;
  name: string;
  quantity: number;
  missing: number;
  sizes: string;
}) {
  return (
    <span className="card-tilt relative block">
      {Array.from({ length: quantity }, (_, copy) => (
        <span
          key={copy}
          className={`relative block ${copy >= quantity - missing ? "brightness-50 grayscale" : ""}`}
          style={copy > 0 ? { marginTop: STACK_OFFSET } : undefined}
        >
          {imagePath ? (
            <CardImage
              src={imagePath}
              alt=""
              loading="lazy"
              sizes={sizes}
              className="aspect-[63/88] w-full rounded-lg bg-black object-contain shadow-[0_8px_24px_rgba(0,0,0,0.5)] ring-1 ring-line transition group-hover:ring-2 group-hover:ring-cyan"
            />
          ) : (
            <span className="grid aspect-[63/88] w-full place-items-center rounded-lg border border-dashed border-line bg-panel p-1 text-center text-[11px] text-muted">
              {name}
            </span>
          )}
        </span>
      ))}
      {quantity > 1 ? (
        <span className="absolute top-0 right-0 rounded-tr-lg rounded-bl-md border border-yellow/60 bg-black/85 px-1 font-mono text-[10px] leading-3 sm:px-1.5 sm:text-xs sm:leading-4 font-bold text-yellow tabular-nums">
          ×{quantity}
        </span>
      ) : null}
    </span>
  );
}
