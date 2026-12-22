import type { CarryOn, Look, Passenger, Trait, World } from './types.ts';
import { makeRng, type Rng } from './rng.ts';

const FIRST_NAMES = (
  'Aisha Akira Alejandra Amara Anders Anika Anton Aroha Beatriz Benoit Bjorn Brigid Carlos Chidi Chloe Dalia Darius Declan ' +
  'Delphine Diego Dmitri Ebony Eitan Elena Emeka Esther Fatima Felix Fiona Freya Gareth Giulia Grace Gustavo Hana Hassan ' +
  'Henrik Hugo Imani Ines Ingrid Isaac Ivan Jamal Jasper Jin Joao Jocelyn Kaito Kamala Keiko Kofi Kwame Laila Lars Leilani ' +
  'Linh Lorenzo Lucia Mae Mahmoud Malik Marcus Marisol Mateo Mei Mina Moana Nadia Naveen Ngozi Niamh Nikolai Noor Olga Omar ' +
  'Oscar Paloma Parisa Pedro Petra Pilar Priya Quentin Rafael Rania Ravi Rosa Ruth Samir Sanjay Sven Tamsin Tariq Tomasz ' +
  'Uma Vera Viktor Wanjiru Wei Winston Xiomara Yara Yusuf Zanele Zofia'
).split(' ');
const INITIALS = [...'ABCDEFGHIJKLMNOPRSTVWYZ'];

const BODIES: Look['body'][] = ['slim', 'average', 'average', 'wide'];
const SKINS = [0xffdfc4, 0xf3c6a0, 0xe5ac7c, 0xcf9163, 0xb0744a, 0x8f5a38, 0x6d4229, 0x4b2d1f];
const HAIRS = [0x17130f, 0x2b1d14, 0x4a2f1d, 0x7a4a26, 0xb5562a, 0xd9ab57, 0x9a9a9a, 0xe4e2dc];
const HAIR_STYLES: Look['hairStyle'][] = ['short', 'long', 'bun', 'curly', 'cap', 'bald'];
// Warm and saturated, with no teal or cream, so people stand out from the carpet and the cabin floor.
const TOPS = [0xe8481f, 0xffb000, 0xd6336c, 0x7048e8, 0x3454d1, 0x8fc31f, 0x8b1e3f, 0xff7f6b, 0xb5179e, 0xf76707, 0xffe14d];
const BAG_COLORS = [0x22252b, 0x3d4451, 0x8a1c2c, 0x274690, 0xd9480f, 0x6a4c93, 0x5c4033, 0xf2b705];

/** One item from each of `n` equal stretches of the list, so picks never bunch up. */
function spread<T>(rng: Rng, items: readonly T[], n: number): T[] {
  const edge = (i: number) => Math.floor((i * items.length) / n);
  return Array.from({ length: n }, (_, i) => items[rng.int(edge(i), edge(i + 1) - 1)]);
}

