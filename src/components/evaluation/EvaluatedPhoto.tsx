import { useTranslations } from "next-intl";
import { quadCenter } from "@/lib/card-recognition/geometry";
import type { AnalysedPhoto, EvaluatedCard } from "./use-evaluation";

/** Photo analysée, chaque carte reconnue entourée et numérotée comme dans la liste : une carte oubliée se voit. */
export function EvaluatedPhoto({ photo, cards }: { photo: AnalysedPhoto; cards: EvaluatedCard[] }) {
  const t = useTranslations("evaluation");
  if (photo.status !== "ok") {
    return (
      <p role="alert" className="border border-danger/50 p-3 text-sm text-danger">
        {t(photo.status, { name: photo.name })}
      </p>
    );
  }
  const unit = photo.width / 100;
  return (
    <figure className="flex min-w-0 flex-col gap-2">
      <svg viewBox={`0 ${photo.rows.top} ${photo.width} ${photo.rows.height}`} className="h-auto w-full" role="img" aria-label={t("photoAlt")}>
        <image href={photo.url} width={photo.width} />
          {cards.map(({ id, number, card }) => {
            const center = quadCenter(card.quad);
            return (
              <g key={id}>
                <polygon
                  points={card.quad.map(({ x, y }) => `${x},${y}`).join(" ")}
                  className="fill-none stroke-cyan"
                  strokeWidth={unit * 0.5}
                />
                <circle cx={center.x} cy={center.y} r={unit * 2.6} className="fill-black/80" />
                <text x={center.x} y={center.y} dy="0.35em" textAnchor="middle" fontSize={unit * 3} className="fill-white font-mono">
                  {number}
                </text>
              </g>
            );
          })}
      </svg>
      {cards.length === 0 && photo.cards.length === 0 ? (
        <figcaption role="status" className="text-sm text-yellow">
          {t("none", { name: photo.name })}
        </figcaption>
      ) : null}
    </figure>
  );
}
