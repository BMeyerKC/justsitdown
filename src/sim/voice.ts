import type { Boost, HiddenTrait, MoodReason, Passenger, PassengerState, Phase, Sim, VisibleTrait } from './types.ts';
import { hasShown, isHidden } from './traits.ts';

/** Moments when a passenger may speak. */
export type Line =
  | 'hovering' | 'queueing' | 'lineJumped' | 'confused' | 'folding' | 'stowing' | 'tightFit' | 'forcingBag'
  | 'blocked' | 'blockedByBag' | 'blockedByCoat' | 'blockedByShuffle' | 'blockedByReturn'
  | 'bagRejected' | 'bagTaken' | 'binFull' | 'binHog' | 'restroom' | 'squeeze' | 'letMeIn'
  | 'sprinting' | 'seated' | 'watching' | 'coffee' | 'charge' | 'call' | 'laps' | 'minding' | Boost;

const LINES: Record<Line, string[]> = {
  coffee: [
    'The large. Obviously.',
    'This was eleven dollars.',
    "It's hot. It's too hot.",
    'Now I can cope.',
    'They spelled my name wrong.',
    'One more for the road. Sky.',
  ],
  charge: [
    'Four percent. Just in time.',
    'This one works! It works.',
    'Nobody unplug that.',
    'My boarding pass is in there.',
    'I live here now.',
    'Is this your cable?',
  ],
  call: [
    'No, YOU hang up.',
    "I'm at the airport. AIRPORT.",
    'Yes. No. Yes. No.',
    "Let's circle back. I am, too.",
    "You're breaking up. Hello?",
    "I can't talk, I'm on a call.",
  ],
  laps: [
    "I'm a plane!",
    'Neeeeeoooow!',
    'Again! Again!',
    'You are the runway!',
    'Are we there yet?',
    "Can't catch me!",
  ],
  minding: [
    'Walking feet, please!',
    'Get it all out now.',
    'Not on the furniture!',
    'Five more laps. Then we sit.',
    'They slept great, thank you.',
    'We are being a quiet plane.',
  ],
  fairTurn: [
    'First here, first on. Lovely.',
    'I was early, and it counted.',
    'Being early paid off. Finally.',
    'A fair line. I may tell people.',
    'My turn, and it is my turn.',
    'So the early train was worth it.',
  ],
  lookedAfter: [
    'They called us first. Us!',
    'Somebody thought of us.',
    'Well, that was considerate.',
    'No rush at all. How odd.',
    'I could get used to this.',
    'Whoever planned this, thank you.',
  ],
  clearRun: [
    'That was... easy?',
    'Nobody in the way. Suspicious.',
    'Did not stop once.',
    'Straight to my seat. Imagine.',
    'Quickest aisle of my life.',
    'Is everyone else on this flight?',
  ],
  easyStow: [
    'In first time.',
    'Right above my seat. Perfect.',
    'Look at that. It just fits.',
    'Room to spare up there.',
    'One push, and done.',
    'The bin and I get along.',
  ],
  hovering: [
    "I'm not in line. I'm near it.",
    'Is this the line?',
    'Just stretching my legs. Here.',
    'They might call us early.',
    "Don't mind me.",
    'I like to be ready.',
    'Has it started? Looks started.',
  ],
  queueing: [
    'This is everyone. All of us.',
    "They've opened. Go, go.",
    'We all leave at the same time.',
    'Passport? No. Right. Domestic.',
    "We stood up. Now we stand.",
    'My pass was open a second ago.',
    'Is the line meant to be wide?',
  ],
  lineJumped: [
    'I was here first.',
    'Oh, we just go now?',
    'Interesting.',
    "I've been here an hour.",
    'No, no. After you.',
    'Did that one just arrive?',
    'So the line is decorative.',
    'I see how it is.',
  ],
  confused: [
    'Which group is this?',
    'Did they say two or three?',
    'Is that us?',
    'What did the speaker say?',
    'My pass says something else.',
    "I'll just stand here and see.",
    'Are you in my group?',
  ],
  blocked: [
    'Any day now.',
    'I can see my seat from here.',
    "What's the holdup?",
    'Are we moving?',
    'Take your time. Really.',
    'We all want to sit.',
    'And we wait.',
    'Step into your row, maybe?',
    'I live in this aisle now.',
    '*sighs through nose*',
    'My arm has gone numb.',
    'Somebody say something.',
  ],
  blockedByBag: [
    "It's one bag.",
    'Turn it. No, the other way.',
    'That bag is winning.',
    'Handle down, maybe?',
    'Does it have to go up there?',
    'Is there a manual for that?',
  ],
  blockedByCoat: [
    'Is that a coat?',
    'Just sit down.',
    'We are waiting for a coat.',
    "It's a coat. Put it down.",
    "That's a lot of care.",
    'Nobody will see the creases.',
    'Wear it. Just wear it.',
  ],
  blockedByShuffle: [
    'Why was the aisle seat first?',
    'Everybody up, then.',
    'They only just sat down.',
    'Nobody thought about this.',
    'Knees. So many knees.',
    'In, out, in again. Lovely.',
  ],
  blockedByReturn: [
    'That bag again.',
    "It's coming back. Why?",
    'Did anyone measure that?',
    'Goodbye again, bag.',
    'It did not fit. We saw.',
    'Make room for the bag.',
  ],
  folding: [
    'It creases.',
    'Sleeves first.',
    'One more fold.',
    'Almost. No. Again.',
    "It's wool.",
    'You have to do it properly.',
    'Nobody rush me.',
  ],
  stowing: [
    'Wheels in or wheels out?',
    'One second.',
    'It goes in sideways.',
    'Nearly.',
    'Let me just turn it.',
    'Sorry. Sorry.',
    'Hang on, I need my charger.',
    'Handle down. Handle DOWN.',
    "And it's in. Almost.",
    'Does this one close?',
    'It was lighter at home.',
    'Up you go.',
  ],
  tightFit: [
    "Two big ones. It'll go.",
    'Whose bag is this?',
    'Breathe in, bag.',
    "There's room if we shift this.",
    'If yours moves over a bit...',
    'Is this one yours?',
  ],
  forcingBag: [
    'It fit last time.',
    'It just needs a push.',
    'Give it some shoulder.',
    'The bin is wrong.',
    "It's basically in.",
    'If I take out one shoe...',
    'Bins used to be bigger.',
  ],
  bagRejected: [
    'Coming back through.',
    "Excuse me. It didn't fit.",
    'Yes, all the way back.',
    "It's soft-sided, though.",
    'Bag coming through.',
    "Don't say anything.",
    'It was fine on the way here.',
  ],
  bagTaken: [
    'My charger was in there.',
    'Will I see it again?',
    "It's not that big.",
    'But I packed light for this.',
    'I paid to not check a bag.',
    'Careful, it has a wheel.',
    'Fine. Take it.',
  ],
  binFull: [
    'Full.',
    'Also full.',
    'Who has three coats up here?',
    'So where does mine go?',
    "Two suitcases. That's it. Full.",
    "That's my row's bin.",
    'I was promised a bin.',
  ],
  binHog: [
    'This bin will do.',
    'This row looks roomy.',
    "They're all the same bin.",
    "I'll grab it on the way out.",
    'There was a gap. I filled it.',
    "Bins don't have names on them.",
    'First one open. Lovely.',
  ],
  restroom: [
    'Sorry, I need the restroom.',
    'It cannot wait.',
    'Coming through. Urgent.',
    'I should have gone earlier.',
    'It was a large coffee.',
    'Is it free? Is it free?',
    "Tell me there's no line.",
  ],
  squeeze: [
    'Sorry. Sorry. Sorry.',
    'Can I just...',
    'Mind the bag.',
    'Squeezing past.',
    'Everybody lean.',
    "'Scuse me.",
    'We are close friends now.',
  ],
  letMeIn: [
    "Hi. I'm in there.",
    "That one's mine. Past you.",
    'Sorry, could I get in?',
    "Don't get up. No, do.",
    'It says I sit in there.',
    'Room for one more?',
    "The empty seat was mine. Sorry.",
  ],
  sprinting: [
    'Wait! Wait. Hi.',
    'Is it still open?',
    'I made it. Did I make it?',
    "I'm here! I'm here.",
    'Wrong terminal. Long story.',
    'Hold the door!',
    'I had loads of time.',
  ],
  seated: [
    'Finally.',
    'That is my armrest.',
    'Headphones on.',
    'Made it. Could be worse.',
    'Row found. Seat found. Done.',
    'Belt on. Not moving.',
  ],
  watching: [
    "Why isn't anyone sitting down?",
    'Now nobody move.',
    'Nobody ask me to move.',
    "I sat down. It's not hard.",
    'Row numbers. Right there.',
    "I'd have been faster.",
  ],
};

