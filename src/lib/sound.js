// Arayüz sesleri: hepsi Web Audio API ile anında sentezlenir (ses dosyası yok, lisans derdi yok).
// Kurallar: ilk kullanıcı dokunuşunda açılır, arka plandaki sekmede çalmaz, hiçbir koşulda hata fırlatmaz.
// Tercih localStorage 'kadrom:sound' anahtarında ('0' = kapalı; varsayılan açık).
import { useEffect, useState } from 'react';

const STORAGE_KEY = 'kadrom:sound';
const MASTER_GAIN = 0.5; // UI sesi: kısık ve kısa
const SILENT = 0.0001; // üstel rampalar sıfıra inemez

// ---------- tercih ----------

const listeners = new Set();

export function isSoundOn() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== '0';
  } catch {
    return true;
  }
}

export function setSoundOn(on) {
  try {
    window.localStorage.setItem(STORAGE_KEY, on ? '1' : '0');
  } catch {
    // depolama kapalıysa tercih yalnız bu oturumda geçerli olmaz; sessizce geç
  }
  if (on) unlock();
  for (const fn of listeners) {
    try {
      fn(Boolean(on));
    } catch {
      // dinleyici hatası sesi bozmasın
    }
  }
}

/** [açık mı, değiştir]: tüm bileşenler ve diğer sekmeler eşitlenir. */
export function useSound() {
  const [on, setOn] = useState(isSoundOn);
  useEffect(() => {
    const onStorage = (e) => e.key === STORAGE_KEY && setOn(isSoundOn());
    listeners.add(setOn);
    window.addEventListener('storage', onStorage);
    return () => {
      listeners.delete(setOn);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  return [on, setSoundOn];
}

// ---------- ses bağlamı ----------

let ctx = null;
let master = null;
let unlocked = false;

function AudioCtor() {
  if (typeof window === 'undefined') return null;
  return window.AudioContext || window.webkitAudioContext || null;
}

/** Ana çıkış: kısık genel ses + tepe kırpmasın diye sert sınırlayıcı. */
function buildMaster(c) {
  const gain = c.createGain();
  gain.gain.value = MASTER_GAIN;
  const limiter = c.createDynamicsCompressor();
  limiter.threshold.value = -3;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.1;
  gain.connect(limiter);
  limiter.connect(c.destination);
  return gain;
}

function getCtx(allowCreate) {
  if (ctx) return ctx;
  if (!allowCreate) return null;
  const Ctor = AudioCtor();
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
    master = buildMaster(ctx);
  } catch {
    ctx = null;
    master = null;
  }
  return ctx;
}

/** Kullanıcı hareketi içinde çağrılır: bağlamı kurar/uyandırır (iOS için sessiz bir tampon çalar). */
function unlock() {
  try {
    if (!isSoundOn()) return;
    const c = getCtx(true);
    if (!c) return;
    unlocked = true;
    if (c.state === 'suspended') c.resume().catch(() => {});
    const src = c.createBufferSource();
    src.buffer = c.createBuffer(1, 1, 22050);
    src.connect(c.destination);
    src.start(0);
    if (c.state === 'running') removeUnlockListeners();
  } catch {
    // ses yoksa yok
  }
}

const UNLOCK_EVENTS = ['pointerdown', 'touchend', 'keydown'];
function removeUnlockListeners() {
  for (const ev of UNLOCK_EVENTS) window.removeEventListener(ev, unlock, true);
}
if (typeof window !== 'undefined' && AudioCtor()) {
  for (const ev of UNLOCK_EVENTS) window.addEventListener(ev, unlock, true);
}

// ---------- yapı taşları ----------

/** Zarf: SILENT → tepe (a) → bekle (hold) → SILENT (r). Bitiş zamanını döner. */
function envelope(param, t, { a = 0.005, hold = 0, r = 0.1, peak = 0.3 }) {
  param.setValueAtTime(SILENT, t);
  param.exponentialRampToValueAtTime(peak, t + a);
  if (hold > 0) param.setValueAtTime(peak, t + a + hold);
  param.exponentialRampToValueAtTime(SILENT, t + a + hold + r);
  return t + a + hold + r;
}

function tone(c, out, { t, type = 'sine', f, f2, glide, a, hold, r, peak, filter }) {
  const osc = c.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(f, t);
  if (f2) osc.frequency.exponentialRampToValueAtTime(f2, t + (glide ?? (a ?? 0.005) + (hold ?? 0) + (r ?? 0.1)));
  const g = c.createGain();
  const end = envelope(g.gain, t, { a, hold, r, peak });
  let node = osc;
  if (filter) {
    const biq = c.createBiquadFilter();
    biq.type = filter.type ?? 'lowpass';
    biq.frequency.setValueAtTime(filter.f, t);
    if (filter.f2) biq.frequency.exponentialRampToValueAtTime(filter.f2, end);
    biq.Q.value = filter.q ?? 0.7;
    osc.connect(biq);
    node = biq;
  }
  node.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(end + 0.02);
  return osc;
}

const noiseCache = new WeakMap();
function noiseBuffer(c) {
  let buf = noiseCache.get(c);
  if (!buf) {
    buf = c.createBuffer(1, Math.round(c.sampleRate * 1.5), c.sampleRate);
    const d = buf.getChannelData(0);
    let seed = 12345; // tekrarlanabilir gürültü
    for (let i = 0; i < d.length; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      d[i] = (seed / 0x7fffffff) * 2 - 1;
    }
    noiseCache.set(c, buf);
  }
  return buf;
}

function noise(c, out, { t, a, hold, r, peak, type = 'bandpass', f = 1000, f2, q = 1 }) {
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c);
  const biq = c.createBiquadFilter();
  biq.type = type;
  biq.frequency.setValueAtTime(f, t);
  biq.Q.value = q;
  const g = c.createGain();
  const end = envelope(g.gain, t, { a, hold, r, peak });
  if (f2) biq.frequency.exponentialRampToValueAtTime(f2, end);
  src.connect(biq);
  biq.connect(g);
  g.connect(out);
  src.start(t, Math.random() * 0.4);
  src.stop(end + 0.02);
  return src;
}

/**
 * Hakem düdüğü: iki yakın ton (vuruşlu, "bezelyeli" düdük) + hızlı titreşim + nefes gürültüsü.
 * @returns bitiş zamanı
 */
function whistleBlast(c, out, t, dur, { f = 2350, peak = 0.22 } = {}) {
  const a = 0.025;
  const r = 0.07;
  const hold = Math.max(0.01, dur - a - r);
  const end = t + a + hold + r;
  // Bezelye titreşimi: frekansta ve genlikte ~28 Hz.
  const lfo = c.createOscillator();
  lfo.frequency.value = 28;
  const fmDepth = c.createGain();
  fmDepth.gain.value = f * 0.035;
  const amDepth = c.createGain();
  amDepth.gain.value = 0.45;
  lfo.connect(fmDepth);
  lfo.connect(amDepth);
  const trem = c.createGain();
  trem.gain.value = 0.55;
  amDepth.connect(trem.gain);
  trem.connect(out);
  for (const [ratio, p] of [
    [1, peak],
    [1.065, peak * 0.7],
  ]) {
    const osc = c.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f * ratio * 0.88, t);
    osc.frequency.exponentialRampToValueAtTime(f * ratio, t + 0.05);
    fmDepth.connect(osc.frequency);
    const g = c.createGain();
    envelope(g.gain, t, { a, hold, r, peak: p });
    osc.connect(g);
    g.connect(trem);
    osc.start(t);
    osc.stop(end + 0.02);
  }
  noise(c, trem, { t, a, hold, r, peak: peak * 0.5, f, q: 6 });
  lfo.start(t);
  lfo.stop(end + 0.02);
  return end;
}

