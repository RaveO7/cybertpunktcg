import { useTranslations } from "next-intl";
import type { MissedCard } from "./use-evaluation";

/** Ligne vide d'une carte vue sur la photo mais pas reconnue : la toucher ouvre le choix de la carte. */
export function MissedRow({ missed, number, onIdentify, onDismiss }: { missed: MissedCard; number: number; onIdentify: () => void; onDismiss: () => void }) {
  const t = useTranslations("evaluation");
  return (
    <li className="flex items-center gap-2 border-t border-line/60 p-3">
      <button type="button" onClick={onIdentify} aria-label={t("identify", { n: number })} className="flex min-w-0 flex-1 items-center gap-2 text-left">
        {/* eslint-disable-next-line @next/next/no-img-element -- morceau de photo local (blob:) */}
        <img src={missed.cropUrl} alt="" className="h-20 w-14 shrink-0 border border-danger bg-black object-contain" />
        <span aria-hidden="true" className="grid h-20 w-14 shrink-0 place-items-center border border-dashed border-danger text-2xl text-danger">
          ?
        </span>
        <span className="min-w-0 flex-1">
          <span className="block">{t("unknown")}</span>
          <span className="block text-sm text-cyan">{t("chooseCard")}</span>
        </span>
      </button>
      <button
        type="button"
        onClick={onDismiss}
        aria-label={t("dismiss", { n: number })}
        className="grid size-10 shrink-0 place-items-center border border-line text-muted hover:border-danger hover:text-danger"
      >
        <span aria-hidden="true">✕</span>
      </button>
    </li>
  );
}