/** Works for any whole number, including negative ones. */
const pick = <T>(items: readonly T[], n: number): T => items[((n % items.length) + items.length) % items.length];

/** A short bubble (max 32 characters). `n` picks the variant, so the caller stays deterministic. */
export function say(line: Line, n: number): string {
  return pick(LINES[line], n);
}

const MUMBLES: [string, string][] = [
  ['Mmrf flrm nw brdng', 'hrmbl thnk yu'],
  ['Krrsh... ladzn gnnlmn', 'pls hv yr psss rddy'],
  ['Gd mrnng fmbl wmbl', 'nly, nly, thnk yu'],
  ['*bing* Wll nw wlcm', 'frm th grbl hmmf'],
  ['Attnshn psshngrs fr', 'mbl flrb gate krrk'],
  ['*feedback* Srry. Nw', 'nd thrs trvllng wmf'],
  ['Fnl, nt fnl, brmbl', 'stp lnng n th dsk pls'],
];

/** Gate announcement, mostly mumbled: only the group label is clear. */
export function announce(groupLabel: string, n: number): string {
  const [before, after] = pick(MUMBLES, n);
  return `${before} ${groupLabel.toUpperCase()} ${after}`;
}

/** How passengers are named in text: seat, then first name. */
export const nameOf = (p: Passenger): string => `${p.seat.row}${p.seat.letter} ${p.name.split(' ')[0]}`;