// ---------- sesler ----------
// Her biri (bağlam, çıkış, başlangıç) alır; uzunluk LENGTHS içinde.

const SOUNDS = {
  whistle(c, out, t) {
    whistleBlast(c, out, t, 0.6);
  },

  finalWhistle(c, out, t) {
    whistleBlast(c, out, t, 0.2);
    whistleBlast(c, out, t + 0.3, 0.2);
    whistleBlast(c, out, t + 0.6, 0.55);
  },

  // Kura: hızlanan ve tizleşen karıştırma tıkırtısı, 1.3 sn'de (kura ekranının en kısa süresi) parlak açılış akoru.
  draw(c, out, t) {
    const n = 12;
    let at = t;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1);
      const f = 650 * 2 ** (k * 1.3);
      tone(c, out, { t: at, type: 'triangle', f, f2: f * 1.15, a: 0.002, r: 0.04, peak: 0.16 + k * 0.08 });
      noise(c, out, { t: at, type: 'highpass', f: 3500, a: 0.001, r: 0.02, peak: 0.08 });
      at += 0.13 - k * 0.08;
    }
    const reveal = t + 1.3;
    tone(c, out, { t: reveal, f: 130, f2: 70, a: 0.004, r: 0.18, peak: 0.35 });
    // lime gibi parlak: C majör, oktavlı
    for (const [f, d] of [
      [523.25, 0],
      [659.25, 0.012],
      [783.99, 0.024],
      [1046.5, 0.036],
    ]) {
      tone(c, out, { t: reveal + d, type: 'triangle', f, a: 0.008, hold: 0.06, r: 0.6, peak: 0.13 });
    }
    noise(c, out, { t: reveal, type: 'highpass', f: 5000, f2: 9000, a: 0.01, r: 0.35, peak: 0.07 });
  },

  // Kart iniş: kısa hışırtı + yumuşak tok vuruş
  cardFlip(c, out, t) {
    noise(c, out, { t, f: 900, f2: 4000, q: 1.2, a: 0.04, r: 0.12, peak: 0.28 });
    tone(c, out, { t: t + 0.13, f: 190, f2: 95, a: 0.003, r: 0.09, peak: 0.22 });
  },

  // İki kart yer değiştirir: gidiş-dönüş hışırtı + küçük "tık"
  swap(c, out, t) {
    noise(c, out, { t, f: 2800, f2: 700, q: 1.4, a: 0.03, r: 0.13, peak: 0.25 });
    noise(c, out, { t: t + 0.12, f: 700, f2: 2800, q: 1.4, a: 0.03, r: 0.13, peak: 0.25 });
    tone(c, out, { t: t + 0.28, f: 950, f2: 1300, a: 0.003, r: 0.06, peak: 0.18 });
  },

  tap(c, out, t) {
    tone(c, out, { t, f: 1800, f2: 1150, a: 0.002, r: 0.035, peak: 0.2 });
    noise(c, out, { t, type: 'highpass', f: 4000, a: 0.001, r: 0.012, peak: 0.06 });
  },

  // "Geliyorum": iki notalı neşeli pop (Mi5 → Si5)
  join(c, out, t) {
    tone(c, out, { t, type: 'triangle', f: 600, f2: 659.25, glide: 0.02, a: 0.004, hold: 0.03, r: 0.15, peak: 0.3 });
    tone(c, out, { t: t + 0.09, type: 'triangle', f: 900, f2: 987.77, glide: 0.02, a: 0.004, hold: 0.04, r: 0.22, peak: 0.32 });
    tone(c, out, { t: t + 0.09, f: 1975.5, a: 0.004, r: 0.15, peak: 0.06 });
  },

  // "Gelemiyorum": yumuşak inen ton
  leave(c, out, t) {
    tone(c, out, { t, f: 520, f2: 330, glide: 0.32, a: 0.02, hold: 0.05, r: 0.3, peak: 0.24 });
    tone(c, out, { t, type: 'triangle', f: 260, f2: 165, glide: 0.32, a: 0.02, hold: 0.05, r: 0.3, peak: 0.08 });
  },

  // Gol: tribün uğultusu kabarır + yükselen ton
  goal(c, out, t) {
    noise(c, out, { t, f: 900, f2: 1400, q: 0.6, a: 0.25, hold: 0.25, r: 0.55, peak: 0.3 });
    noise(c, out, { t: t + 0.05, f: 450, q: 0.9, a: 0.3, hold: 0.2, r: 0.5, peak: 0.18 });
    tone(c, out, {
      t,
      type: 'sawtooth',
      f: 330,
      f2: 880,
      glide: 0.4,
      a: 0.05,
      hold: 0.3,
      r: 0.3,
      peak: 0.1,
      filter: { f: 1200, f2: 3000 },
    });
    tone(c, out, { t: t + 0.4, type: 'triangle', f: 880, a: 0.01, hold: 0.15, r: 0.4, peak: 0.14 });
  },

  // Maçın oyuncusu: kısa boru fanfarı (Sol4 Do5 Mi5 Sol5)
  mvp(c, out, t) {
    const notes = [392, 523.25, 659.25, 783.99];
    notes.forEach((f, i) => {
      const last = i === notes.length - 1;
      tone(c, out, {
        t: t + i * 0.1,
        type: 'sawtooth',
        f,
        a: 0.015,
        hold: last ? 0.35 : 0.05,
        r: last ? 0.4 : 0.05,
        peak: 0.12,
        filter: { f: 900, f2: last ? 2600 : 1800, q: 1 },
      });
    });
    tone(c, out, { t: t + 0.3, type: 'triangle', f: 523.25, a: 0.02, hold: 0.3, r: 0.4, peak: 0.08 });
    tone(c, out, { t: t + 0.3, type: 'triangle', f: 1046.5, a: 0.02, hold: 0.2, r: 0.45, peak: 0.06 });
  },

  // Kayıt tamam: yumuşak çan
  success(c, out, t) {
    for (const [f, d] of [
      [1046.5, 0],
      [1567.98, 0.08],
    ]) {
      tone(c, out, { t: t + d, f, a: 0.004, r: 0.55, peak: 0.2 });
      tone(c, out, { t: t + d, f: f * 2.76, a: 0.002, r: 0.2, peak: 0.03 });
    }
  },

  // Hata: kısık, alçak tok ses
  error(c, out, t) {
    tone(c, out, { t, f: 150, f2: 85, a: 0.004, r: 0.22, peak: 0.42 });
    noise(c, out, { t, type: 'lowpass', f: 350, a: 0.002, r: 0.08, peak: 0.25 });
  },
};