function shuffle<T>(rng: Rng, items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** How many of each to expect among 50 passengers. */
const USUAL_MIX = {
  families: 2,
  couples: 4,
  sprinter: 2,
  hoverer: 3,
  binHog: 3,
  folder: 2,
  restroomRunner: 2,
  sneakyBag: 1,
  needsTime: 3,
  frequentFlyer: 7,
  obviouslyBigBag: 1,
  carryOns: 40,
  largeBags: 22,
};
export type CrowdMix = typeof USUAL_MIX;

/** Fills every seat. The mix decides what kind of crowd it is; the seed decides who is who. */
export function makeCrowd(world: World, seed: number, boardingOpensAt: number, departsAt: number, changes: Partial<CrowdMix> = {}): Passenger[] {
  const mix = { ...USUAL_MIX, ...changes };
  const rng = makeRng(seed);
  const share = (per50: number) => Math.round((per50 * world.seats.length) / 50);

  const people = world.seats.map(
    ({ row, letter }): Passenger => ({
      id: -1, // set once arrival order is known
      name: '',
      look: {
        body: rng.pick(BODIES),
        skin: rng.pick(SKINS),
        hair: rng.pick(HAIRS),
        hairStyle: rng.pick(HAIR_STYLES),
        top: rng.pick(TOPS),
      },
      seat: { row, letter },
      partyId: null,
      arrivesAt: 0,
      walkSpeed: rng.range(1.15, 1.6),
      fumble: rng.range(0.9, 1.5),
      patience: rng.range(0.05, 0.95),
      traits: [],
      carryOn: null,
      personalItem: rng.chance(0.8),
    }),
  );
  const has = (p: Passenger, trait: Trait) => p.traits.includes(trait);

  // Parties, at most one per row, seated inwards from a window. The last row is skipped because it can be short.
  const parties: Passenger[][] = [];
  const seatParty = (row: number, size: number) => {
    const inRow = people.filter((p) => p.seat.row === row);
    if (rng.chance(0.5)) inRow.reverse();
    const party = inRow.slice(0, size);
    for (const p of party) p.partyId = parties.length;
    parties.push(party);
    return party;
  };
  // Keep families in economy, where three adjacent seats fit on one side.
  const rows = world.rowS.slice(1).map((_, i) => i + 1).filter((row) => row > world.firstClassRows);
  const familyRows = spread(rng, rows, share(mix.families));
  const coupleRows = spread(rng, rows.filter((r) => !familyRows.includes(r)), share(mix.couples));
  familyRows.forEach((row, i) => {
    const [child, ...adults] = seatParty(row, i % 2 === 0 ? 3 : 2);
    child.traits.push('withKids');
    child.look.body = 'small';
    if (child.look.hairStyle === 'bald') child.look.hairStyle = 'short';
    child.walkSpeed = 1.05;
    for (const p of adults) {
      p.traits.push('withKids');
      p.walkSpeed = 1.1;
      p.fumble = rng.range(1.1, 1.4);
    }
  });
  for (const row of coupleRows) seatParty(row, 2);

  // Characters. Everyone outside the families gets at most one trait.
  const give = (trait: Trait & keyof CrowdMix, allowed: (p: Passenger) => boolean = () => true) => {
    const picked = spread(rng, people.filter((p) => p.traits.length === 0 && allowed(p)), share(mix[trait]));
    for (const p of picked) p.traits.push(trait);
    return picked;
  };
  const alone = (p: Passenger) => p.partyId === null;
  for (const p of give('sprinter', alone)) p.walkSpeed = 1.6;
  give('hoverer', alone);
  // A hog in the front rows would only be using their own bin.
  give('binHog', (p) => p.seat.row > rows.length / 3);
  give('folder');
  give('restroomRunner');
  give('sneakyBag');
  for (const p of give('needsTime')) {
    p.walkSpeed = rng.range(0.95, 1.05);
    p.fumble = rng.range(1.3, 1.6);
  }
  for (const p of give('frequentFlyer')) {
    p.walkSpeed = rng.range(1.35, 1.6);
    p.fumble = rng.range(0.7, 0.85);
  }

  // Carry-ons.
  const pack = (p: Passenger, size: CarryOn['size'], looksBig = false) =>
    (p.carryOn = { size, looksBig, color: rng.pick(BAG_COLORS) });
  const hogs = people.filter((p) => has(p, 'binHog'));
  for (const p of hogs) pack(p, 2);
  for (const p of people) if (has(p, 'sneakyBag')) pack(p, 3);
  for (const p of spread(rng, people.filter((p) => p.traits.length === 0), share(mix.obviouslyBigBag))) pack(p, 3, true);
  const packed = people.filter((p) => p.carryOn).length;
  const packing = shuffle(rng, people.filter((p) => !p.carryOn && p.look.body !== 'small')).slice(0, Math.max(0, share(mix.carryOns) - packed));
  packing.forEach((p, i) => pack(p, i < share(mix.largeBags) - hogs.length ? 2 : 1));

  // Arrivals. Shuffled first, so that ties at the gate say nothing about seats.
  const units = shuffle(rng, [...parties, ...people.filter(alone).map((p) => [p])]);
  let early = share(32) - share(mix.hoverer); // hoverers make up the rest
  for (const unit of units) {
    let at: number;
    if (has(unit[0], 'sprinter')) at = departsAt * rng.range(0.6, 0.64); // last of all, yet early enough that the rules still decide the finish
    else if (has(unit[0], 'hoverer')) at = rng.range(1, 4);
    else if (early > 0) {
      early -= unit.length;
      at = rng.chance(0.35) ? 0 : rng.range(0, boardingOpensAt - 6);
    } else at = boardingOpensAt + (departsAt * 0.4 - boardingOpensAt) * rng.next() ** 1.5;
    unit.forEach((p, i) => (p.arrivesAt = at === 0 ? 0 : at + i * 0.6));
  }

  // Names. A party shares its initial.
  const firstNames = shuffle(rng, FIRST_NAMES);
  const used = new Set<string>();
  let n = 0;
  for (const unit of units) {
    const firsts = unit.map(() => firstNames[n++ % firstNames.length]);
    let names: string[];
    do {
      const initial = rng.pick(INITIALS);
      names = firsts.map((first) => `${first} ${initial}.`);
    } while (names.some((name) => used.has(name)));
    unit.forEach((p, i) => (p.name = names[i]));
    for (const name of names) used.add(name);
  }

  const crowd = units.flat().sort((a, b) => a.arrivesAt - b.arrivesAt);
  crowd.forEach((p, i) => (p.id = i));
  return crowd;
}
