/** Pages des paramètres (dernier segment de « /parametres/[section] »), dans l'ordre de la liste. */
export const SETTINGS_SECTIONS = ["compte", "affichage", "cartes", "partage", "notifications", "hors-ligne", "donnees"] as const;

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

export function isSettingsSection(value: string): value is SettingsSection {
  return (SETTINGS_SECTIONS as readonly string[]).includes(value);
}
