import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const sampleRate = 44_100;

function tone(frequency, durationMs, volume = 0.28) {
  const count = Math.round(sampleRate * durationMs / 1000);
  const fade = Math.max(1, Math.round(sampleRate * 0.012));
  return Array.from({ length: count }, (_, index) => {
    const fadeIn = Math.min(1, index / fade);
    const fadeOut = Math.min(1, (count - index - 1) / fade);
    const envelope = Math.max(0, Math.min(fadeIn, fadeOut));
    return Math.sin(2 * Math.PI * frequency * index / sampleRate) * volume * envelope;
  });
}

function silence(durationMs) {
  return Array(Math.round(sampleRate * durationMs / 1000)).fill(0);
}

function wav(samples) {
  const dataSize = samples.length * 2;
  const result = Buffer.alloc(44 + dataSize);
  result.write("RIFF", 0, "ascii");
  result.writeUInt32LE(36 + dataSize, 4);
  result.write("WAVE", 8, "ascii");
  result.write("fmt ", 12, "ascii");
  result.writeUInt32LE(16, 16);
  result.writeUInt16LE(1, 20);
  result.writeUInt16LE(1, 22);
  result.writeUInt32LE(sampleRate, 24);
  result.writeUInt32LE(sampleRate * 2, 28);
  result.writeUInt16LE(2, 32);
  result.writeUInt16LE(16, 34);
  result.write("data", 36, "ascii");
  result.writeUInt32LE(dataSize, 40);
  samples.forEach((sample, index) => {
    const value = Math.max(-1, Math.min(1, sample));
    result.writeInt16LE(Math.round(value * 32_767), 44 + index * 2);
  });
  return result;
}

const target = resolve("resources", "default-sounds");
await mkdir(target, { recursive: true });
await Promise.all([
  writeFile(resolve(target, "reasoning.wav"), wav([
    ...tone(1046.5, 90, 0.25),
    ...silence(20),
  ])),
  writeFile(resolve(target, "block.wav"), wav([
    ...tone(523.25, 70, 0.25),
    ...silence(24),
    ...tone(659.25, 85, 0.25),
    ...silence(20),
  ])),
  writeFile(resolve(target, "turn.wav"), wav([
    ...tone(440, 100, 0.24),
    ...silence(18),
    ...tone(659.25, 120, 0.24),
    ...silence(18),
    ...tone(880, 180, 0.22),
    ...silence(30),
  ])),
]);
