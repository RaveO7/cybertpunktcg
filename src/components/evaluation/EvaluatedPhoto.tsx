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
}: {
  photo: EvaluatedPhotoState;
  number: number;
  cards: EvaluatedCard[];
  missed: MissedCard[];
  onOpen: () => void;
}) {
  const t = useTranslations("evaluation");
  if (photo.status !== "ok") {
    return (
      <p role="alert" className="border border-danger/50 p-3 text-sm text-danger">
        {t(photo.status, { name: photo.name })}
        {photo.status === "failed" ? <span className="mt-1 block break-words text-xs text-muted">{photo.reason}</span> : null}
      </p>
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
