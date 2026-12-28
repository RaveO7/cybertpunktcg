import { type RefObject, useState } from "react";
import { useTranslations } from "next-intl";
import { type Point, type Quad, quadBounds } from "@/lib/card-recognition/geometry";
import { dragFrame, type FrameGrip } from "./drag-frame";
import { FrameGripButton } from "./FrameGripButton";
import { type AnalysedPhoto, usualCardWidth } from "./use-evaluation";

const CORNERS = [0, 1, 2, 3] as const;
/** Une bande de carte cachée est bien plus fine qu'une carte. */
const MIN_CARD_SHARE = 0.08;
/** Près du bord de la photo (en %), la zone à toucher d'un coin passe à l'intérieur : dehors, elle serait coupée. */
const NEAR_EDGE = 6;

/** Cadre d'une carte à identifier : se déplace, et se redimensionne par ses coins. */
export function FrameEditor({
  photo,
  quad,
  frameRef,
  onChange,
}: {
  photo: AnalysedPhoto;
  quad: Quad;
  frameRef: RefObject<HTMLButtonElement | null>;
  /** Appelé une fois le cadre lâché, pas pendant le geste. */
  onChange: (quad: Quad) => void;
}) {
  const t = useTranslations("evaluation");
  /** Cadre en cours de déplacement. */
  const [draft, setDraft] = useState<Quad | null>(null);
  const shown = draft ?? quad;
  const { width, rows } = photo;
  const bounds = quadBounds(shown);
  const left = (bounds.left / width) * 100;
  const top = ((bounds.top - rows.top) / rows.height) * 100;
  const right = left + (bounds.width / width) * 100;
  const bottom = top + (bounds.height / rows.height) * 100;

  function drag(from: Quad, grip: FrameGrip, by: Point): Quad {
    const minSide = usualCardWidth(photo) * MIN_CARD_SHARE;
    return dragFrame(from, grip, { x: by.x * width, y: by.y * width }, { left: 0, width, ...rows }, minSide);
  }

  function drop(changed: Quad | null) {
    setDraft(null);
    if (changed) onChange(changed);
  }

  const handlers = (grip: FrameGrip) => ({
    onDrag: (by: Point) => setDraft(drag(quad, grip, by)),
    onDrop: (by: Point) => drop(drag(quad, grip, by)),
    onCancel: () => setDraft(null),
    onStep: (by: Point) => setDraft(drag(shown, grip, by)),
    // Flèche maintenue : la recherche n'est relancée qu'au relâchement.
    onStepEnd: () => drop(draft),
  });

  return (
    <div className="pointer-events-none absolute inset-0">
      <svg viewBox={`0 ${rows.top} ${width} ${rows.height}`} className="absolute inset-0 size-full" aria-hidden="true">
        <polygon points={shown.map(({ x, y }) => `${x},${y}`).join(" ")} className="fill-yellow/10 stroke-yellow" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      </svg>
      <FrameGripButton
        ref={frameRef}
        label={t("moveFrame")}
        className="cursor-move"
        style={{ left: `${left}%`, top: `${top}%`, width: `${right - left}%`, height: `${bottom - top}%` }}
        {...handlers("move")}
      />
      {CORNERS.map((corner) => {
        const onLeft = corner === 0 || corner === 3;
        const onTop = corner === 0 || corner === 1;
        const x = onLeft ? left : right;
        const y = onTop ? top : bottom;
        // Zone à toucher vers l'extérieur : sur une bande étroite, les quatre coins ne se recouvrent pas.
        const toLeft = onLeft ? x > NEAR_EDGE : x > 100 - NEAR_EDGE;
        const toTop = onTop ? y > NEAR_EDGE : y > 100 - NEAR_EDGE;
        return (
          <FrameGripButton
            key={corner}
            label={t("resizeFrame", { n: corner + 1 })}
            className={`size-11 ${onLeft === onTop ? "cursor-nwse-resize" : "cursor-nesw-resize"}`}
            style={{ left: `${x}%`, top: `${y}%`, transform: `translate(${toLeft ? "-34px" : "-10px"}, ${toTop ? "-34px" : "-10px"})` }}
            {...handlers(corner)}
          >
            {/* Pastille centrée sur le coin, à 10 px du bord intérieur de la zone à toucher. */}
            <span aria-hidden="true" className="absolute size-4 rounded-full border-2 border-black bg-yellow" style={{ left: toLeft ? 26 : 2, top: toTop ? 26 : 2 }} />
          </FrameGripButton>
        );
      })}
    </div>
  );
}
