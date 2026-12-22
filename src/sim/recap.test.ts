import { describe, expect, it } from 'vitest';
import { buildRecap } from './recap.ts';
import type { Jam, JamCause, MoodReason, Passenger, PassengerState, Sim } from './types.ts';

/** 45 people in rows 1-45, all seated at t=100 with mood 70. Departs at 120; floor 60, stars at 20 s spare and mood 75. */
function finished(edit: (sim: Sim) => void = () => {}): Sim {
  const crowd = Array.from({ length: 45 }, (_, id) => ({
    id, name: `Name${id} X.`, seat: { row: id + 1, letter: 'C' }, arrivesAt: id, traits: [], carryOn: { size: 2 },
  })) as unknown as Passenger[];
  const passengers = crowd.map(({ id }) => ({ id, mood: 70, moodLog: [], scannedAt: 50 + id, seatedAt: 100 })) as unknown as PassengerState[];
  const sim = {
    t: 100, finishedAt: 100, passengers, jams: [], events: [],
    flight: { crowd, boardingOpensAt: 20, departsAt: 120, moodFloor: 60, starSpareSeconds: 25, starMood: 75 },
    rulebook: { cards: [], bags: { sizer: false, carryOnLimit: null, ownRowOnly: false } },
    plan: { groups: [{ label: 'General boarding', passengerIds: [] }], callSeconds: 1.5 },
  } as unknown as Sim;
  edit(sim);
  return sim;
}
const jam = (passengerId: number, cause: JamCause, personSeconds: number, victims: number[], startedAt = 0): Jam =>
  ({ passengerId, cause, personSeconds, victims, startedAt });
const lose = (sim: Sim, id: number, reason: MoodReason, delta: number) => {
  sim.passengers[id].moodLog.push({ t: 1, reason, delta });
  sim.passengers[id].mood += delta;
};
const allMood = (sim: Sim, mood: number) => sim.passengers.forEach((p) => (p.mood = mood));
const lastSatAt = (sim: Sim, t: number) => (sim.passengers[3].seatedAt = t);

describe('verdict', () => {
  it.each([
    ['plain pass', 70, 100, 1],
    ['exactly on the mood floor and the departure time', 60, 120, 1],
    ['just under the mood floor', 59.9, 100, 0],
    ['late', 90, 120.05, 0],
    ['exactly on the time star', 70, 95, 2],
    ['exactly on the mood star', 75, 100, 2],
    ['both stars', 75, 95, 3],
  ])('%s', (_, mood, satAt, stars) => {
    const recap = buildRecap(finished((s) => {
      s.passengers.forEach((p) => (p.seatedAt = 90));
      allMood(s, mood);
      lastSatAt(s, satAt);
    }));
    expect(recap.stars).toBe(stars);
    expect(recap.passed).toBe(stars > 0);
    expect(recap.spareSeconds).toBeCloseTo(120 - satAt);
  });

  it('copes with nobody seated, no jams and no complaints', () => {
    const recap = buildRecap(finished((s) => {
      s.passengers.forEach((p) => Object.assign(p, { seatedAt: null, scannedAt: null }));
      s.finishedAt = 210;
    }));
    expect(recap).toMatchObject({ passed: false, stars: 0, onTime: false, allSeated: false, seatedCount: 0, total: 45, spareSeconds: -90, jams: [] });
    expect(recap.angriest.text).toBe('1C, Name0 X.: no complaints, just a face');
    expect(recap.headline).toMatch(/[Nn]obody/);
    expect(recap.hint).toBeTruthy();
  });

  it('fails with one person standing, even before departure', () => {
    const recap = buildRecap(finished((s) => (s.passengers[3].seatedAt = null)));
    expect(recap).toMatchObject({ passed: false, onTime: false, seatedCount: 44 });
  });
});