/** Saniye cinsinden yaklaşık uzunluk (kuyruk dahil). */
export const SOUND_LENGTHS = {
  whistle: 0.62,
  finalWhistle: 1.17,
  draw: 2.05,
  cardFlip: 0.32,
  swap: 0.4,
  tap: 0.06,
  join: 0.37,
  leave: 0.4,
  goal: 1.05,
  mvp: 1.08,
  success: 0.65,
  error: 0.25,
};

export const SOUND_NAMES = Object.keys(SOUNDS);

/**
 * Sesi çalar. Ses kapalıysa, sekme arka plandaysa ya da tarayıcı desteklemiyorsa hiçbir şey yapmaz.
 * @param {string} name
 * @param {{ delay?: number }} [opts] saniye
 * @returns {null | (() => void)} çaldıysa durdurma işlevi
 */
export function play(name, { delay = 0 } = {}) {
  try {
    const fn = SOUNDS[name];
    if (!fn || typeof document === 'undefined' || document.hidden || !isSoundOn()) return null;
    const c = getCtx(unlocked || Boolean(navigator.userActivation?.isActive));
    if (!c || !master) return null;
    if (c.state === 'suspended') c.resume().catch(() => {});
    if (c.state === 'closed') return null;
    const bus = c.createGain();
    bus.connect(master);
    const t = c.currentTime + 0.01 + Math.max(0, delay);
    fn(c, bus, t);
    const len = (SOUND_LENGTHS[name] ?? 1.5) + delay + 0.3;
    const timer = setTimeout(() => {
      try {
        bus.disconnect();
      } catch {
        // zaten kopmuş
      }
    }, len * 1000);
    return () => {
      try {
        clearTimeout(timer);
        bus.gain.setTargetAtTime(0, c.currentTime, 0.02);
        setTimeout(() => {
          try {
            bus.disconnect();
          } catch {
            // zaten kopmuş
          }
        }, 150);
      } catch {
        // durdurulamadıysa kendisi biter
      }
    };
  } catch {
    return null;
  }
}

/** Sesi çevrimdışı işler (doğrulama için): tepe ve uzunluk ölçülebilsin. */
export async function renderOffline(name, sampleRate = 44100) {
  const Ctor = typeof window !== 'undefined' && (window.OfflineAudioContext || window.webkitOfflineAudioContext);
  if (!Ctor || !SOUNDS[name]) return null;
  const c = new Ctor(1, Math.ceil(sampleRate * ((SOUND_LENGTHS[name] ?? 1.5) + 0.3)), sampleRate);
  SOUNDS[name](c, buildMaster(c), 0.01);
  return c.startRendering();
}
