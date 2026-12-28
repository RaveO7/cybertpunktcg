import { type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode, type Ref, useRef } from "react";
import type { Point } from "@/lib/card-recognition/geometry";

const ARROWS: Record<string, Point> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } };

/** Pas d'une flèche du clavier. */
const STEP = 1 / 200;

/** Partie du cadre qu'on tire, au doigt, à la souris ou avec les flèches du clavier. Distances en largeurs de photo. */
export function FrameGripButton({
  label,
  ref,
  className,
  style,
  onDrag,
  onDrop,
  onCancel,
  onStep,
  onStepEnd,
  children,
}: {
  label: string;
  ref?: Ref<HTMLButtonElement>;
  className: string;
  style: CSSProperties;
  /** Déplacement depuis le début du geste. */
  onDrag: (by: Point) => void;
  onDrop: (by: Point) => void;
  onCancel: () => void;
  /** Déplacement d'un appui sur une flèche. */
  onStep: (by: Point) => void;
  onStepEnd: () => void;
  children?: ReactNode;
}) {
  const start = useRef<Point | null>(null);
  const moved = (from: Point, { currentTarget, clientX, clientY }: PointerEvent<HTMLButtonElement>) => {
    // Le parent couvre toute la photo.
    const { width } = currentTarget.parentElement!.getBoundingClientRect();
    return { x: (clientX - from.x) / width, y: (clientY - from.y) / width };
  };
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      className={`pointer-events-auto absolute ${className}`}
      // En ligne : la règle globale des boutons (`touch-action: manipulation`) l'emporte sur la classe `touch-none`, et le
      // navigateur ferait défiler la photo au lieu de laisser tirer le cadre.
      style={{ ...style, touchAction: "none" }}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        start.current = { x: event.clientX, y: event.clientY };
      }}
      onPointerMove={(event) => {
        if (start.current) onDrag(moved(start.current, event));
      }}
      onPointerUp={(event) => {
        const from = start.current;
        start.current = null;
        if (!from) return;
        const by = moved(from, event);
        if (by.x === 0 && by.y === 0) onCancel();
        else onDrop(by);
      }}
      onPointerCancel={() => {
        start.current = null;
        onCancel();
      }}
      onKeyDown={(event: KeyboardEvent) => {
        const direction = ARROWS[event.key];
        if (!direction) return;
        event.preventDefault();
        onStep({ x: direction.x * STEP, y: direction.y * STEP });
      }}
      onKeyUp={onStepEnd}
      onBlur={onStepEnd}
    >
      {children}
    </button>
  );
}
