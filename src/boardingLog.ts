// Tells the server about each boarding: the rules when it starts and the outcome when it ends. See "What the game records" in README.md.
import type { Flight, Recap, Rulebook } from './sim/types.ts';

/** `send` gets one boarding as JSON. Nothing that goes wrong here may disturb play. */
export function createBoardingLog(version: string, send: (body: string) => void) {
  let visitId = '';
  let boarding: ReturnType<typeof describe> | null = null;

  const describe = (flight: Flight, { cards, bags }: Rulebook, dialsChanged: boolean) => ({
    id: crypto.randomUUID(),
    visitId: (visitId ||= crypto.randomUUID()),
    version,
    flight: flight.id,
    seed: flight.seed,
    cards: cards.map(({ who, action }) => ({ who, action })),
    bags,
    dialsChanged,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? '', // some browsers do not know it
  });

  return {
    started(flight: Flight, rulebook: Rulebook, dialsChanged: boolean) {
      boarding = null;
      try {
        boarding = describe(flight, rulebook, dialsChanged);
        send(JSON.stringify(boarding));
      } catch { /* Browsers offer random ids only on secure addresses. */ }
    },
    finished({ passed, stars, spareSeconds, averageMood, seatedCount, total, jams, angriest }: Recap, dialsChanged: boolean) {
      if (!boarding) return;
      boarding.dialsChanged ||= dialsChanged;
      try {
        send(JSON.stringify({ ...boarding, result: { passed, stars, spareSeconds, averageMood, seatedCount, total, jams, angriest } }));
      } catch { /* The boarding still counts for the player. */ }
    },
  };
}

/** `keepalive` lets the request finish when the player leaves the page. */
export function postBoarding(body: string): void {
  fetch('/api/boardings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
}