export type Grievance = Exclude<MoodReason, 'seated' | Boost>;

/** What has cost this passenger mood, worst first. `lost` is positive. */
export function grievances(st: PassengerState): { reason: Grievance; lost: number }[] {
  const lost = new Map<Grievance, number>();
  for (const { reason, delta } of st.moodLog) {
    // Only grievances ever cost mood.
    if (delta < 0) lost.set(reason as Grievance, (lost.get(reason as Grievance) ?? 0) - delta);
  }
  return [...lost].map(([reason, n]) => ({ reason, lost: n })).sort((a, b) => b.lost - a.lost);
}

const BY_PHASE: Record<Phase, string[]> = {
  away: [
    'I have loads of time.',
    'The app says boarding, but the app panics easily.',
    'I can be at the gate in four minutes, probably.',
  ],
  entering: [
    'This looks like the right gate, or at least a gate.',
    'I wonder if there is a seat near an outlet.',
    'Good, nobody is boarding yet, unless they are.',
  ],
  waiting: [
    'I am listening for my group and understanding none of it.',
    'If I look at the desk often enough, they will call us.',
    'I have checked my boarding pass twice and it still says the same thing.',
    'I will get up when it is my turn, or slightly before.',
  ],
  roaming: [
    'I am only up for a minute, so nobody take my chair.',
    'They will not call my group while I am over here, or they definitely will.',
    'I am stretching my legs before somebody folds them for me.',
    'I can see the desk from here, so I am basically in line.',
  ],
  hovering: [
    'I am not in line, I am simply standing where the line will be.',
    'Someone has to be first, and I have been practising.',
    'If I sit down now, I lose all of this progress.',
  ],
  lining: [
    'That was my group, I am almost sure.',
    'Walk quickly, but not so quickly that it looks like a race.',
    'I have picked a spot in the line and I am going to defend it.',
  ],
  inLine: [
    'We are all standing, so something must be happening.',
    'I could have stayed in my chair for this.',
    'I have my pass out, unlike some people.',
    'Leave a gap in this line and somebody moves into it.',
  ],
  atDesk: [
    'It never scans the first time.',
    'I hope my bag looks small from this angle.',
    'I had my pass open a second ago.',
  ],
  walking: [
    'I am looking for my row, and the numbers are somewhere above my head.',
    'So far, so good, so nobody stop.',
    'My seat is up ahead and I would like to be in it.',
  ],
  stowing: [
    'This goes in, and then I am done, and then everyone can relax.',
    'I can feel the whole aisle watching me lift this.',
    'It fits if I turn it, so I am turning it.',
  ],
  folding: [
    'A coat is folded properly or it is not folded.',
    'They can wait, because creases are forever.',
    'Sleeves in, collar flat, and nobody make a sound.',
  ],
  findingBin: [
    'There has to be space in one of these.',
    'My seat has no bin space, so my bag is going on a trip.',
    'I am opening every bin until one of them is kind to me.',
  ],
  bagToDoor: [
    'I have to carry this bag back past everyone I just passed.',
    'Nobody make eye contact, the bag and I are leaving.',
    'The door is that way, and so is everybody else.',
  ],
  handingBag: [
    'I am taking my charger out first, wherever it is.',
    'They gave me a paper tag, which is apparently as good as a bag.',
    'Goodbye, bag, and good luck.',
  ],
  toRestroom: [
    'Everyone else is looking for a seat, and I am looking for a door.',
    'This cannot wait for the seatbelt sign.',
    'I should have gone at the gate, and I am aware of that.',
  ],
  inRestroom: [
    'It is the only quiet place on this plane.',
    'I can hear them all standing out there.',
    'I will come out when the aisle clears, or when I must.',
  ],
  shuffling: [
    'My seat is right there, behind some knees.',
    'Everyone up, everyone out, and then everyone back in.',
    'We could have done this in a better order.',
  ],
  sitting: [
    'Mind the armrest, mind the bag, and down we go.',
    'One leg in, and now the other leg.',
    'I am nearly not in the way.',
  ],
  seated: [
    'I am sitting down, and I recommend it.',
    'My work here is done, so now I judge the others.',
    'I have the armrest, and I intend to keep it.',
    'I have closed my eyes so that nobody asks me to move.',
    'I would like it noted that I sat down quickly.',
    "From here, this is somebody else's problem.",
  ],
};

