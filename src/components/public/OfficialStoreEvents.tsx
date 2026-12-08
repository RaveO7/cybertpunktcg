// Prochains tournois officiels d'une boutique, dans sa fenêtre (hors tournoi déjà affiché).

import { useLocale, useTranslations } from "next-intl";
import { useCachedJson } from "@/components/data-cache";
import { formatOfficialFee, formatStart } from "./format";

export function OfficialStoreEvents({
  storeId,
  currentId,
}: {
  storeId: string;
  currentId: string;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const { data, error, retry } = useCachedJson(
    `/api/tournaments/public/official-stores/${encodeURIComponent(storeId)}`,
    "officialStoreEventsSchema",
  );
  const events = data?.events.filter((event) => event.id !== currentId);

  return (
    <section className="flex flex-col gap-2 border-t border-line pt-3">
      <h3 className="hud-label">{t("publicTournaments.storeUpcoming")}</h3>
      {error ? (
        <p className="text-sm text-danger">
          {t("publicTournaments.loadFailed")}{" "}
          <button type="button" className="text-cyan underline" onClick={retry}>
            {t("errors.retry")}
          </button>
        </p>
      ) : !events ? (
        <p className="text-sm text-muted">{t("common.loading")}</p>
      ) : events.length === 0 ? (
        <p className="text-sm text-muted">
          {t("publicTournaments.storeNoOther")}
        </p>
      ) : (
        <ul className="flex flex-col text-sm">
          {events.map((event) => (
            <li
              key={event.id}
              className="border-t border-line first:border-t-0"
            >
              <a
                href={event.registrationUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-col gap-0.5 py-1.5 hover:text-cyan"
              >
                <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="font-mono text-cyan">
                    {formatStart(event.startsAt, event.timeZone, locale)}
                  </span>
                  <span className="text-xs text-muted">
                    {event.entryFee === null
                      ? t("publicTournaments.priceUnknown")
                      : event.entryFee === 0
                        ? t("publicTournaments.free")
                        : formatOfficialFee(
                            event.entryFee,
                            event.currency,
                            locale,
                          )}
                    {event.format
                      ? ` · ${t(`publicTournaments.officialFormats.${event.format}`)}`
                      : ""}
                  </span>
                </span>
                <span>{event.name}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
