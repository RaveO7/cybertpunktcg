// Coordonnées d'une boutique (horaires, téléphone, e-mail, site, réseaux) : page de la boutique
// et fiche de ses tournois. `children` = lignes <dt>/<dd> placées avant (ex. l'adresse).

import { useTranslations } from "next-intl";
import type { MessageKey } from "@/i18n/translator";
import type { ShopContact } from "@/lib/shops/contact";

const externalLink = { target: "_blank", rel: "nofollow noopener noreferrer" } as const;

export function ShopContactList({ contact, children }: { contact: ShopContact; children?: React.ReactNode }) {
  const t = useTranslations();
  return (
    <>
      <dl className="grid gap-2 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-4">
        {children}
        {contact.hours ? (
          <>
            <dt className="hud-label">{t("shops.hours")}</dt>
            <dd className="whitespace-pre-line">{contact.hours}</dd>
          </>
        ) : null}
        {contact.phone ? (
          <>
            <dt className="hud-label">{t("shops.phone")}</dt>
            <dd>
              <a href={`tel:${contact.phone.replace(/\s+/g, "")}`} className="text-cyan underline">
                {contact.phone}
              </a>
            </dd>
          </>
        ) : null}
        {contact.contactEmail ? (
          <>
            <dt className="hud-label">{t("shops.email")}</dt>
            <dd className="break-all">
              <a href={`mailto:${contact.contactEmail}`} className="text-cyan underline">
                {contact.contactEmail}
              </a>
            </dd>
          </>
        ) : null}
        {contact.website ? (
          <>
            <dt className="hud-label">{t("shops.website")}</dt>
            <dd className="truncate">
              <a href={contact.website} {...externalLink} className="text-cyan underline">
                {contact.website.replace(/^https?:\/\//, "")}
              </a>
            </dd>
          </>
        ) : null}
      </dl>
      {contact.socials.length ? (
        <p className="flex flex-wrap gap-3 text-sm">
          {contact.socials.map((social) => (
            <a key={social.url} href={social.url} {...externalLink} className="text-cyan underline">
              {t.has(`shops.socialKinds.${social.kind}` as MessageKey) ? t(`shops.socialKinds.${social.kind}` as MessageKey) : social.kind}
            </a>
          ))}
        </p>
      ) : null}
    </>
  );
}