/** What someone holding up the aisle is doing, to follow their name. */
export const BLOCKER: Partial<Record<Phase, string>> = {
  stowing: 'is still putting a bag away',
  folding: 'is folding a coat',
  findingBin: 'is trying every bin on the plane',
  bagToDoor: 'is bringing a bag back out',
  handingBag: 'is handing over a bag',
  toRestroom: 'is on the way to the restroom',
  inRestroom: 'is in the restroom',
  shuffling: 'is waiting for a seatmate to get up',
  sitting: 'is almost, but not quite, sitting',
};

const GRUMBLE: Record<Grievance, string[]> = {
  lineJumped: [
    'I was here before most of these people.',
    'I got here early, which was apparently a mistake.',
    'I was overtaken by people who were still parking.',
    'I am told there was an order to this.',
    'I am learning a lot about this airline.',
  ],
  waiting: ['I have been at this gate long enough to vote here.', 'I have read every sign at this gate.'],
  blocked: [
    'I have now stood on this plane longer than I will sit on it.',
    'One person sits down slowly and we all suffer.',
    'I have memorised the back of one head.',
    'That aisle moved at the speed of one person.',
  ],
  confused: ['Nobody could tell me which group I was in.', 'That announcement was not made of words.'],
  bagTaken: ['They took my bag, and I will be bringing it up.', 'Everything I needed was in that bag.'],
  bagRejected: ['The whole plane watched me carry that bag back.', 'That bag has seen more of this aisle than the crew.'],
  squeezed: ['I have been squeezed past enough for one day.', 'Strangers keep leaning on me.'],
  climbedOver: ['I sat down, and then I had to get up again.', 'I had just got comfortable.'],
  holdingIt: ['I can hold it until takeoff.', 'That second coffee was a mistake.'],
  rushed: ['I do not enjoy running with a bag.', 'My heart rate is somewhere over the ocean already.'],
};

