"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { useCollection } from "@/components/CollectionProvider";
import { PUSH_AVAILABLE } from "@/components/PushNotifications";
import { SECTION_TITLE } from "@/components/settings/section-title";
import { useShareLink } from "@/components/settings/use-share-link";
import { Link } from "@/i18n/navigation";
import type { SettingsSection } from "@/lib/settings-sections";

const groupClass = "mt-6 divide-y divide-line border border-line bg-panel";
const rowClass = "flex min-h-14 items-center gap-3 px-4 py-2 hover:bg-panel-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan";

function RowContent({ title, hint, status }: { title: string; hint?: string; status?: string }) {
  return (
    <>
      <span className="min-w-0 flex-1">
        <span className="block text-base">{title}</span>
        {hint ? <span className="block text-sm text-muted">{hint}</span> : null}
      </span>
      {status ? <span className="text-sm text-muted">{status}</span> : null}
      <span aria-hidden="true" className="text-muted">
        →
      </span>
    </>
  );
}

function SectionRow({ section, hint, status }: { section: SettingsSection; hint?: string; status?: string }) {
  const t = useTranslations();
  return (
    <li>
      <Link href={{ pathname: "/parametres/[section]", params: { section } }} className={rowClass}>
        <RowContent title={t(SECTION_TITLE[section])} hint={hint} status={status} />
      </Link>
    </li>
  );
}

function RowGroup({ children }: { children: ReactNode }) {
  return <ul className={groupClass}>{children}</ul>;
}

/** Liste des réglages : une page par sujet. Rendue aussi avant la vérification de session (rien n'attend le compte). */
export function SettingsScreen() {
  const { user } = useCollection();
  const t = useTranslations();
  const { share } = useShareLink();
  const shareStatus = share ? t(share.active ? "settings.shareOn" : "settings.shareOff") : undefined;
  return (
    <div className="mx-auto w-full max-w-lg px-4 py-8">
      <h1 className="text-3xl text-yellow">{t("settings.title")}</h1>
      <RowGroup>
        <SectionRow section="compte" hint={t("settings.accountHint")} />
        <SectionRow section="affichage" hint={t("settings.displayHint")} />
        <SectionRow section="cartes" hint={t("settings.cardsHint")} />
      </RowGroup>
      <RowGroup>
        <SectionRow section="partage" status={shareStatus} />
        {PUSH_AVAILABLE ? <SectionRow section="notifications" /> : null}
        <SectionRow section="hors-ligne" hint={t("settings.offlineHint")} />
        <SectionRow section="donnees" hint={t("settings.dataRowHint")} />
        <li>
          <Link href="/compte/boutique" className={rowClass}>
            <RowContent title={t("shops.manageTitle")} hint={t("settings.shopHint")} />
          </Link>
        </li>
        {user?.isAdmin ? (
          <li>
            <Link href="/admin" className={rowClass}>
              <RowContent title={t("shops.adminLink")} />
            </Link>
          </li>
        ) : null}
      </RowGroup>
    </div>
  );
}
