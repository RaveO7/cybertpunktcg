/** User-Agent des appels sortants vers des services tiers (géocodage, source des tournois officiels). */
export const APP_USER_AGENT = `CyberpunkTCG/1.0 (${process.env.APP_URL?.trim() || "https://cybertpunktcg.vercel.app"})`;