/** Hints before a hidden trait has shown itself, and admissions once it has. */
const HIDDEN: Record<HiddenTrait, { hint: string[]; shown: string[] }> = {
  folder: {
    hint: ['This coat needs to be handled correctly.', 'I hope there is space to lay this coat flat.'],
    shown: ['I have had this coat longer than most friends.', 'Folding a coat takes as long as it takes.'],
  },
  hoverer: {
    hint: ['I would feel better standing nearer the desk.', 'I should get up soon, just in case.'],
    shown: ['I was standing up here before there was a line.', 'Being early is a skill.'],
  },
  binHog: {
    hint: ['An empty bin is an empty bin.', 'I like to put my bag down early and forget about it.'],
    shown: ['My bag is above another row, and that is that row\'s problem.', 'I will get my bag on the way out, like a genius.'],
  },
  sprinter: {
    hint: ['Boarding times are more of a suggestion.', 'They always wait for the last one.'],
    shown: ['I ran the whole way, and I would do it again.', 'I arrived exactly on time, if you round.'],
  },
  restroomRunner: {
    hint: ['That was a very large coffee.', 'I am fine, and I will go later.'],
    shown: ['I am never ordering the large again.', 'Everyone knows where I went.'],
  },
  sneakyBag: {
    hint: ['If anyone asks, this bag is a medium.', 'I am holding this bag as if it weighs nothing.'],
    shown: ['It fit last time.', 'It is only big if you measure it.'],
  },
};

const VISIBLE: Record<VisibleTrait, string[]> = {
  withKids: ['One of us needs a snack, and it might be me.', 'We have dropped the toy twice already.'],
  frequentFlyer: ['I have done this four times this week.', 'I would run this differently.'],
  needsTime: ['I would rather do this once, properly.', 'The seat is not going anywhere, and I will get there.'],
};

const LONG_WAIT = ['I could have driven there by now.', 'I have started to recognise people.', 'My podcast ended a while ago.'];

function situation(sim: Sim, p: Passenger, st: PassengerState): string {
  if (st.blockedBy !== null) {
    const who = sim.flight.crowd[st.blockedBy];
    const doing = BLOCKER[sim.passengers[st.blockedBy].phase];
    if (doing) return pick([`${nameOf(who)} ${doing}.`, `Nobody is moving, because ${nameOf(who)} ${doing}.`], p.id);
    if (who.walkSpeed < p.walkSpeed) return 'The aisle has one speed, and it is not mine.';
  }
  return pick(BY_PHASE[st.phase], p.id);
}

function aside(sim: Sim, p: Passenger, st: PassengerState): string | null {
  const worst = grievances(st)[0];
  if (st.mood < 55 && worst) return pick(GRUMBLE[worst.reason], p.id + st.phase.length);

  const hidden = p.traits.filter(isHidden);
  if (hidden.length > 0) {
    const trait = pick(hidden, p.id);
    if (hasShown(trait, p, sim)) return pick(HIDDEN[trait].shown, p.id);
    const bagGone = st.bag === 'hold' && (trait === 'sneakyBag' || trait === 'binHog');
    if (st.phase !== 'seated' && !bagGone) return pick(HIDDEN[trait].hint, p.id);
  }

  const waitingSince = st.scannedAt ?? Math.max(p.arrivesAt, sim.flight.boardingOpensAt);
  if (st.phase !== 'seated' && st.phase !== 'away' && sim.t - waitingSince > 60) return pick(LONG_WAIT, p.id);

  const visible = p.traits.filter((t) => !isHidden(t))[0] as VisibleTrait | undefined;
  return visible ? pick(VISIBLE[visible], p.id) : null;
}

/** What a passenger is thinking right now, for the inspector. First person, one or two sentences. */
export function thoughtOf(sim: Sim, p: Passenger): string {
  const st = sim.passengers[p.id];
  const second = aside(sim, p, st);
  if (second && st.phase === 'seated') return second;
  return second ? `${situation(sim, p, st)} ${second}` : situation(sim, p, st);
}
