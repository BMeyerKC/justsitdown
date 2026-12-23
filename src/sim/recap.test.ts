import { describe, expect, it } from 'vitest';
import { buildRecap } from './recap.ts';
import type { Jam, JamCause, MoodReason, Passenger, PassengerState, Sim } from './types.ts';

/** 45 people in rows 1-45, all seated at t=100 with mood 70. Departs at 120; stars for that, at 25 s spare and at mood 75. */
function finished(edit: (sim: Sim) => void = () => {}): Sim {
  const crowd = Array.from({ length: 45 }, (_, id) => ({
    id, name: `Name${id} X.`, seat: { row: id + 1, letter: 'C' }, arrivesAt: id, traits: [], carryOn: { size: 2 },
  })) as unknown as Passenger[];
  const passengers = crowd.map(({ id }) => ({ id, mood: 70, moodLog: [], scannedAt: 50 + id, seatedAt: 100 })) as unknown as PassengerState[];
  const sim = {
    t: 100, finishedAt: 100, passengers, jams: [], events: [],
    flight: { crowd, boardingOpensAt: 20, departsAt: 120, starSpareSeconds: 25, starMood: 75 },
    rulebook: { cards: [], bags: { sizer: false, carryOnLimit: null, ownRowOnly: false } },
    plan: { groups: [{ label: 'General boarding', passengerIds: [] }], callSeconds: 1.5 },
  } as unknown as Sim;
  edit(sim);
  return sim;
}
const jam = (passengerId: number, cause: JamCause, personSeconds: number, victims: number[], startedAt = 0, aisleSeconds: Record<number, number> = {}): Jam =>
  ({ passengerId, cause, personSeconds, victims, startedAt, aisleSeconds,
    delaySeconds: Object.fromEntries(victims.map((id) => [id, personSeconds / victims.length])) });
const lose = (sim: Sim, id: number, reason: MoodReason, delta: number) => {
  sim.passengers[id].moodLog.push({ t: 1, reason, delta });
  sim.passengers[id].mood += delta;
};
const allMood = (sim: Sim, mood: number) => sim.passengers.forEach((p) => (p.mood = mood));
const lastSatAt = (sim: Sim, t: number) => (sim.passengers[3].seatedAt = t);

describe('verdict', () => {
  it.each([
    ['on time only', 70, 100, 1],
    ['exactly on the departure time', 70, 120, 1],
    ['fast, however low the mood', 10, 95, 2],
    ['late', 70, 120.05, 0],
    ['late but happy', 75, 120.05, 1],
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
    const recap = buildRecap(finished((s) => {
      allMood(s, 90);
      s.passengers[3].seatedAt = null;
    }));
    expect(recap).toMatchObject({ passed: false, stars: 0, onTime: false, seatedCount: 44 });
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
    expect(recap.jams[0]).toMatchObject({ personSeconds: 37, name: '5C Name4' });
    expect(recap.jams[0].text).toBe('5C Name4 folded a coat, then wrestled a bag into a bin. 3 people were held up. The longest wait was 72 seconds.');
    expect(recap.jams[1].text).toBe('9C Name8 folded a coat. One person waited 120 seconds.');
    expect(buildRecap(finished((s) => s.jams.push(jam(1, 'desk', 5, [2])))).jams).toEqual([]);
  });

  it('reports the longest individual delay across causes, including time at the gate', () => {
    const recap = buildRecap(finished((s) => {
      s.jams.push(
        { ...jam(4, 'folding', 20, [5, 6]), delaySeconds: { 5: 12, 6: 8 } },
        { ...jam(4, 'stowing', 15, [5, 6], 1, { 5: 6.5, 6: 8.5 }), delaySeconds: { 5: 6.5, 6: 8.5 } },
      );
    }));
    expect(recap.jams[0].text).toContain('2 people were held up. The longest wait was 74 seconds.');
  });

  it('says why someone held up the desk', () => {
    const recap = buildRecap(finished((s) => {
      s.jams.push(jam(4, 'desk', 30, [5, 6]), jam(8, 'desk', 20, [9, 10]));
      s.events.push({ t: 1, type: 'bagChecked', passengerId: 4, detail: 'limit' });
    }));
    expect(recap.jams.map((j) => j.text)).toEqual([
      '5C Name4 had a bag taken at the desk, as you asked. 2 people were held up. The longest wait was 60 seconds.',
      '9C Name8 tried to board with the wrong group. 2 people were held up. The longest wait was 40 seconds.',
    ]);
  });
});

