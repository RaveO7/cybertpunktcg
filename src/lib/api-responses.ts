// Schémas des réponses de /api qui alimentent l'état des écrans (collection, souhaits, decks, partages,
// tournois, boutiques, historique de valeur). Le navigateur vérifie chaque réponse avant de l'utiliser
// (src/lib/client/api.ts) : une interface plus ancienne ou plus récente que le serveur échoue proprement.
// `zod/mini` : la version de Zod pensée pour le navigateur.
// Objets non stricts : un champ ajouté par un serveur plus récent est ignoré, un champ attendu absent fait échouer.
//
// Types simples : dérivés d'ici (`z.infer`), réexportés à leur emplacement habituel (`src/lib/types.ts`…).
// Types qui servent aussi aux calculs du serveur (boutiques, tournois, historique) : ils restent écrits à côté
// de ces calculs, et `tests/unit/api-responses.test.ts` vérifie à la compilation que chaque schéma leur correspond exactement.
import * as z from "zod/mini";
import { CURRENCIES } from "./parse";

// --- Collection et compte ---

export const collectionItemSchema = z.object({
  id: z.string(),
  printingId: z.string(),
  conditionCode: z.string(),
  conditionName: z.string(),
  quantity: z.number(),
  notes: z.nullable(z.string()),
  purchasePrice: z.nullable(z.string()),
  purchaseCurrency: z.nullable(z.string()),
  /** Date d'achat « AAAA-MM-JJ », null = inconnue. */
  purchasedAt: z.nullable(z.string()),
  addedAt: z.string(),
});
export type CollectionItemDTO = z.infer<typeof collectionItemSchema>;

/** Résultat d'une modification de la collection : ligne à jour, ou ligne supprimée. */
export const mutationResultSchema = z.object({
  item: z.nullable(collectionItemSchema),
  deletedId: z.nullable(z.string()),
});
export type MutationResult = z.infer<typeof mutationResultSchema>;

// --- Ouvertures de produits scellés ---

export const sealedOpeningSchema = z.object({
  id: z.string(),
  /** Tirage du produit ouvert. */
  printingId: z.string(),
  conditionCode: z.string(),
  /** Prix d'achat unitaire (dans `costCurrency`), null = inconnu. */
  unitCost: z.nullable(z.string()),
  costCurrency: z.nullable(z.string()),
  /** « AAAA-MM-JJ », null = inconnue. */
  purchasedAt: z.nullable(z.string()),
  /** « AAAA-MM-JJ ». */
  openedAt: z.string(),
  cards: z.array(z.object({ printingId: z.string(), conditionCode: z.string(), quantity: z.number() })),
});
export type SealedOpeningDTO = z.infer<typeof sealedOpeningSchema>;

export const sealedOpeningsSchema = z.object({ openings: z.array(sealedOpeningSchema) });

/** Ouverture écrite et lignes de la collection qu'elle a modifiées ou retirées. */
export const sealedOpeningMutationSchema = z.object({
  opening: z.nullable(sealedOpeningSchema),
  items: z.array(collectionItemSchema),
  deletedIds: z.array(z.string()),
});
export type SealedOpeningMutation = z.infer<typeof sealedOpeningMutationSchema>;

export const authUserSchema = z.object({
  id: z.string(),
  email: z.string(),
  displayName: z.string(),
  /** Affiche les liens d'administration ; chaque page et route admin revérifie le rôle côté serveur. */
  isAdmin: z.boolean(),
  /** Monnaie d'affichage choisie sur le compte ; null = selon le pays. Absente d'une session enregistrée avant. */
  currency: z.optional(z.nullable(z.enum(CURRENCIES))),
});
export type AuthUser = z.infer<typeof authUserSchema>;

/** Connexion, inscription, session. */
export const authResponseSchema = z.object({ user: authUserSchema });

/** Ouverture de session : compte et collection complète. */
export const collectionSessionSchema = z.object({ user: authUserSchema, items: z.array(collectionItemSchema) });

/** Collection rechargée après un ajout en lot. */
export const collectionItemsSchema = z.object({ items: z.array(collectionItemSchema) });

export const collectionImportSchema = z.object({
  created: z.number(),
  updated: z.number(),
  skipped: z.number(),
  items: z.array(collectionItemSchema),
});

