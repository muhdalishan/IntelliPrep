const BEEP_S = 0.12;
const GAP_S = 0.22;
/** Three beeps, then a rest, until someone answers. */
const ROUND_MS = 1800;

/** Plays the calling sound. Returns how to stop it. */
export const ring = (): (() => void) => {
  if (typeof AudioContext === 'undefined') return () => {};
  const audio = new AudioContext();
  const round = () => {
    for (let i = 0; i < 3; i++) {
      const at = audio.currentTime + 0.05 + i * GAP_S;
      const tone = audio.createOscillator(), volume = audio.createGain();
      tone.frequency.value = 880;
      // Eased in and out, so the beeps don't click.
      volume.gain.setValueAtTime(0, at);
      volume.gain.linearRampToValueAtTime(0.08, at + 0.015);
      volume.gain.setValueAtTime(0.08, at + BEEP_S - 0.03);
      volume.gain.linearRampToValueAtTime(0, at + BEEP_S);
      tone.connect(volume).connect(audio.destination);
      tone.start(at);
      tone.stop(at + BEEP_S);
    }
  };
  round();
  const timer = window.setInterval(round, ROUND_MS);
  return () => { window.clearInterval(timer); void audio.close(); };
};
