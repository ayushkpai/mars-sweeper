import {
  BAG_BASE,
  BAG_COST,
  BAG_STEP,
  BASE_PRICE,
  CAPSULE_REFINERY_COST,
  CARGO_RELAY_COST,
  DRONE_COST,
  DRONE_RATE,
  DRONE_TUNING_COST,
  MAGNET_COST,
  MARKET_COST,
  ROBOT_VACUUM_COST,
  SECTORS,
  STATION_COST,
  STATION_PREMIUM,
  TOOLS,
  VACUUM_RATE,
} from "./content";
import type { SectorId } from "./content";

export interface EconomyState {
  credits: number;
  /** Highest tool tier owned. */
  toolIndex: number;
  /** Tool tier currently in hand (0..toolIndex). */
  equippedTool: number;
  bagLevel: number;
  magnetLevel: number;
  marketLevel: number;
  droneCount: number;
  droneTuning: number;
  capsuleRefinery: number;
  cargoRelay: boolean;
  /** Robot vacuums deployed on Mars to sweep and dock at the stations. */
  robotVacuums: number;
  /** Robot docking stations built to service robot vacuums. */
  stationCount: number;
  vacuumEarned: number;
  sectorId: SectorId;
  unlocked: SectorId[];
  clearCounts: Partial<Record<SectorId, number>>;
  totalEarned: number;
  totalSwept: number;
  droneEarned: number;
  tutorialSeen: boolean;
}

export type EconomyAction =
  | { type: "sell"; amount: number }
  | { type: "drone-delivery"; dust: number }
  | { type: "clear"; sectorId: SectorId }
  | { type: "buy-tool" }
  | { type: "equip-tool"; index: number }
  | { type: "buy-bag"; count?: number }
  | { type: "buy-magnet"; count?: number }
  | { type: "buy-market"; count?: number }
  | { type: "buy-drone"; count?: number }
  | { type: "buy-drone-tuning"; count?: number }
  | { type: "buy-capsule-refinery"; count?: number }
  | { type: "buy-cargo-relay" }
  | { type: "buy-robot-vacuum"; count?: number }
  | { type: "buy-station"; count?: number }
  | { type: "vacuum-delivery"; dust: number }
  | { type: "unlock-sector"; id: SectorId }
  | { type: "travel"; id: SectorId }
  | { type: "dismiss-tutorial" }
  | { type: "reset" };

export function createInitialEconomy(): EconomyState {
  return {
    credits: 0,
    toolIndex: 0,
    equippedTool: 0,
    bagLevel: 0,
    magnetLevel: 0,
    marketLevel: 0,
    droneCount: 0,
    droneTuning: 0,
    capsuleRefinery: 0,
    cargoRelay: false,
    robotVacuums: 0,
    stationCount: 0,
    vacuumEarned: 0,
    sectorId: "landing",
    unlocked: ["landing"],
    clearCounts: {},
    totalEarned: 0,
    totalSwept: 0,
    droneEarned: 0,
    tutorialSeen: false,
  };
}

export const currentTool = (state: EconomyState) =>
  TOOLS[Math.min(state.equippedTool, state.toolIndex, TOOLS.length - 1)];

export const nextTool = (state: EconomyState) =>
  state.toolIndex + 1 < TOOLS.length ? TOOLS[state.toolIndex + 1] : null;

export const capacityOf = (state: EconomyState) =>
  BAG_BASE + BAG_STEP * state.bagLevel;

export const magnetMult = (state: EconomyState) =>
  1 + 0.15 * state.magnetLevel;

export const marketMult = (state: EconomyState) =>
  1 + 0.1 * state.marketLevel;

export const powerOf = (state: EconomyState) =>
  currentTool(state).power * magnetMult(state);

export const bagCost = () => BAG_COST;

export const magnetCost = () => MAGNET_COST;

export const marketCost = () => MARKET_COST;

export const droneCost = () => DRONE_COST;

export const droneTuningCost = () => DRONE_TUNING_COST;

export const capsuleRefineryCost = () => CAPSULE_REFINERY_COST;

export const cargoRelayCost = () => CARGO_RELAY_COST;

export const robotVacuumCost = () => ROBOT_VACUUM_COST;

export const stationCost = () => STATION_COST;

export const vacuumRate = () => VACUUM_RATE;

export const stationCountOf = (state: EconomyState) =>
  state.robotVacuums > 0 ? Math.max(1, state.stationCount) : 0;

export const stationPremium = () => STATION_PREMIUM;

export const droneRate = (state: EconomyState) =>
  DRONE_RATE * (1 + 0.2 * state.droneTuning);

export const capsuleMult = (state: EconomyState) =>
  1 + 0.15 * state.capsuleRefinery;

export const pricePerDust = (
  state: EconomyState,
  sectorId: SectorId = state.sectorId,
) => BASE_PRICE * SECTORS[sectorId].value * marketMult(state);

function spend(state: EconomyState, cost: number): EconomyState | null {
  if (state.credits < cost) return null;
  return { ...state, credits: state.credits - cost };
}

