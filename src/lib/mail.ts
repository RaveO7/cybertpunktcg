// Envoi d'e-mails par l'API HTTP de Resend. Sans clé, expéditeur ou adresse publique, la fonction est absente du site.
//
// APP_URL est exigée : le lien envoyé ne doit jamais dépendre de l'en-tête Host d'une requête, qu'un attaquant
// peut choisir pour recevoir le jeton d'un autre.

function mailConfig() {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  const appUrl = process.env.APP_URL?.trim().replace(/\/$/, "");
  return apiKey && from && appUrl ? { apiKey, from, appUrl } : null;
}

export function mailConfigured() {
  return mailConfig() !== null;
}

/** Envoie un e-mail en texte simple ; `text` reçoit l'adresse publique du site pour ses liens. */
export async function sendMail({ to, subject, text }: { to: string; subject: string; text: (appUrl: string) => string }) {
  const config = mailConfig();
  if (!config) throw new Error("Envoi d'e-mails non configuré (RESEND_API_KEY, EMAIL_FROM, APP_URL)");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${config.apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({ from: config.from, to: [to], subject, text: text(config.appUrl) }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Resend a refusé l'e-mail (HTTP ${response.status})`);
}