/** Classeur partagé (vue publique) : nom du propriétaire et lignes, sans données privées. */
export const sharedBinderSchema = z.object({
  owner: z.object({ displayName: z.string() }),
  items: z.array(collectionItemSchema),
});

export const oauthProvidersSchema = z.object({ google: z.boolean(), apple: z.boolean(), passwordReset: z.boolean() });

/** Moyens de connexion du compte : mot de passe, et fournisseurs proposés (déjà liés ou non). */
export const accountAccessSchema = z.object({
  hasPassword: z.boolean(),
  providers: z.array(z.object({ provider: z.enum(["google", "apple"]), linked: z.boolean() })),
});

/** Adresse du fournisseur où continuer pour lier son compte. */
export const oauthLinkSchema = z.object({ url: z.string() });

/** Mot de passe réinitialisé : adresse du compte, pour s'y connecter aussitôt. */
export const passwordResetSchema = z.object({ email: z.string() });

/** Lien de partage (classeur ou deck). */
export const shareInfoSchema = z.discriminatedUnion("active", [
  z.object({ active: z.literal(false) }),
  z.object({ active: z.literal(true), token: z.string(), path: z.string(), url: z.string(), createdAt: z.string() }),
]);
export type ShareInfo = z.infer<typeof shareInfoSchema>;

// --- Liste de souhaits ---

export const wishlistItemSchema = z.object({
  id: z.string(),
  printingId: z.string(),
  /** Prix cible en EUR (2 décimales), null = simple suivi sans alerte. */
  targetPrice: z.nullable(z.string()),
  notes: z.nullable(z.string()),
  /** Date à laquelle le prix est passé sous la cible (null si la cible n'est pas atteinte). */
  alertAt: z.nullable(z.string()),
  alertPrice: z.nullable(z.string()),
  alertSeen: z.boolean(),
  createdAt: z.string(),
});
export type WishlistItemDTO = z.infer<typeof wishlistItemSchema>;

export const wishlistSchema = z.object({ items: z.array(wishlistItemSchema) });
export const wishlistItemResponseSchema = z.object({ item: wishlistItemSchema });
export const wishlistBulkSchema = z.object({
  added: z.number(),
  alreadyPresent: z.number(),
  items: z.array(wishlistItemSchema),
});

/** Suppression (souhait, deck) : id supprimé, null s'il n'existait plus. */
export const deletedSchema = z.object({ deletedId: z.nullable(z.string()) });

// --- Decks ---

