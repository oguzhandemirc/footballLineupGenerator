// Bildirim sesini üretir: `node scripts/make-notification-sound.js`
//   → resources/sounds/kadrom_whistle.wav (mono, 44.1 kHz, 16 bit, ~1.2 sn)
// Hakem düdüğü: kısa + uzun iki üfleme ("fırt-fırrrt"). İki yakın ton (bezelyeli düdüğün vuruşu),
// ~28 Hz titreşim ve hafif nefes gürültüsü. Örnekler burada sentezlenir: dosya her çalıştırmada aynı çıkar.
// Mobil projelere kopyalama/dönüştürme: scripts/sounds.js (`pnpm cap:sounds`).
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RATE = 44100;
const PEAK = 0.89; // ≈ -1 dBFS: bildirim için yüksek, kırpma yok
const out = join(fileURLToPath(new URL('..', import.meta.url)), 'resources/sounds/kadrom_whistle.wav');

// [başlangıç sn, süre sn]
const BLASTS = [
  [0.02, 0.26],
  [0.38, 0.78],
];
const LENGTH = 1.25;
const F = 2500; // telefon hoparlörünün en iyi duyulan bölgesi
const TRILL = 28; // bezelye titreşimi (Hz)

// Tekrarlanabilir gürültü
let seed = 0x2f6b1d;
function rand() {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return (seed / 0x7fffffff) * 2 - 1;
}

/** RBJ bant geçiren süzgeç (sabit 0 dB tepe). */
function bandpass(f, q) {
  const w = (2 * Math.PI * f) / RATE;
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  const b0 = alpha / a0;
  const b2 = -alpha / a0;
  const a1 = (-2 * Math.cos(w)) / a0;
  const a2 = (1 - alpha) / a0;
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  return (x) => {
    const y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    return y;
  };
}

/** Üfleme zarfı: hızlı giriş, düz gövde, kısa çıkış (yumuşak kenarlar tık yapmasın). */
function envelope(t, start, dur) {
  const a = 0.03;
  const r = 0.09;
  const x = t - start;
  if (x < 0 || x > dur) return 0;
  if (x < a) return Math.sin(((x / a) * Math.PI) / 2) ** 2;
  if (x > dur - r) return Math.cos((((x - (dur - r)) / r) * Math.PI) / 2) ** 2;
  return 1;
}

const n = Math.round(RATE * LENGTH);
const samples = new Float64Array(n);
const breath = bandpass(F, 5);
let ph1 = 0;
let ph2 = 0;
for (let i = 0; i < n; i++) {
  const t = i / RATE;
  let env = 0;
  let since = 0;
  for (const [s, d] of BLASTS) {
    const e = envelope(t, s, d);
    if (e > env) {
      env = e;
      since = t - s;
    }
  }
  const lfo = Math.sin(2 * Math.PI * TRILL * t);
  // Üflemenin başında ton biraz alttan gelir (gerçek düdükte basınç oturana kadar).
  const scoop = 1 - 0.1 * Math.exp(-since / 0.03);
  const f = F * scoop + F * 0.035 * lfo;
  ph1 += (2 * Math.PI * f) / RATE;
  ph2 += (2 * Math.PI * f * 1.065) / RATE;
  const tone = Math.sin(ph1) + 0.7 * Math.sin(ph2) + 0.12 * Math.sin(2 * ph1); // hafif harmonik: daha "metal"
  const am = 0.6 + 0.4 * lfo;
  const air = breath(rand()) * 1.6;
  samples[i] = env * am * (tone + air);
}

// Tepeyi PEAK'e ölçekle
let max = 0;
for (const s of samples) max = Math.max(max, Math.abs(s));
const gain = PEAK / max;

const data = Buffer.alloc(n * 2);
for (let i = 0; i < n; i++) {
  const v = Math.max(-1, Math.min(1, samples[i] * gain));
  data.writeInt16LE(Math.round(v * 32767), i * 2);
}

const header = Buffer.alloc(44);
header.write('RIFF', 0);
header.writeUInt32LE(36 + data.length, 4);
header.write('WAVE', 8);
header.write('fmt ', 12);
header.writeUInt32LE(16, 16); // PCM fmt bölümü boyu
header.writeUInt16LE(1, 20); // PCM
header.writeUInt16LE(1, 22); // mono
header.writeUInt32LE(RATE, 24);
header.writeUInt32LE(RATE * 2, 28); // bayt/sn
header.writeUInt16LE(2, 32); // blok hizası
header.writeUInt16LE(16, 34); // bit
header.write('data', 36);
header.writeUInt32LE(data.length, 40);

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, Buffer.concat([header, data]));
console.log(`${out}: ${LENGTH} sn, tepe ${(20 * Math.log10(PEAK)).toFixed(1)} dBFS`);
