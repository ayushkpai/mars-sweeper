"use client";

import { useEffect } from "react";
import { EARTH_FLIGHT_COST } from "@/game/content";
import { earthPremium } from "@/game/economy";
import type { EconomyState } from "@/game/economy";
import { money } from "@/game/format";
import type { WorldStatus } from "@/three/world";

interface RocketCockpitProps {
  eco: EconomyState;
  status: WorldStatus;
  open: boolean;
  onClose: () => void;
  onLaunchCargo: () => void;
  onFlyToEarth: () => void;
}

export default function RocketCockpit({
  eco,
  status,
  open,
  onClose,
  onLaunchCargo,
  onFlyToEarth,
}: RocketCockpitProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" || event.code === "KeyR") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const dockingRockets = Math.min(eco.robotVacuums, 8);
  const fill =
    status.stationCapacity > 0
      ? Math.min(
          100,
          (status.stationDust / Math.max(1, status.stationCapacity)) * 100,
        )
      : 0;
  const canFly = eco.credits >= EARTH_FLIGHT_COST;
  const premium = Math.round((earthPremium() - 1) * 100);

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-[#04050a] text-stone-100">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_10%,rgba(56,189,248,0.12),transparent_40%),radial-gradient(circle_at_80%_80%,rgba(251,146,60,0.1),transparent_45%)]" />

      <div className="relative mx-auto flex h-full max-w-6xl flex-col overflow-y-auto p-3 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[10px] uppercase tracking-[0.3em] text-orange-300/80">
              Mars–Earth Hauler
            </p>
            <h2 className="mt-1 text-xl font-bold sm:text-2xl">
              Cockpit view · orbital docking bay
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-stone-300 transition hover:bg-white/10"
          >
            Leave seat <span className="ml-1 text-stone-500">R</span>
          </button>
        </div>

        <div className="relative mt-3 min-h-[260px] flex-1 overflow-hidden rounded-[2rem] border-[6px] border-stone-800 bg-gradient-to-b from-[#030712] via-[#071226] to-[#02040a] shadow-[inset_0_0_120px_rgba(0,0,0,0.9)]">
          <div className="cockpit-stars absolute inset-0 opacity-80" />
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_35%,rgba(0,0,0,0.55)_100%)]" />

          <div className="absolute inset-3 rounded-[1.4rem] border border-white/10" />
          <div className="absolute left-1/2 top-0 h-full w-1.5 -translate-x-1/2 bg-stone-900/70" />
          <div className="absolute left-0 top-1/2 h-1.5 w-full -translate-y-1/2 bg-stone-900/60" />

          <div className="absolute right-[8%] top-[12%] h-16 w-16 rounded-full bg-gradient-to-br from-sky-300 via-blue-500 to-emerald-800 shadow-[0_0_45px_rgba(56,189,248,0.55)] sm:h-24 sm:w-24">
            <span className="absolute left-2 top-4 h-2.5 w-4 rounded-full bg-emerald-300/70 sm:h-3 sm:w-5" />
            <span className="absolute right-2 top-8 h-2 w-5 rounded-full bg-emerald-200/60 sm:h-2.5 sm:w-6" />
          </div>

          <div className="absolute right-[12%] top-1/2 -translate-y-1/2">
            <div className="relative h-28 w-16 sm:h-36 sm:w-20">
              <div className="absolute bottom-0 left-1/2 h-16 w-10 -translate-x-1/2 rounded-t-md border border-cyan-300/30 bg-gradient-to-b from-stone-600 to-stone-800 sm:h-20 sm:w-12" />
              <div className="absolute bottom-14 left-1/2 h-3 w-16 -translate-x-1/2 rounded-full border border-cyan-300/60 bg-cyan-400/10 sm:bottom-16 sm:w-20" />
              <div className="absolute bottom-16 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-cyan-200 shadow-[0_0_12px_rgba(103,232,249,0.9)] sm:bottom-20" />
              <div className="absolute bottom-24 left-1/2 h-4 w-4 -translate-x-1/2 rotate-45 border border-cyan-300/30 bg-stone-700 sm:bottom-28" />
              <div className="absolute -bottom-2 left-1/2 h-2 w-20 -translate-x-1/2 rounded-full bg-cyan-400/20 blur-sm" />
              <p className="absolute -bottom-7 left-1/2 -translate-x-1/2 whitespace-nowrap text-[8px] uppercase tracking-[0.18em] text-cyan-300/70">
                cargo station
              </p>
            </div>
          </div>

          {dockingRockets > 0 ? (
            Array.from({ length: dockingRockets }).map((_, index) => (
              <div
                key={index}
                className="vacuum-dock-run absolute flex items-center gap-1.5"
                style={{
                  top: `${18 + (index % 6) * 11}%`,
                  animationDelay: `${index * 0.55}s`,
                }}
              >
                <span className="text-lg sm:text-2xl" aria-hidden="true">
                  🚀
                </span>
                <span className="rounded-full border border-cyan-300/20 bg-cyan-400/10 px-1.5 py-0.5 text-[8px] font-semibold text-cyan-200 sm:text-[10px]">
                  VAC-{index + 1}
                </span>
                <span className="docking-trail h-px w-10 bg-gradient-to-r from-transparent to-cyan-300/70 sm:w-16" />
              </div>
            ))
          ) : (
            <div className="absolute left-1/2 top-1/2 w-[min(80%,420px)] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-white/10 bg-black/40 p-4 text-center backdrop-blur">
              <p className="text-3xl" aria-hidden="true">
                🤖
              </p>
              <p className="mt-2 text-sm font-semibold">No vacuums in the bay yet.</p>
              <p className="mt-1 text-xs text-stone-400">
                Fly to Earth and buy a robot vacuum. Its own rocket will dock
                outside this window.
              </p>
            </div>
          )}

          <div className="pointer-events-none absolute left-4 top-4 rounded-xl border border-cyan-300/20 bg-black/40 px-3 py-2 backdrop-blur">
            <p className="text-[9px] uppercase tracking-[0.24em] text-cyan-300/70">
              Docking traffic
            </p>
            <p className="text-sm font-semibold text-cyan-100">
              {eco.robotVacuums} vacuum rocket
              {eco.robotVacuums === 1 ? "" : "s"} on approach
            </p>
            <p className="text-[10px] text-cyan-300/70">
              {status.stations} cargo station
              {status.stations === 1 ? "" : "s"} online
            </p>
          </div>

          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-4">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="text-[9px] uppercase tracking-[0.24em] text-stone-500">
                  Earth cargo premium
                </p>
                <p className="text-sm font-semibold text-emerald-300">
                  +{premium}% on every station rocket
                </p>
              </div>
              <p className="text-[10px] text-stone-400">
                Rockets launched: <b className="text-stone-200">{status.rocketLaunches}</b>
                {eco.vacuumEarned > 0 && (
                  <>
                    {" "}· vacuum earnings{" "}
                    <b className="text-emerald-300">{money(eco.vacuumEarned)}</b>
                  </>
                )}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3">
            <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.16em] text-stone-500">
              <span>
                Station hopper{status.stations === 1 ? "" : "s"}
              </span>
              <span className="text-stone-300">
                {status.stationCapacity > 0
                  ? `${Math.round(status.stationDust)} / ${status.stationCapacity}`
                  : "none yet"}
              </span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-black/60">
              <div
                className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-300 transition-[width] duration-200"
                style={{ width: `${fill}%` }}
              />
            </div>
            <p className="mt-1.5 text-[10px] text-stone-500">
              Each station auto-launches when full. You can fire all ready
              early.
            </p>
          </div>

          <button
            type="button"
            onClick={onLaunchCargo}
            disabled={status.stationDust < 1}
            className={[
              "rounded-2xl px-3 py-3 text-sm font-bold transition",
              status.stationDust >= 1
                ? "bg-gradient-to-r from-cyan-400 to-emerald-300 text-stone-950 hover:from-cyan-300 hover:to-emerald-200"
                : "cursor-not-allowed border border-white/10 bg-white/[0.04] text-stone-500",
            ].join(" ")}
          >
            🚀 Launch cargo to Earth
          </button>

          <button
            type="button"
            onClick={onFlyToEarth}
            disabled={!canFly}
            className={[
              "rounded-2xl px-3 py-3 text-sm font-bold transition",
              canFly
                ? "bg-gradient-to-r from-orange-500 to-amber-400 text-stone-950 hover:from-orange-400 hover:to-amber-300"
                : "cursor-not-allowed border border-white/10 bg-white/[0.04] text-stone-500",
            ].join(" ")}
          >
            Fly to Earth · {money(EARTH_FLIGHT_COST)}
          </button>
        </div>
      </div>
    </div>
  );
}
