"use client";

export type AmbientSoundId = "off" | "rain" | "hum";

interface AmbientEngine {
  ctx: AudioContext;
  masterGain: GainNode;
  mode: Exclude<AmbientSoundId, "off">;
  stopNodes: () => void;
}

let activeEngine: AmbientEngine | null = null;

function createNoiseBuffer(
  ctx: AudioContext,
  color: "pink" | "brown",
  seconds = 4
): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const fadeSamples = Math.min(2048, Math.floor(length / 8));
  const totalSamples = length + fadeSamples;
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const raw = new Float32Array(totalSamples);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let lastOut = 0;

    for (let i = 0; i < totalSamples; i++) {
      const white = Math.random() * 2 - 1;
      if (color === "pink") {
        b0 = 0.99765 * b0 + white * 0.099046;
        b1 = 0.963 * b1 + white * 0.2965164;
        b2 = 0.57 * b2 + white * 1.0526913;
        raw[i] = (b0 + b1 + b2 + white * 0.1848) * 0.09;
      } else {
        lastOut = (lastOut + 0.02 * white) / 1.02;
        raw[i] = lastOut * 2.1;
      }
    }

    // Overlap-add tail past length into the head so loop wrap is sample-continuous
    const data = buffer.getChannelData(ch);
    data.set(raw.subarray(0, length));
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      const headWeight = Math.sin(t * Math.PI * 0.5);
      const tailWeight = Math.cos(t * Math.PI * 0.5);
      data[i] = raw[length + i] * tailWeight + raw[i] * headWeight;
    }
  }

  return buffer;
}

function buildEngine(
  ctx: AudioContext,
  mode: Exclude<AmbientSoundId, "off">
): AmbientEngine {
  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);
  masterGain.connect(ctx.destination);

  const cleanups: Array<() => void> = [];

  if (mode === "rain") {
    const source = ctx.createBufferSource();
    source.buffer = createNoiseBuffer(ctx, "pink", 4);
    source.loop = true;

    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 260;

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1150;

    const rainGain = ctx.createGain();
    rainGain.gain.value = 0.36;

    source.connect(hp);
    hp.connect(lp);
    lp.connect(rainGain);
    rainGain.connect(masterGain);
    source.start();

    cleanups.push(() => {
      try {
        source.stop();
      } catch {
        // Ignore already-stopped source
      }
      source.disconnect();
      hp.disconnect();
      lp.disconnect();
      rainGain.disconnect();
    });
  } else {
    const source = ctx.createBufferSource();
    source.buffer = createNoiseBuffer(ctx, "brown", 4);
    source.loop = true;

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 340;

    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.24;

    const oscA = ctx.createOscillator();
    oscA.type = "sine";
    oscA.frequency.value = 110;
    const oscB = ctx.createOscillator();
    oscB.type = "triangle";
    oscB.frequency.value = 164.81;

    const padLp = ctx.createBiquadFilter();
    padLp.type = "lowpass";
    padLp.frequency.value = 280;

    const padGain = ctx.createGain();
    padGain.gain.value = 0.032;

    source.connect(lp);
    lp.connect(noiseGain);
    noiseGain.connect(masterGain);

    oscA.connect(padLp);
    oscB.connect(padLp);
    padLp.connect(padGain);
    padGain.connect(masterGain);

    source.start();
    oscA.start();
    oscB.start();

    cleanups.push(() => {
      for (const node of [source, oscA, oscB]) {
        try {
          node.stop();
        } catch {
          // Ignore already-stopped node
        }
        node.disconnect();
      }
      lp.disconnect();
      noiseGain.disconnect();
      padLp.disconnect();
      padGain.disconnect();
    });
  }

  return {
    ctx,
    masterGain,
    mode,
    stopNodes: () => {
      for (const fn of cleanups) {
        fn();
      }
      masterGain.disconnect();
    },
  };
}

export function stopAmbientSoundscape(): void {
  const engine = activeEngine;
  if (!engine) return;
  activeEngine = null;
  try {
    const now = engine.ctx.currentTime;
    engine.masterGain.gain.setTargetAtTime(0.0001, now, 0.08);
    window.setTimeout(() => {
      engine.stopNodes();
      void engine.ctx.close().catch(() => {});
    }, 220);
  } catch {
    engine.stopNodes();
  }
}

export function syncAmbientSoundscape(
  mode: AmbientSoundId,
  active: boolean,
  volume: number
): void {
  if (typeof window === "undefined") return;
  if (mode === "off" || !active) {
    stopAmbientSoundscape();
    return;
  }

  const clampedVol = Math.max(0.05, Math.min(1, Number.isFinite(volume) ? volume : 0.4));

  if (activeEngine && activeEngine.mode !== mode) {
    stopAmbientSoundscape();
  }

  if (!activeEngine) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      if (ctx.state === "suspended") {
        void ctx.resume().catch(() => {});
      }
      activeEngine = buildEngine(ctx, mode);
    } catch {
      return;
    }
  } else if (activeEngine.ctx.state === "suspended") {
    void activeEngine.ctx.resume().catch(() => {});
  }

  try {
    const now = activeEngine.ctx.currentTime;
    activeEngine.masterGain.gain.setTargetAtTime(clampedVol * 0.45, now, 0.14);
  } catch {
    // Ignore gain ramp errors if context was torn down
  }
}
