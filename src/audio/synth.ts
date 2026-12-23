interface Shape {
  /** Seconds until it has died away. */
  length: number;
  gain: number;
  attack?: number;
  /** Lets through only the part of the sound around this pitch, in hertz. */
  filter?: { type: BiquadFilterType; hz: number };
}

function play(source: AudioScheduledSourceNode, out: AudioNode, at: number, { length, gain, attack = 0.005, filter }: Shape): void {
  const { context } = out;
  const volume = new GainNode(context, { gain: 0 });
  volume.gain.setValueAtTime(0, at);
  volume.gain.linearRampToValueAtTime(gain, at + attack);
  volume.gain.exponentialRampToValueAtTime(0.0001, at + length);
  const shaped = filter ? source.connect(new BiquadFilterNode(context, { type: filter.type, frequency: filter.hz })) : source;
  shaped.connect(volume).connect(out);
  source.start(at);
  source.stop(at + length);
}

/** One note. `to` slides the pitch there, in hertz. */
export function tone(out: AudioNode, at: number, hz: number, shape: Shape & { type?: OscillatorType; to?: number }): void {
  const source = new OscillatorNode(out.context, { type: shape.type ?? 'sine', frequency: hz });
  if (shape.to) {
    source.frequency.setValueAtTime(hz, at);
    source.frequency.exponentialRampToValueAtTime(shape.to, at + shape.length);
  }
  play(source, out, at, shape);
}

const hisses = new WeakMap<BaseAudioContext, AudioBuffer>();

/** A burst of static: shakers, thumps and puffs. */
export function hiss(out: AudioNode, at: number, shape: Shape): void {
  const { context } = out;
  let buffer = hisses.get(context);
  if (!buffer) {
    buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    hisses.set(context, buffer);
  }
  play(new AudioBufferSourceNode(context, { buffer }), out, at, shape);
}

/** The pitch of a MIDI note number, where 60 is middle C. */
export const pitch = (note: number): number => 440 * 2 ** ((note - 69) / 12);
