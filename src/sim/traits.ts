import type { HiddenTrait, Passenger, Sim, Trait } from './types.ts';
import { rowsAway } from './world.ts';

export const TRAITS: Record<Trait, { label: string; hidden: boolean; blurb: string }> = {
  withKids: { label: 'Travelling with kids', hidden: false, blurb: 'Moves as a small, slow convoy.' },
  frequentFlyer: { label: 'Frequent flyer', hidden: false, blurb: 'Quick, tidy, and expects you to have noticed.' },
  needsTime: { label: 'Needs extra time', hidden: false, blurb: 'Would like a little longer for the walk and the bag.' },
  folder: { label: 'The Folder', hidden: true, blurb: 'Carefully folds a coat while the aisle waits.' },
  hoverer: { label: 'The Hoverer', hidden: true, blurb: 'Stands at the front of the line 25 minutes early.' },
  binHog: { label: 'The Bin Hog', hidden: true, blurb: 'Uses the first bin with space, not the nearest one.' },
  sprinter: { label: 'The Sprinter', hidden: true, blurb: 'Arrives at the last second, out of breath.' },
  restroomRunner: { label: 'The Restroom Runner', hidden: true, blurb: 'Should have gone at the gate.' },
  sneakyBag: { label: 'The Optimist', hidden: true, blurb: 'Is sure that bag will fit.' },
};

export const isHidden = (t: Trait): t is HiddenTrait => TRAITS[t].hidden;

/** True once the player could have seen this habit at work. */
export function hasShown(trait: HiddenTrait, p: Passenger, sim: Sim): boolean {
  const did = (type: Sim['events'][number]['type'], detail?: string) =>
    sim.events.some((e) => e.type === type && e.passengerId === p.id && (detail === undefined || e.detail === detail));
  const { phase, bagBin } = sim.passengers[p.id];
  switch (trait) {
    case 'folder': return did('folding');
    case 'hoverer': return did('hovering');
    case 'binHog': return bagBin !== null && rowsAway(bagBin, p.seat.row) > 0;
    case 'sprinter': return phase !== 'away';
    case 'restroomRunner': return did('restroom');
    // A bag taken only because of the carry-on limit was never measured, so its size stays a secret.
    case 'sneakyBag': return did('bagRejected') || did('bagChecked', 'oversized');
  }
}