export const deckSchema = z.object({
  id: z.string(),
  name: z.string(),
  notes: z.nullable(z.string()),
  /** Cartes de jeu (Card.id) et nombre d'exemplaires, Legends comprises. */
  cards: z.array(z.object({ cardId: z.string(), quantity: z.number() })),
  /** Sideboard (sans Legend). Absent des copies en cache enregistrées avant son ajout : vide. */
  sideboard: z._default(z.array(z.object({ cardId: z.string(), quantity: z.number() })), []),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type DeckDTO = z.infer<typeof deckSchema>;

export const decksSchema = z.object({ decks: z.array(deckSchema) });
export const deckResponseSchema = z.object({ deck: deckSchema });

// --- Tournois (liste du compte) ---

export const tournamentListSchema = z.object({
  tournaments: z.array(
    z.object({
      id: z.string(),
      code: z.string(),
      name: z.string(),
      status: z.enum(["inscriptions", "suisse", "top_cut", "termine", "annule"]),
      format: z.enum(["boutique", "competitif"]),
      createdAt: z.string(),
      role: z.nullable(z.enum(["owner", "co"])),
      playerCount: z.number(),
    }),
  ),
});
export type TournamentListItem = z.infer<typeof tournamentListSchema>["tournaments"][number];

/** Tournoi créé : la console s'ouvre sur son id. */
export const createdTournamentSchema = z.object({ tournament: z.object({ id: z.string() }) });

/** Inscription par QR personnel ou depuis la fiche publique : code du tournoi rejoint. */
export const tournamentCodeSchema = z.object({ code: z.string() });

/** Invitation de co-organisateur acceptée. */
export const organizerInviteSchema = z.object({ tournamentId: z.string() });

// --- Boutiques ---

export const placeSchema = z.object({
  venueName: z.nullable(z.string()),
  address: z.string(),
  postalCode: z.nullable(z.string()),
  city: z.string(),
  region: z.nullable(z.string()),
  country: z.string(),
  lat: z.number(),
  lng: z.number(),
});

// --- Annuaire des tournois publics et recherche de lieux ---

const siteEntrySchema = z.object({
  source: z.literal("site"),
  id: z.string(),
  name: z.string(),
  status: z.enum(["inscriptions", "suisse", "top_cut", "termine", "annule"]),
  startsAt: z.nullable(z.string()),
  timeZone: z.nullable(z.string()),
  venueName: z.nullable(z.string()),
  city: z.nullable(z.string()),
  region: z.nullable(z.string()),
  country: z.nullable(z.string()),
  lat: z.nullable(z.number()),
  lng: z.nullable(z.number()),
  format: z.enum(["boutique", "competitif"]),
  matchType: z.enum(["bo1", "bo3"]),
  entryFeeCents: z.nullable(z.number()),
  currency: z.string(),
  maxPlayers: z.nullable(z.number()),
  playerCount: z.number(),
  waitlistCount: z.number(),
  seatsLeft: z.nullable(z.number()),
  registrationOpen: z.boolean(),
  shop: z.nullable(z.object({ slug: z.string(), name: z.string(), verified: z.boolean(), logoUrl: z.nullable(z.string()) })),
  distanceKm: z.nullable(z.number()),
});

const officialEntrySchema = z.object({
  source: z.literal("official"),
  id: z.string(),
  name: z.string(),
  status: z.enum(["open", "started"]),
  startsAt: z.string(),
  timeZone: z.string(),
  storeName: z.string(),
  address: z.string(),
  storeWebsite: z.nullable(z.string()),
  placeId: z.nullable(z.string()),
  country: z.string(),
  lat: z.number(),
  lng: z.number(),
  format: z.nullable(z.enum(["constructed", "sealed", "freeform"])),
  entryFee: z.nullable(z.number()),
  currency: z.nullable(z.string()),
  playerCap: z.nullable(z.number()),
  registrationUrl: z.string(),
  distanceKm: z.nullable(z.number()),
});

export const publicDirectorySchema = z.object({
  total: z.number(),
  page: z.number(),
  pageSize: z.number(),
  entries: z.array(z.discriminatedUnion("source", [siteEntrySchema, officialEntrySchema])),
  officialUpdatedAt: z.nullable(z.string()),
});

const placeItemCommon = { name: z.string(), startsAt: z.nullable(z.string()), timeZone: z.nullable(z.string()) };

export const directoryMapSchema = z.object({
  total: z.number(),
  places: z.array(
    z.object({
      lat: z.number(),
      lng: z.number(),
      total: z.number(),
      verified: z.boolean(),
      items: z.array(
        z.discriminatedUnion("source", [
          z.object({ ...placeItemCommon, source: z.literal("site"), id: z.string() }),
          z.object({ ...placeItemCommon, source: z.literal("official"), url: z.string() }),
        ]),
      ),
    }),
  ),
  officialUpdatedAt: z.nullable(z.string()),
});

export const directoryFacetsSchema = z.object({
  countries: z.array(z.string()),
  regions: z.array(z.string()),
  cities: z.array(z.object({ key: z.string(), name: z.string() })),
});

export const citySuggestionsSchema = z.object({
  cities: z.array(z.object({ city: z.string(), region: z.nullable(z.string()), country: z.string(), lat: z.number(), lng: z.number() })),
});

export const addressSuggestionSchema = z.extend(placeSchema, { label: z.string() });
export const addressSuggestionsSchema = z.object({ suggestions: z.array(addressSuggestionSchema) });
export const resolvedAddressSchema = z.object({ place: addressSuggestionSchema });

export const shopSummarySchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  city: z.string(),
  region: z.nullable(z.string()),
  country: z.string(),
  lat: z.number(),
  lng: z.number(),
  verified: z.boolean(),
  logoUrl: z.nullable(z.string()),
  distanceKm: z.nullable(z.number()),
});

export const shopDetailSchema = z.extend(shopSummarySchema, {
  description: z.nullable(z.string()),
  website: z.nullable(z.string()),
  socials: z.array(z.object({ kind: z.string(), url: z.string() })),
  phone: z.nullable(z.string()),
  contactEmail: z.nullable(z.string()),
  hours: z.nullable(z.string()),
  place: placeSchema,
});

