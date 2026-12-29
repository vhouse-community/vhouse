import { BadRequestException, NotFoundException } from "@nestjs/common";
import type { Database } from "./database";
import { shiftDay, tehranWeekStart } from "./time";

export type CupRound = { round: string; startsAt: Date; endsAt: Date };
export type Cup = CupRound & { enabled: boolean };

/** The seven-day round used until an admin saves dates in the panel. */
export function cupRound(day = process.env.VIBE_START_DATE || "2026-12-26"): CupRound {
  const startsAt = new Date(`${day}T00:00:00+03:30`);
  if (!Number.isFinite(startsAt.getTime()) || tehranWeekStart(startsAt) !== day) {
    throw new Error("VIBE_START_DATE must be a Saturday (YYYY-MM-DD) in Tehran.");
  }
  return { round: day, startsAt, endsAt: new Date(`${shiftDay(day, 7)}T00:00:00+03:30`) };
}

/** The round everyone sees now. Without saved settings or VIBE_START_DATE the cup stays off. */
export async function currentCup(database: Pick<Database, "vibeCampaign">): Promise<Cup> {
  const saved = await database.vibeCampaign.findFirst({
    orderBy: [{ createdAt: "desc" }, { round: "desc" }],
    select: { round: true, startsAt: true, endsAt: true, enabled: true },
  });
  return saved ?? { ...cupRound(), enabled: Boolean(process.env.VIBE_START_DATE) };
}

/** For public routes: a cup that is switched off does not exist. */
export async function publicCup(database: Pick<Database, "vibeCampaign">) {
  const cup = await currentCup(database);
  if (!cup.enabled) throw new NotFoundException("The cup is not available.");
  return cup;
}

export function requireOpen({ startsAt, endsAt }: CupRound, now = new Date()) {
  if (now < startsAt || now >= endsAt) throw new BadRequestException("The cup is closed.");
  return now;
}
