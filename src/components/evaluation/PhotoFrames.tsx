import { type Quad, quadCenter } from "@/lib/card-recognition/geometry";
import type { AnalysedPhoto, EvaluatedCard, MissedCard } from "./use-evaluation";

const corners = (quad: Quad) => quad.map(({ x, y }) => `${x},${y}`).join(" ");

/** Photo et cadre numéroté de chaque carte : une carte oubliée se voit. */
export function PhotoFrames({
  photo,
  cards,
  missed,
  alt,
  selectedId,
  spot,
}: {
  photo: AnalysedPhoto;
  cards: EvaluatedCard[];
  missed: MissedCard[];
  alt: string;
  selectedId?: string;
  /** Endroit touché, pas encore ajouté. */
  spot?: Quad;
}) {
  const unit = photo.width / 100;
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- photo locale (blob:), rien à optimiser côté serveur */}
      <img src={photo.url} alt={alt} width={photo.width} height={photo.rows.height} className="block h-auto w-full" />
      <svg
        viewBox={`0 ${photo.rows.top} ${photo.width} ${photo.rows.height}`}
        className="pointer-events-none absolute inset-0 size-full"
        aria-hidden="true"
      >
        {cards.map(({ id, number, quad }) => {
          if (!quad) return null;
          const center = quadCenter(quad);
          return (
            <g key={id}>
              <polygon
                points={corners(quad)}
                className={`fill-none ${id === selectedId ? "stroke-yellow" : "stroke-cyan"}`}
                strokeWidth={unit * (id === selectedId ? 0.9 : 0.5)}
              />
              <circle cx={center.x} cy={center.y} r={unit * 2} className="fill-black/80" />
              <text x={center.x} y={center.y} dy="0.35em" textAnchor="middle" fontSize={unit * 2.4} className="fill-white font-mono">
                {number}
              </text>
            </g>
          );
        })}
        {missed.map(({ id, quad }) => {
          const center = quadCenter(quad);
          return (
            <g key={id}>
              <polygon points={corners(quad)} className="fill-none stroke-danger" strokeWidth={unit * 0.7} />
              <circle cx={center.x} cy={center.y} r={unit * 2} className="fill-danger" />
              <text x={center.x} y={center.y} dy="0.35em" textAnchor="middle" fontSize={unit * 2.8} className="fill-black font-mono font-bold">
                ?
              </text>
            </g>
          );
        })}
        {spot ? <polygon points={corners(spot)} className="fill-none stroke-yellow" strokeWidth={unit * 0.9} strokeDasharray={unit * 2} /> : null}
      </svg>
    </>
  );
}
