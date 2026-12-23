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
  EARTH_FLIGHT_COST,
  EARTH_PREMIUM,
  MAGNET_COST,
  MARKET_COST,
  ROBOT_VACUUM_COST,
  SECTORS,
  STATION_CAPACITY,
  STATION_COST,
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
  /** Robot vacuums bought at the Earth market and shipped to the station. */
  robotVacuums: number;
  /** Orbital cargo stations built to dock robot vacuums. */
  stationCount: number;
  atEarth: boolean;
  earthTrips: number;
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
  | { type: "buy-bag" }
  | { type: "buy-magnet" }
  | { type: "buy-market" }
  | { type: "buy-drone" }
  | { type: "buy-drone-tuning" }
  | { type: "buy-capsule-refinery" }
  | { type: "buy-cargo-relay" }
  | { type: "fly-to-earth" }
  | { type: "return-to-mars" }
  | { type: "buy-robot-vacuum" }
  | { type: "buy-station" }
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
    atEarth: false,
    earthTrips: 0,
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

export const earthFlightCost = () => EARTH_FLIGHT_COST;

export const robotVacuumCost = () => ROBOT_VACUUM_COST;

export const stationCost = () => STATION_COST;

export const vacuumRate = () => VACUUM_RATE;

export const stationCapacity = () => STATION_CAPACITY;

export const stationCountOf = (state: EconomyState) =>
  state.robotVacuums > 0 ? Math.max(1, state.stationCount) : 0;

export const totalStationCapacity = (state: EconomyState) =>
  stationCapacity() * stationCountOf(state);

export const earthPremium = () => EARTH_PREMIUM;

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
      const paid = spend(state, bagCost());
      return paid ? { ...paid, bagLevel: paid.bagLevel + 1 } : state;
    }
    case "buy-magnet": {
      const paid = spend(state, magnetCost());
      return paid ? { ...paid, magnetLevel: paid.magnetLevel + 1 } : state;
    }
    case "buy-market": {
      const paid = spend(state, marketCost());
      return paid ? { ...paid, marketLevel: paid.marketLevel + 1 } : state;
    }
    case "buy-drone": {
      const paid = spend(state, droneCost());
      return paid ? { ...paid, droneCount: paid.droneCount + 1 } : state;
    }
    case "buy-drone-tuning": {
      const paid = spend(state, droneTuningCost());
      return paid ? { ...paid, droneTuning: paid.droneTuning + 1 } : state;
    }
    case "buy-capsule-refinery": {
      const paid = spend(state, capsuleRefineryCost());
      return paid
        ? { ...paid, capsuleRefinery: paid.capsuleRefinery + 1 }
        : state;
    }
    case "buy-cargo-relay": {
      if (state.cargoRelay) return state;
      const paid = spend(state, cargoRelayCost());
      return paid ? { ...paid, cargoRelay: true } : state;
    }
    case "fly-to-earth": {
      if (state.atEarth) return state;
      const paid = spend(state, earthFlightCost());
      return paid
        ? { ...paid, atEarth: true, earthTrips: paid.earthTrips + 1 }
        : state;
    }
    case "return-to-mars": {
      return { ...state, atEarth: false };
    }
    case "buy-robot-vacuum": {
      if (!state.atEarth) return state;
      const paid = spend(state, robotVacuumCost());
      return paid
        ? {
            ...paid,
            robotVacuums: paid.robotVacuums + 1,
            stationCount: Math.max(1, paid.stationCount),
          }
        : state;
    }
    case "buy-station": {
      if (state.robotVacuums <= 0) return state;
      const paid = spend(state, stationCost());
      return paid
        ? { ...paid, stationCount: Math.max(1, paid.stationCount) + 1 }
        : state;
    }
    case "vacuum-delivery": {
      if (action.dust <= 0) return state;
      const value = Math.floor(
        action.dust * pricePerDust(state) * earthPremium(),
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