describe('jams', () => {
  it('merges causes per passenger, ranks, keeps three and drops trivial ones', () => {
    const jams = [
      jam(4, 'stowing', 16, [6, 7], 9), jam(4, 'folding', 20, [5, 6], 3), jam(4, 'sittingDown', 1, [5], 15),
      jam(8, 'folding', 30, [9]), jam(9, 'stowing', 10, [10, 11]), jam(10, 'stowing', 8, [11]), jam(11, 'stowing', 5, [12]),
    ];
    const recap = buildRecap(finished((s) => s.jams.push(...jams)));
    expect(recap.jams.map((j) => j.passengerId)).toEqual([4, 8, 9]);
    expect(recap.jams[0].personSeconds).toBe(37);
    expect(recap.jams[0].text).toBe('5C Name4 folded a coat, then wrestled a bag into a bin, costing 3 people a combined 6 airline minutes');
    expect(recap.jams[1].text).toBe('9C Name8 folded a coat, costing 1 person 5 airline minutes');
    expect(buildRecap(finished((s) => s.jams.push(jam(1, 'desk', 5, [2])))).jams).toEqual([]);
  });
});

describe('angriest', () => {
  it('explains line-jumps by gate and boarding order, with the next biggest reason', () => {
    const recap = buildRecap(finished((s) => {
      s.passengers[0].scannedAt = 87.5; // after the 37 people scanned from t=51 to t=87 who came later
      s.jams.push(jam(12, 'folding', 40, [0, 1]), jam(13, 'desk', 90, [0]));
      lose(s, 0, 'lineJumped', -20);
      lose(s, 0, 'blocked', -4);
      lose(s, 0, 'squeezed', -2);
      lose(s, 1, 'waiting', -10);
    }));
    expect(recap.angriest).toEqual({
      passengerId: 0, mood: 44, text: '1C, Name0 X.: got to the gate first, boarded thirty-eighth; got stuck behind 13C Name12',
    });
  });

  it('does not claim a unique first place when several were there from the start', () => {
    const recap = buildRecap(finished((s) => {
      s.flight.crowd[1].arrivesAt = 0;
      s.passengers[0].scannedAt = 70.5;
      lose(s, 0, 'lineJumped', -20);
    }));
    expect(recap.angriest.text).toBe('1C, Name0 X.: was among the first at the gate, boarded twenty-first');
  });
});

describe('hint', () => {
  const hint = (edit: (s: Sim) => void) => buildRecap(finished(edit)).hint;
  it('points at the biggest problem', () => {
    expect(hint((s) => s.jams.push(jam(2, 'stowing', 50, [20, 21]), jam(3, 'findingBin', 20, [4])))).toMatch(/front rows/);
    expect(hint((s) => s.jams.push(jam(20, 'stowing', 50, [18, 19])))).toMatch(/same few rows/);
    expect(hint((s) => s.jams.push(jam(2, 'bagToDoor', 50, [20])))).toMatch(/ran out of room/);
    expect(hint((s) => {
      s.flight.crowd[2].carryOn!.size = 3;
      s.jams.push(jam(2, 'bagToDoor', 50, [20]));
    })).toMatch(/never going to fit/);
    expect(hint((s) => {
      lose(s, 2, 'bagTaken', -1);
      s.jams.push(jam(2, 'desk', 50, [20]));
    })).toMatch(/bags at the desk/);
    expect(hint((s) => {
      s.plan.groups = Array(6).fill(s.plan.groups[0]);
      lose(s, 2, 'confused', -1);
      s.jams.push(jam(2, 'desk', 50, [20]));
    })).toMatch(/6 groups/);
  });

  it('weighs mood only when mood is what fell short', () => {
    const jumps = (s: Sim) => {
      s.jams.push(jam(2, 'findingBin', 20, [4]));
      lose(s, 0, 'lineJumped', -30);
      lose(s, 1, 'lineJumped', -30);
    };
    expect(hint(jumps)).toMatch(/^2 people watched a later arrival/);
    expect(hint((s) => { allMood(s, 95); jumps(s); })).toMatch(/bins/);
    expect(hint((s) => { jumps(s); allMood(s, 20); lastSatAt(s, 130); })).toMatch(/bins/); // late: only time counts
  });
});
