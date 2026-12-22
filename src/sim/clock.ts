import type { Flight } from './types.ts';
import { CLOCK_RATE } from './tuning.ts';

/** Scheduled time from the first call to departure, rounded for the flight listings. */
export function boardingMinutes(flight: Flight): number {
  return Math.round(airlineMinutes(flight.departsAt - flight.boardingOpensAt));
}

/** Airline minutes and seconds until departure, e.g. "T-24:30", or "T+01:10" once late. */
export function countdown(flight: Flight, t: number): string {
  const airline = Math.round((flight.departsAt - t) * CLOCK_RATE);
  const abs = Math.abs(airline);
  const mm = String(Math.floor(abs / 60)).padStart(2, '0');
  const ss = String(abs % 60).padStart(2, '0');
  return `T${airline < 0 ? '+' : '-'}${mm}:${ss}`;
}

/** Airline minutes and seconds, e.g. "1:15", to compare with the clock. */
export function duration(watchSeconds: number, round = Math.round): string {
  const airline = round(watchSeconds * CLOCK_RATE);
  return `${Math.floor(airline / 60)}:${String(airline % 60).padStart(2, '0')}`;
}

/** Watch seconds as airline minutes, for text such as "held up 14 people for 6 minutes". */
export const airlineMinutes = (watchSeconds: number): number => (watchSeconds * CLOCK_RATE) / 60;