describe('angriest', () => {
  it('explains line-jumps by gate and boarding order, with the next biggest reason', () => {
    const recap = buildRecap(finished((s) => {
      s.passengers[0].scannedAt = 87.5; // after the 37 people scanned from t=51 to t=87 who came later
      s.jams.push(jam(12, 'folding', 40, [0, 1], 0, { 0: 9 }), jam(13, 'desk', 90, [0]));
      lose(s, 0, 'lineJumped', -20);
      lose(s, 0, 'blocked', -4);
      lose(s, 0, 'squeezed', -2);
      lose(s, 1, 'waiting', -10);
    }));
    expect(recap.angriest).toEqual({
      passengerId: 0, name: '1C, Name0 X.', mood: 44, text: '1C, Name0 X.: got to the gate first, boarded thirty-eighth; got stuck behind 13C Name12',
    });
  });

  it('blames whoever cost this passenger the most time, not the biggest jam', () => {
    const recap = buildRecap(finished((s) => {
      s.jams.push(
        jam(12, 'folding', 90, [0, 1], 0, { 0: 2, 1: 88 }),
        jam(14, 'stowing', 10, [0], 0, { 0: 5 }),
        jam(14, 'sittingDown', 10, [0], 0, { 0: 5 }),
        jam(15, 'stowing', 10, [0], 0, { 0: 8 }),
      );
      lose(s, 0, 'blocked', -20);
    }));
    expect(recap.angriest.text).toBe('1C, Name0 X.: got stuck behind 15C Name14');
  });

  it('blames nobody when only the gate line was held up', () => {
    const recap = buildRecap(finished((s) => {
      s.jams.push(jam(12, 'folding', 90, [0]));
      lose(s, 0, 'blocked', -20);
    }));
    expect(recap.angriest.text).toBe('1C, Name0 X.: stood in a line that had stopped');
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
  it('counts the same distinct people in the observation and the hold-up', () => {
    const recap = buildRecap(finished((s) => {
      s.jams.push(jam(2, 'stowing', 50, [20, 21]), jam(2, 'sittingDown', 5, [21, 22]));
    }));
    expect(recap.hint).toBe('All 3 people held up by 3C Name2 had seats farther back.');
    expect(recap.jams[0].text).toContain('3 people were held up');
  });
  it('points at the biggest problem', () => {
    expect(hint((s) => s.jams.push(jam(2, 'stowing', 50, [1, 20, 21]), jam(3, 'findingBin', 20, [4]))))
      .toBe('2 of the 3 people held up by 3C Name2 had seats farther back.');
    expect(hint((s) => s.jams.push(jam(20, 'stowing', 50, [18, 19])))).toMatch(/same few rows/);
    expect(hint((s) => s.jams.push(jam(2, 'stowing', 50, [3])))).toMatch(/same few rows/); // one row deeper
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

  it('names whoever still disagrees after three stars', () => {
    const won = (edit: (s: Sim) => void = () => {}) => hint((s) => {
      s.passengers.forEach((p) => (p.seatedAt = 90));
      allMood(s, 90);
      edit(s);
    });
    expect(won((s) => lose(s, 7, 'waiting', -30))).toBe('That worked, though 8C Name7 would disagree.');
    expect(won()).toBe('That worked, so leave it alone.');
    expect(won((s) => (s.rulebook.cards = Array(2).fill({})))).toMatch(/one card fewer/);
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
