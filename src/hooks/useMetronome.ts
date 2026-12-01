import { useCallback, useEffect, useRef, useState } from 'react';

export const MIN_BPM = 20;
export const MAX_BPM = 300;

const LOOKAHEAD_MS = 25; // how often the scheduler wakes up
const SCHEDULE_AHEAD_S = 0.1; // how far ahead clicks are queued on the audio clock

const clampBpm = (bpm: number) => Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(bpm)));

/** How long the visual beat indicator stays lit after each click. */
const FLASH_MS = 100;

/**
 * Metronome driven by the Web Audio clock (lookahead scheduling), so clicks stay
 * steady even when the main thread is busy re-rendering.
 */
export const useMetronome = (initialBpm = 80) => {
  const [bpm, setBpmState] = useState(clampBpm(initialBpm));
  const [isPlaying, setIsPlaying] = useState(false);
  const [flash, setFlash] = useState(false); // true briefly on every click, for the UI

  const audioCtxRef = useRef<AudioContext | null>(null);
  const timerRef = useRef<number | null>(null);
  const nextNoteTimeRef = useRef(0);
  const visualTimeoutsRef = useRef<number[]>([]);
  const bpmRef = useRef(bpm);
  const tapTimesRef = useRef<number[]>([]);

  bpmRef.current = bpm;

  /** Every click sounds the same: no accent, no bar grouping. */
  const playClick = (ctx: AudioContext, time: number) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1000, time);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(0.4, time + 0.001);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.04);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(time);
    osc.stop(time + 0.05);
  };

  const scheduler = useCallback(() => {
    const ctx = audioCtxRef.current;
    if (!ctx) return;
    while (nextNoteTimeRef.current < ctx.currentTime + SCHEDULE_AHEAD_S) {
      const time = nextNoteTimeRef.current;
      playClick(ctx, time);

      const delayMs = Math.max(0, (time - ctx.currentTime) * 1000);
      const on = window.setTimeout(() => setFlash(true), delayMs);
      const off = window.setTimeout(() => setFlash(false), delayMs + FLASH_MS);
      visualTimeoutsRef.current.push(on, off);
      if (visualTimeoutsRef.current.length > 32) visualTimeoutsRef.current.splice(0, 2);

      nextNoteTimeRef.current += 60 / bpmRef.current;
    }
  }, []);

  const stop = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    visualTimeoutsRef.current.forEach(id => window.clearTimeout(id));
    visualTimeoutsRef.current = [];
    setIsPlaying(false);
    setFlash(false);
  }, []);

  const start = useCallback(async () => {
    if (timerRef.current !== null) return;
    if (!audioCtxRef.current) {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      audioCtxRef.current = new Ctx();
    }
    const ctx = audioCtxRef.current!;
    // Mobile browsers start the context suspended until a user gesture.
    if (ctx.state === 'suspended') await ctx.resume();

    nextNoteTimeRef.current = ctx.currentTime + 0.05;
    scheduler();
    timerRef.current = window.setInterval(scheduler, LOOKAHEAD_MS);
    setIsPlaying(true);
  }, [scheduler]);

  const toggle = useCallback(() => {
    if (timerRef.current !== null) stop();
    else void start();
  }, [start, stop]);

  const setBpm = useCallback((value: number) => {
    if (Number.isFinite(value)) setBpmState(clampBpm(value));
  }, []);

  /** Tap tempo: averages the gaps between the last few taps. */
  const tap = useCallback(() => {
    const now = performance.now();
    const taps = tapTimesRef.current;
    if (taps.length && now - taps[taps.length - 1] > 2000) taps.length = 0;
    taps.push(now);
    if (taps.length > 5) taps.shift();
    if (taps.length >= 2) {
      const avgGap = (taps[taps.length - 1] - taps[0]) / (taps.length - 1);
      setBpm(60000 / avgGap);
    }
  }, [setBpm]);

  useEffect(() => {
    return () => {
      stop();
      audioCtxRef.current?.close();
      audioCtxRef.current = null;
    };
  }, [stop]);

  return {
    bpm,
    setBpm,
    isPlaying,
    flash,
    start,
    stop,
    toggle,
    tap,
  };
};
