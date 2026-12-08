// Réseau d'un lien d'après son domaine (libellés traduits de shops.socialKinds), null pour un site.

const KINDS: [RegExp, string][] = [
  [/(^|\.)instagram\.com$/, "instagram"],
  [/(^|\.)facebook\.com$|(^|\.)fb\.com$/, "facebook"],
  [/(^|\.)discord\.(gg|com)$/, "discord"],
  [/(^|\.)tiktok\.com$/, "tiktok"],
  [/(^|\.)(x|twitter)\.com$/, "x"],
  [/(^|\.)youtube\.com$|(^|\.)youtu\.be$/, "youtube"],
  [/(^|\.)twitch\.tv$/, "twitch"],
];

export function socialKind(url: string): string | null {
  const host = new URL(url).hostname.toLowerCase();
  return KINDS.find(([pattern]) => pattern.test(host))?.[1] ?? null;
}

/** Domaine affichable d'un site (« www. » retiré). */
export function displayHost(url: string) {
  return new URL(url).hostname.replace(/^www\./, "");
}