export const ownedShopSchema = z.extend(shopDetailSchema, {
  status: z.enum(["pending", "verified", "rejected"]),
  reviewNote: z.nullable(z.string()),
  reviewedAt: z.nullable(z.string()),
  createdAt: z.string(),
});

export const adminShopSchema = z.extend(ownedShopSchema, {
  owner: z.object({ id: z.string(), email: z.nullable(z.string()), displayName: z.string() }),
});

/** Tournois rattachés à une boutique (fiche de gestion). */
export const attachedTournamentsSchema = z.object({
  tournaments: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      status: z.string(),
      visibility: z.string(),
      startsAt: z.nullable(z.string()),
      timeZone: z.nullable(z.string()),
    }),
  ),
});

export const ownedShopsSchema = z.object({ shops: z.array(ownedShopSchema), isAdmin: z.boolean() });
export const ownedShopResponseSchema = z.object({ shop: ownedShopSchema });
export const adminShopsSchema = z.object({ shops: z.array(adminShopSchema) });
const jobSummarySchema = z.nullable(
  z.object({ lastRunAt: z.string(), lastSuccessAt: z.nullable(z.string()), lastError: z.nullable(z.string()) }),
);
export const adminMetaJobSchema = z.object({ job: jobSummarySchema });
export const adminMetaImportSchema = z.object({
  result: z.discriminatedUnion("status", [
    z.object({ status: z.literal("imported"), events: z.number(), decks: z.number(), unreadable: z.array(z.string()) }),
    z.object({ status: z.literal("failed"), reason: z.string() }),
  ]),
  job: jobSummarySchema,
});
// Statistiques d'administration (GET /api/admin/statistics) : type écrit côté serveur (src/lib/admin-stats).
const trendSchema = z.object({ current: z.number(), previous: z.number() });
const rankedSchema = z.array(z.object({ key: z.string(), count: z.number() }));
export const adminStatisticsSchema = z.object({
  days: z.union([z.literal(7), z.literal(30), z.literal(90)]),
  audience: z.object({
    views: trendSchema,
    visitors: trendSchema,
    daily: z.array(z.object({ day: z.string(), views: z.number(), visitors: z.number() })),
    paths: rankedSchema,
    referrers: rankedSchema,
    devices: rankedSchema,
    countries: rankedSchema,
    locales: rankedSchema,
  }),
  outboundClicks: z.object({
    clicks: trendSchema,
    visitors: trendSchema,
    daily: z.array(z.object({ day: z.string(), clicks: z.number(), visitors: z.number() })),
    placements: rankedSchema,
    cards: z.array(z.object({ slug: z.string(), name: z.string(), count: z.number() })),
  }),
  vercel: z.discriminatedUnion("status", [
    z.object({ status: z.literal("unconfigured") }),
    z.object({ status: z.literal("error") }),
    z.object({
      status: z.literal("ok"),
      since: z.string(),
      views: z.number(),
      visitors: z.number(),
      routes: z.array(z.object({ key: z.string(), views: z.number(), visitors: z.number() })),
    }),
  ]),
  accounts: z.object({
    total: z.number(),
    created: trendSchema,
    connections: trendSchema,
    active: z.number(),
    public: z.number(),
    logins: rankedSchema,
    daily: z.array(z.object({ day: z.string(), connections: z.number(), created: z.number() })),
  }),
  activity: z.object({
    collectionLines: trendSchema,
    decks: trendSchema,
    wishlist: trendSchema,
    sales: trendSchema,
    sellAlerts: trendSchema,
    shares: trendSchema,
    pushSubscriptions: trendSchema,
  }),
  tournaments: z.object({ created: trendSchema, players: trendSchema, byStatus: rankedSchema, shops: rankedSchema, upcomingOfficial: z.number() }),
  health: z.object({
    speedInsightsUrl: z.nullable(z.string()),
    clientErrors: trendSchema,
    topErrors: rankedSchema,
    jobs: z.array(
      z.object({ name: z.string(), lastRunAt: z.string(), lastSuccessAt: z.nullable(z.string()), consecutiveFailures: z.number() }),
    ),
  }),
  usage: z.object({
    searches: rankedSchema,
    emptySearches: rankedSchema,
    filters: rankedSchema,
    cardsViewed: rankedSchema,
    collectionAdds: rankedSchema,
    wishlistAdds: rankedSchema,
    collectionImports: trendSchema,
    deckImports: trendSchema,
  }),
  journey: z.object({
    signups: z.number(),
    withCard: z.number(),
    withDeck: z.number(),
    returned: z.array(z.object({ days: z.number(), eligible: z.number(), returned: z.number() })),
  }),
});
// Carte des clics (GET /api/admin/click-map) : type écrit côté serveur (src/lib/admin-stats/click-map).
export const clickMapSchema = z.object({
  pages: rankedSchema,
  path: z.nullable(z.string()),
  total: z.number(),
  rage: z.number(),
  dead: z.number(),
  points: z.array(z.object({ x: z.number(), y: z.number(), rage: z.boolean(), dead: z.boolean() })),
});
export const shopDirectorySchema = z.object({
  total: z.number(),
  page: z.number(),
  pageSize: z.number(),
  shops: z.array(shopSummarySchema),
});
export type ShopDirectoryResult = z.infer<typeof shopDirectorySchema>;

