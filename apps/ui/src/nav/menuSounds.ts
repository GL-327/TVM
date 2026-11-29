import { readMenuSounds } from '../data/prefs';

// Soft interface clicks for remote, keyboard and tap navigation, made with Web Audio so no files ship.
// Off in Settings > Menu sounds. Silent in the player and while typing.
type Kind = 'move' | 'select' | 'back';

const VOICES: Record<Kind, { from: number; to: number; ms: number; gain: number }> = {
  move: { from: 1900, to: 1500, ms: 45, gain: 0.05 },
  select: { from: 1100, to: 1650, ms: 85, gain: 0.07 },
  back: { from: 900, to: 600, ms: 75, gain: 0.06 },
};

let context: AudioContext | null = null;
let last = { kind: '', at: 0 };

function play(kind: Kind): void {
  if (!readMenuSounds()) return;
  const now = performance.now();
  if (last.kind === kind && now - last.at < 60) return;
  last = { kind, at: now };
  try {
    const Ctor = globalThis.AudioContext ?? (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    context ??= new Ctor();
    if (context.state === 'suspended') void context.resume();
    const voice = VOICES[kind];
    const t = context.currentTime;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(voice.from, t);
    osc.frequency.linearRampToValueAtTime(voice.to, t + voice.ms / 1000);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(voice.gain, t + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + voice.ms / 1000);
    osc.connect(gain).connect(context.destination);
    osc.start(t);
    osc.stop(t + voice.ms / 1000 + 0.02);
  } catch {
    // Audio is optional.
  }
}

function quiet(target: EventTarget | null): boolean {
  const el = target instanceof Element ? target : null;
  if (!el) return false;
  if (el.closest('input, textarea, select, [contenteditable="true"]')) return true;
  return false;
}

function playerOpen(): boolean {
  return Boolean(document.querySelector('[data-screen="player"], .player-root'));
}

export function startMenuSounds(): void {
  if (typeof window === 'undefined') return;
  window.addEventListener('keydown', (event) => {
    if (event.repeat && event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    if (quiet(event.target) || playerOpen()) return;
    if (event.key.startsWith('Arrow')) play('move');
    else if (event.key === 'Enter' || event.key === ' ') play('select');
    else if (event.key === 'Escape' || event.key === 'Backspace' || event.key === 'GoBack' || event.key === 'BrowserBack') play('back');
  }, true);
  window.addEventListener('click', (event) => {
    if (event.detail === 0 || quiet(event.target) || playerOpen()) return;
    const el = event.target instanceof Element ? event.target.closest('button, a, [role="button"], [role="tab"], [role="menuitem"]') : null;
    if (el) play('select');
  }, true);
}
