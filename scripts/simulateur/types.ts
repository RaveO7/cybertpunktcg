// Types du simulateur de parties : définitions de cartes, état de partie (mutable, cloné pour l'anticipation)
// et actions proposées aux IA.

export type CardType = "Legend" | "Unit" | "Gear" | "Program";

export type CardDef = {
  code: string;
  name: string;
  type: CardType;
  color: string;
  cost: number | null;
  power: number;
  ram: number;
  sell: boolean;
  /** Étiquettes en majuscules (CORPO, ARASAKA, BRAINDANCE…). */
  tags: string[];
  blocker: boolean;
  quick: boolean;
  goSolo: boolean;
  adrenaline: boolean;
  text: string;
  /** Proposable dans un deck généré : active, légale et codée par le moteur. */
  playable: boolean;
};

export type PlayerId = 0 | 1;

export type GearInst = { uid: number; code: string };

export type UnitInst = {
  uid: number;
  code: string;
  spent: boolean;
  /** Joué ce tour (Lag) : ni attaque (sauf Adrenaline / Go Solo) ni {Spend}. */
  lag: boolean;
  /** Entré en jeu ce tour (y compris Go Solo). */
  fresh: boolean;
  gear: GearInst[];
  /** Bonus de puissance jusqu'à la fin du tour. */
  tmpPower: number;
  /** Bonus en combat contre des Units adverses (Synapse Burnout), jusqu'à la fin du tour. */
  fightBonus: number;
  adrenaline: boolean;
  /** Peut attaquer des Units adverses le tour où il est joué. */
  canAttackUnitsNow: boolean;
  /** Peut attaquer des Units prêtes (Gunpoint Diplomacy). */
  attackReady: boolean;
  tmpBlocker: boolean;
  /** Ne peut pas attaquer jusqu'au prochain tour de l'adversaire. */
  noAttack: boolean;
  /** Ne se redresse pas au prochain début de tour de son propriétaire. */
  noReady: boolean;
  /** Doit attaquer à son prochain tour si possible. */
  mustAttack: boolean;
  /** Legend jouée sur le terrain : index de son emplacement (retirée du jeu en quittant le terrain). */
  legendSlot: number | null;
  stoleThisTurn: boolean;
  /** Ne peut pas être détruit en combat ce tour (Muamar). */
  fightProof: boolean;
  /** Cyberpsychosis : détruit en fin de tour s'il vole ou combat. */
  psycho: boolean;
  psychoTriggered: boolean;
  readiedAfterWin: boolean;
  firstSpendDone: boolean;
  stealMinus: number;
};

export type LegendSlot = {
  code: string;
  faceUp: boolean;
  spent: boolean;
  zone: "area" | "field" | "removed";
  gear: GearInst[];
};

export type Die = { sides: number; value: number };

export type PlayerState = {
  deck: string[];
  hand: string[];
  trash: string[];
  eddies: number;
  eddiesReady: number;
  legends: LegendSlot[];
  field: UnitInst[];
  gigs: Die[];
  fixer: number[];
  sold: boolean;
  /** Tour (global) du dernier appel de Legend : une fois par tour, réactions comprises. */
  calledTurn: number;
  mulliganed: boolean;
  turnsTaken: number;
  playedProgramThisTurn: boolean;
  blueBonusDone: boolean;
  firstArasakaAttackDone: boolean;
  arasakaDefeatDrawDone: boolean;
  rogueStealBonusDone: boolean;
  nextProgramDiscount: boolean;
  appetite: boolean;
  safetyOverride: boolean;
  rebootOptics: boolean;
  cyberwareDiscountUsed: boolean;
  goSoloDiscount: number;
  /** Jusqu'au prochain tour : Chrome Fang / Westbrook Netrunner. */
  chromeFang: boolean;
  westbrook: boolean;
};

export type GameEvent = { t: string; p: PlayerId; code: string; turn: number; n?: number; other?: string };

export type AttackCtx = {
  attacker: PlayerId;
  unitUid: number;
  /** Cible : null = zone de Gigs. */
  targetUid: number | null;
  redirected: boolean;
  /** Le défenseur a réagi avec Take Control. */
  stealMinus: number;
};

export type Action =
  | { k: "end" }
  | { k: "sell"; code: string }
  | { k: "call" }
  | { k: "play"; code: string; c: Choice }
  | { k: "solo"; slot: number }
  | { k: "ability"; src: SourceRef; c: Choice }
  | { k: "attack"; uid: number; target: number | null };

export type Reaction =
  | { k: "pass" }
  | { k: "block"; uid: number }
  | { k: "call" }
  | { k: "play"; code: string; c: Choice }
  | { k: "ability"; src: SourceRef; c: Choice };

/** Désignation stable d'une source d'effet (survit au clonage). */
export type SourceRef = { kind: "legend"; slot: number } | { kind: "unit"; uid: number } | { kind: "gear"; uid: number };

/** Choix d'une option de jeu (cible, mode…). */
export type Choice = {
  uid?: number;
  owner?: PlayerId;
  mode?: number;
  gig?: number;
  value?: number;
  code?: string;
  slot?: number;
};

export type Agent = {
  name: string;
  mulligan(g: GameState, p: PlayerId): boolean;
  chooseMain(g: GameState, p: PlayerId, actions: Action[]): number;
  chooseReaction(g: GameState, p: PlayerId, reactions: Reaction[]): number;
  chooseGig(g: GameState, p: PlayerId, options: number[]): number;
};

export type GameState = {
  defs: Map<string, CardDef>;
  players: [PlayerState, PlayerState];
  active: PlayerId;
  first: PlayerId;
  /** Nombre de tours commencés (1 = premier tour du premier joueur). */
  turn: number;
  winner: PlayerId | null;
  draw: boolean;
  nextUid: number;
  rng: () => number;
  /** Profondeur d'anticipation : 0 = partie réelle. */
  depth: number;
  log: string[] | null;
  events: GameEvent[] | null;
  agents: [Agent, Agent];
  attack: AttackCtx | null;
  /** Mains de départ gardées (après mulligans) et mains initiales. */
  opening: [string[], string[]];
  initial: [string[], string[]];
};