// --- Historique de la valeur de la collection ---

export const portfolioPointSchema = z.object({
  day: z.string(),
  marketTotal: z.number(),
  pricedCopies: z.number(),
  invested: z.optional(z.number()),
  profit: z.optional(z.nullable(z.number())),
});

export const portfolioPurchaseSchema = z.object({
  day: z.string(),
  printingId: z.string(),
  quantity: z.number(),
  unitPrice: z.nullable(z.number()),
  currency: z.nullable(z.string()),
});

export const portfolioOpeningSchema = z.object({
  day: z.string(),
  printingId: z.string(),
  unitCost: z.nullable(z.number()),
  currency: z.nullable(z.string()),
  cards: z.array(z.object({ printingId: z.string(), quantity: z.number() })),
});

export const portfolioHistoryResponseSchema = z.object({
  points: z.array(portfolioPointSchema),
  purchases: z.array(portfolioPurchaseSchema),
  openings: z.array(portfolioOpeningSchema),
});

/** Courbe du prix d'un tirage (fiche carte). */
export const printingHistorySchema = z.object({
  points: z.array(z.object({ day: z.string(), amount: z.number() })),
});

/** Prix de chaque carte au premier jour d'une durée (null : aucun prix connu). */
export const referencePricesSchema = z.object({
  day: z.nullable(z.string()),
  prices: z.record(z.string(), z.number()),
});

// --- Tournoi (vue d'un écran : console de l'organisateur, page du joueur) ---

const matchKindSchema = z.enum(["normal", "bye", "double_loss", "id", "no_show"]);
const matchResultSchema = z.object({ kind: matchKindSchema, gamesA: z.number(), gamesB: z.number() });
const organizerRoleSchema = z.enum(["owner", "co"]);

export const playerViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: z.enum(["pending", "active", "dropped", "dq", "waitlist"]),
  waitlistPosition: z.nullable(z.number()),
  hasApp: z.boolean(),
  isAccount: z.boolean(),
  joinedRound: z.number(),
  dqReason: z.nullable(z.string()),
  cutDeclined: z.boolean(),
});

export const matchViewSchema = z.object({
  id: z.string(),
  table: z.number(),
  slot: z.nullable(z.number()),
  playerAId: z.string(),
  playerBId: z.nullable(z.string()),
  status: z.enum(["en_cours", "declare", "conteste", "valide"]),
  kind: matchKindSchema,
  gamesA: z.nullable(z.number()),
  gamesB: z.nullable(z.number()),
  declA: z.nullable(matchResultSchema),
  declB: z.nullable(matchResultSchema),
  declaredAt: z.nullable(z.string()),
  confirmedOnSite: z.boolean(),
  extraSeconds: z.number(),
  version: z.number(),
  overdue: z.boolean(),
});

export const roundViewSchema = z.object({
  id: z.string(),
  number: z.number(),
  phase: z.enum(["swiss", "top_cut"]),
  status: z.enum(["draft", "published", "running", "closed"]),
  startedAt: z.nullable(z.string()),
  durationSeconds: z.number(),
  pausedAt: z.nullable(z.string()),
  pausedSeconds: z.number(),
  addedSeconds: z.number(),
  matches: z.array(matchViewSchema),
});

export const matchLogViewSchema = z.object({
  id: z.string(),
  matchId: z.string(),
  action: z.string(),
  actorUserId: z.nullable(z.string()),
  actorPlayerId: z.nullable(z.string()),
  before: z.unknown(),
  after: z.unknown(),
  at: z.string(),
});

