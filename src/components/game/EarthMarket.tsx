"use client";

import {
  ROBOT_VACUUM_COST,
  STATION_CAPACITY,
  VACUUM_CAPACITY,
  VACUUM_RATE,
} from "@/game/content";
import { stationCost, stationCountOf } from "@/game/economy";
import type { EconomyState } from "@/game/economy";
import { money } from "@/game/format";
import Modal from "./Modal";

interface EarthMarketProps {
  eco: EconomyState;
  open: boolean;
  onBuyVacuum: () => void;
  onBuyStation: () => void;
  onReturn: () => void;
}

export default function EarthMarket({
  eco,
  open,
  onBuyVacuum,
  onBuyStation,
  onReturn,
}: EarthMarketProps) {
  const affordable = eco.credits >= ROBOT_VACUUM_COST;
  const stationAffordable =
    eco.robotVacuums > 0 && eco.credits >= stationCost();

  return (
    <Modal open={open} onClose={onReturn} labelledBy="earth-market-title">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] uppercase tracking-[0.3em] text-cyan-300/80">
            Earth orbital market
          </p>
          <h2
            id="earth-market-title"
            className="mt-2 text-2xl font-bold text-stone-50"
          >
            Home appliances, shipped up.
          </h2>
        </div>
        <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-full bg-gradient-to-br from-sky-300 via-blue-500 to-emerald-700 shadow-[0_0_30px_rgba(56,189,248,0.45)]">
          <span className="absolute left-3 top-4 h-3 w-5 rounded-full bg-emerald-300/70" />
          <span className="absolute right-3 top-7 h-2.5 w-6 rounded-full bg-emerald-200/60" />
          <span className="absolute bottom-3 left-5 h-2 w-4 rounded-full bg-emerald-300/60" />
          <span className="absolute inset-0 rounded-full ring-1 ring-inset ring-white/20" />
        </div>
      </div>

      <p className="mt-3 text-sm leading-relaxed text-stone-300">
        You flew the hauler down to Earth. The orbital market sells robot
        vacuums, but they can&apos;t clean Mars from here. Buy one and it ships
        up to your orbital cargo station, then drives out to sweep the surface
        by itself.
      </p>

      <div className="mt-4 grid grid-cols-3 gap-3">
        <div className="rounded-xl border border-white/10 bg-white/5 p-3">
          <p className="hud-label">Vacuums owned</p>
          <p className="text-lg font-semibold text-cyan-200">
            🤖 {eco.robotVacuums}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/5 p-3">
          <p className="hud-label">Stations</p>
          <p className="text-lg font-semibold text-teal-200">
            🛰️ {stationCountOf(eco)}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/5 p-3">
          <p className="hud-label">Earth trips</p>
          <p className="text-lg font-semibold text-amber-200">
            🚀 {eco.earthTrips}
          </p>
        </div>
      </div>

      {eco.vacuumEarned > 0 && (
        <p className="mt-3 rounded-xl border border-emerald-400/20 bg-emerald-400/5 px-3 py-2 text-xs text-emerald-200">
          Vacuum earnings so far:{" "}
          <b className="text-emerald-100">{money(eco.vacuumEarned)}</b>
        </p>
      )}

      <div className="mt-4 rounded-2xl border border-cyan-400/25 bg-gradient-to-br from-cyan-500/15 via-cyan-500/5 to-transparent p-4">
        <div className="flex items-start gap-3">
          <span className="text-3xl" aria-hidden="true">
            🤖
          </span>
          <div className="flex-1">
            <h3 className="text-sm font-semibold">
              Robot Vacuum{" "}
              <span className="text-stone-400">×{eco.robotVacuums}</span>
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-stone-400">
              A self-driving floor vacuum with a Mars-rated dust bin. It docks
              at the cargo station, empties its bin, and heads back out.
            </p>
            <div className="mt-3 grid grid-cols-3 gap-2 text-[11px] text-stone-300">
              <span>
                <b>{VACUUM_RATE}</b> dust/s
              </span>
              <span>
                <b>{VACUUM_CAPACITY}</b> bin
              </span>
              <span>
                <b>{STATION_CAPACITY}</b> station
              </span>
            </div>
          </div>
        </div>
        <button
          type="button"
          disabled={!affordable}
          onClick={onBuyVacuum}
          className={[
            "mt-4 w-full rounded-xl px-4 py-3 text-sm font-bold transition",
            affordable
              ? "bg-gradient-to-r from-cyan-400 to-emerald-300 text-stone-950 hover:from-cyan-300 hover:to-emerald-200"
              : "cursor-not-allowed bg-white/5 text-stone-500",
          ].join(" ")}
        >
          Buy robot vacuum · {money(ROBOT_VACUUM_COST)}
        </button>
      </div>

      <div className="mt-3 rounded-2xl border border-teal-400/25 bg-gradient-to-br from-teal-500/15 via-teal-500/5 to-transparent p-4">
        <div className="flex items-start gap-3">
          <span className="text-3xl" aria-hidden="true">
            🛰️
          </span>
          <div className="flex-1">
            <h3 className="text-sm font-semibold">
              Orbital Cargo Station{" "}
              <span className="text-stone-400">
                ×{stationCountOf(eco)}
              </span>
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-stone-400">
              Each station docks vacuums, holds {STATION_CAPACITY} dust, and
              launches its own rocket to Earth. Your first station comes online
              with your first robot vacuum.
            </p>
          </div>
        </div>
        {eco.robotVacuums <= 0 && (
          <p className="mt-3 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-stone-400">
            Buy a robot vacuum to activate your first station, then add more.
          </p>
        )}
        <button
          type="button"
          disabled={!stationAffordable}
          onClick={onBuyStation}
          className={[
            "mt-4 w-full rounded-xl px-4 py-3 text-sm font-bold transition",
            stationAffordable
              ? "bg-gradient-to-r from-teal-400 to-emerald-300 text-stone-950 hover:from-teal-300 hover:to-emerald-200"
              : "cursor-not-allowed bg-white/5 text-stone-500",
          ].join(" ")}
        >
          Add cargo station · {money(stationCost())}
        </button>
      </div>

      <div className="mt-4 rounded-xl border border-white/10 bg-white/5 p-3 text-xs leading-relaxed text-stone-400">
        <p className="font-semibold text-stone-200">How the loop works</p>
        <ol className="mt-1.5 list-decimal space-y-1 pl-4">
          <li>Vacuums sweep Mars and carry dust back to the station.</li>
          <li>When the hopper fills, the station fires a rocket at Earth.</li>
          <li>Credits land when the rocket arrives — Earth pays a premium.</li>
          <li>Board your rocket and press R to watch the docking bay.</li>
        </ol>
      </div>

      <div className="mt-5 flex gap-3">
        <button
          type="button"
          onClick={onBuyVacuum}
          disabled={!affordable}
          className={[
            "flex-1 rounded-xl border px-4 py-2.5 text-sm font-semibold transition",
            affordable
              ? "border-cyan-400/40 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20"
              : "cursor-not-allowed border-white/10 bg-white/5 text-stone-500",
          ].join(" ")}
        >
          Buy another
        </button>
        <button
          type="button"
          onClick={onReturn}
          className="flex-1 rounded-xl bg-gradient-to-r from-orange-500 to-amber-400 px-4 py-2.5 text-sm font-bold text-stone-950 transition hover:from-orange-400 hover:to-amber-300"
        >
          Return to Mars
        </button>
      </div>
    </Modal>
  );
}
