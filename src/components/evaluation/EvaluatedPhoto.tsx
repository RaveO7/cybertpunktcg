import { useTranslations } from "next-intl";
import { PhotoFrames } from "./PhotoFrames";
import type { EvaluatedCard, EvaluatedPhotoState, MissedCard } from "./use-evaluation";

/** Photo de la page : s'ouvre en grand au toucher. */
export function EvaluatedPhoto({
  photo,
  number,
  cards,
  missed,
  onOpen,
  onDrop,
}: {
  photo: EvaluatedPhotoState;
  number: number;
  cards: EvaluatedCard[];
  missed: MissedCard[];
  onOpen: () => void;
  /** Retire une photo en échec : elle ne compte plus comme manquante. */
  onDrop: () => void;
}) {
  const t = useTranslations("evaluation");
  if (photo.status !== "ok") {
    return (
      <div className="flex items-start gap-2 border border-danger/50 p-3 text-sm text-danger">
        <p role="alert" className="min-w-0 flex-1 break-words">
          {t(photo.status, { name: photo.name })}
          <span className="mt-1 block text-xs text-muted">{photo.reason}</span>
        </p>
        <button
          type="button"
          onClick={onDrop}
          aria-label={t("remove", { name: photo.name })}
          className="grid size-10 shrink-0 place-items-center border border-line text-muted hover:border-danger hover:text-danger"
        >
          <span aria-hidden="true">✕</span>
        </button>
      </div>
    );
  }
  return (
    <figure className="flex min-w-0 flex-col gap-2">
      <button type="button" onClick={onOpen} aria-label={t("openPhoto", { n: number })} className="relative w-full">
        <PhotoFrames photo={photo} cards={cards} missed={missed} alt={t("photoAlt")} />
      </button>
      {cards.length === 0 && photo.cards.length === 0 ? (
        <figcaption role="status" className="text-sm text-yellow">
          {t("none", { name: photo.name })}
        </figcaption>
      ) : null}
    </figure>
  );
}