function buyCount(count?: number): number {
  if (count === undefined || !Number.isFinite(count)) return 1;
  return Math.max(1, Math.floor(count));
}

export function economyReducer(
  state: EconomyState,
  action: EconomyAction,
): EconomyState {
  switch (action.type) {
    case "sell": {
      if (action.amount < 0.5) return state;
      const value = Math.floor(action.amount * pricePerDust(state));
      return {
        ...state,
        credits: state.credits + value,
        totalEarned: state.totalEarned + value,
        totalSwept: state.totalSwept + action.amount,
      };
    }
    case "drone-delivery": {
      if (action.dust <= 0) return state;
      const value = Math.floor(
        action.dust * pricePerDust(state) * capsuleMult(state),
      );
      return {
        ...state,
        credits: state.credits + value,
        totalEarned: state.totalEarned + value,
        totalSwept: state.totalSwept + action.dust,
        droneEarned: state.droneEarned + value,
      };
    }
    case "clear": {
      const sector = SECTORS[action.sectorId];
      const count = state.clearCounts[action.sectorId] ?? 0;
      const bonus = Math.round(
        sector.dustUnits *
          BASE_PRICE *
          sector.value *
          marketMult(state) *
          (0.2 + Math.min(0.2, count * 0.02)),
      );
      return {
        ...state,
        credits: state.credits + bonus,
        totalEarned: state.totalEarned + bonus,
        clearCounts: { ...state.clearCounts, [action.sectorId]: count + 1 },
      };
    }
    case "buy-tool": {
      const tool = nextTool(state);
      if (!tool) return state;
      const paid = spend(state, tool.cost);
      return paid
        ? {
            ...paid,
            toolIndex: paid.toolIndex + 1,
            equippedTool: paid.toolIndex + 1,
          }
        : state;
    }
    case "equip-tool": {
      if (action.index < 0 || action.index > state.toolIndex) return state;
      return { ...state, equippedTool: action.index };
    }
    case "buy-bag": {
      const n = buyCount(action.count);
      const paid = spend(state, bagCost() * n);
      return paid ? { ...paid, bagLevel: paid.bagLevel + n } : state;
    }
    case "buy-magnet": {
      const n = buyCount(action.count);
      const paid = spend(state, magnetCost() * n);
      return paid ? { ...paid, magnetLevel: paid.magnetLevel + n } : state;
    }
    case "buy-market": {
      const n = buyCount(action.count);
      const paid = spend(state, marketCost() * n);
      return paid ? { ...paid, marketLevel: paid.marketLevel + n } : state;
    }
    case "buy-drone": {
      const n = buyCount(action.count);
      const paid = spend(state, droneCost() * n);
      return paid ? { ...paid, droneCount: paid.droneCount + n } : state;
    }
    case "buy-drone-tuning": {
      const n = buyCount(action.count);
      const paid = spend(state, droneTuningCost() * n);
      return paid ? { ...paid, droneTuning: paid.droneTuning + n } : state;
    }
    case "buy-capsule-refinery": {
      const n = buyCount(action.count);
      const paid = spend(state, capsuleRefineryCost() * n);
      return paid
        ? { ...paid, capsuleRefinery: paid.capsuleRefinery + n }
        : state;
    }
    case "buy-cargo-relay": {
      if (state.cargoRelay) return state;
      const paid = spend(state, cargoRelayCost());
      return paid ? { ...paid, cargoRelay: true } : state;
    }
    case "buy-robot-vacuum": {
      const n = buyCount(action.count);
      const paid = spend(state, robotVacuumCost() * n);
      return paid
        ? {
            ...paid,
            robotVacuums: paid.robotVacuums + n,
            stationCount: Math.max(1, paid.stationCount),
          }
        : state;
    }
    case "buy-station": {
      if (state.robotVacuums <= 0) return state;
      const n = buyCount(action.count);
      const paid = spend(state, stationCost() * n);
      return paid
        ? { ...paid, stationCount: Math.max(1, paid.stationCount) + n }
        : state;
    }
    case "vacuum-delivery": {
      if (action.dust <= 0) return state;
      const value = Math.floor(
        action.dust * pricePerDust(state) * stationPremium(),
      );
      return {
        ...state,
        credits: state.credits + value,
        totalEarned: state.totalEarned + value,
        totalSwept: state.totalSwept + action.dust,
        vacuumEarned: state.vacuumEarned + value,
      };
    }
    case "unlock-sector": {
      if (state.unlocked.includes(action.id)) return state;
      const def = SECTORS[action.id];
      const paid = spend(state, def.unlockCost);
      if (!paid) return state;
      return {
        ...paid,
        sectorId: action.id,
        unlocked: [...paid.unlocked, action.id],
      };
    }
    case "travel": {
      if (!state.unlocked.includes(action.id)) return state;
      return { ...state, sectorId: action.id };
    }
    case "dismiss-tutorial":
      return { ...state, tutorialSeen: true };
    case "reset":
      return createInitialEconomy();
    default:
      return state;
  }
}