export const standingSchema = z.object({
  playerId: z.string(),
  name: z.string(),
  status: z.enum(["pending", "active", "dropped", "dq", "waitlist"]),
  rank: z.number(),
  points: z.number(),
  wins: z.number(),
  losses: z.number(),
  draws: z.number(),
  matchesPlayed: z.number(),
  matchWinPct: z.number(),
  gameWinPct: z.number(),
  omwPct: z.number(),
  gwPct: z.number(),
  ogwPct: z.number(),
  opponentIds: z.array(z.string()),
  hadBye: z.boolean(),
});

export const finalStandingSchema = z.extend(standingSchema, {
  finalRank: z.number(),
  cutRoundsReached: z.number(),
  champion: z.boolean(),
});

export const cutDrawSchema = z.object({ tied: z.array(z.string()), picked: z.array(z.string()), at: z.string() });

export const tournamentViewSchema = z.object({
  revision: z.number(),
  serverNow: z.string(),
  role: z.enum(["organizer", "player", "public"]),
  organizerRole: z.nullable(organizerRoleSchema),
  me: z.nullable(playerViewSchema),
  tournament: z.object({
    id: z.string(),
    code: z.nullable(z.string()),
    name: z.string(),
    format: z.enum(["boutique", "competitif"]),
    matchType: z.enum(["bo1", "bo3"]),
    status: z.enum(["inscriptions", "suisse", "top_cut", "termine", "annule"]),
    roundMinutes: z.number(),
    topCutExtraMinutes: z.number(),
    topCutSetting: z.string(),
    swissRounds: z.number(),
    registrationOpen: z.boolean(),
    requireApproval: z.boolean(),
    oneDeviceMode: z.enum(["direct", "organizer"]),
    declareTimeoutMinutes: z.number(),
    lateEntryPolicy: z.enum(["zero", "loss"]),
    championId: z.nullable(z.string()),
    cutSeeds: z.array(z.string()),
    cutDraws: z.array(cutDrawSchema),
    visibility: z.enum(["private", "public"]),
    startsAt: z.nullable(z.string()),
    timeZone: z.nullable(z.string()),
    place: z.nullable(placeSchema),
    entryFeeCents: z.nullable(z.number()),
    currency: z.string(),
    maxPlayers: z.nullable(z.number()),
    description: z.nullable(z.string()),
    prizes: z.nullable(z.string()),
    shop: z.nullable(z.object({ id: z.string(), name: z.string(), slug: z.string(), status: z.string() })),
  }),
  players: z.array(playerViewSchema),
  rounds: z.array(roundViewSchema),
  standings: z.array(standingSchema),
  finalStandings: z.nullable(z.array(finalStandingSchema)),
  organizers: z.array(z.object({ userId: z.string(), name: z.string(), role: organizerRoleSchema })),
  /** Organisateur seulement. */
  logs: z.array(matchLogViewSchema),
});

/** Sondage de l'état : vue complète, ou seulement l'heure du serveur si la révision n'a pas bougé. */
export const tournamentStateSchema = z.union([
  z.object({ unchanged: z.literal(true), revision: z.number(), serverNow: z.string() }),
  tournamentViewSchema,
]);

const commandWarningSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("rematch"), a: z.string(), b: z.string() }),
  z.object({ type: z.literal("second_bye"), playerId: z.string() }),
  z.object({ type: z.literal("draft_outdated") }),
  z.object({ type: z.literal("correction_after_pairing"), matchId: z.string() }),
]);

/** Action de l'organisateur appliquée : avertissements (appariements…) et données utiles à l'écran. */
export const commandResultSchema = z.object({
  ok: z.literal(true),
  warnings: z.optional(z.array(commandWarningSchema)),
  data: z.optional(z.record(z.string(), z.unknown())),
  replayed: z.optional(z.boolean()),
});

// --- Annonce à évaluer ---

export const listingSchema = z.object({ title: z.string(), photos: z.array(z.string()) });

/** Photo d'une annonce, en base64. */
export const listingPhotoSchema = z.object({ type: z.string(), data: z.string() });

/** Annonce déposée par l'extension de navigateur ; null : photo que le site n'a pas donnée. */
export const extensionListingSchema = z.object({ title: z.string(), photos: z.array(z.nullable(listingPhotoSchema)) });
