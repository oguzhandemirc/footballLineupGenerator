// Selfie → kart fotoğrafı: arka planı sil, baş-omuz kırp, küçük WebP'ye sıkıştır.
// Arka plan silme cihazda yapılır (MediaPipe selfie segmenter); fotoğraf sunucuya
// yalnız sonuç olarak (≈10-30 KB) gider. Model ve wasm ancak fotoğraf seçilince yüklenir.

const MODEL_URL = '/models/selfie_segmenter.tflite'; // Apache 2.0, Google MediaPipe
const WORK_MAX = 512; // segmentasyon için küçültülmüş boyut
const OUT_SIZES = [256, 224, 192, 160];
const MAX_BYTES = 100 * 1024;

let segmenterPromise = null;

async function loadSegmenter() {
  if (!segmenterPromise) {
    segmenterPromise = (async () => {
      const [{ ImageSegmenter }, loader, binary] = await Promise.all([
        import('@mediapipe/tasks-vision'),
        import('@mediapipe/tasks-vision/vision_wasm_internal.js?url'),
        import('@mediapipe/tasks-vision/vision_wasm_internal.wasm?url'),
      ]);
      return ImageSegmenter.createFromOptions(
        { wasmLoaderPath: loader.default, wasmBinaryPath: binary.default },
        {
          baseOptions: { modelAssetPath: MODEL_URL },
          runningMode: 'IMAGE',
          outputConfidenceMasks: true,
          outputCategoryMask: false,
        },
      );
    })().catch((e) => {
      segmenterPromise = null; // bir dahaki denemede yeniden yüklensin
      throw e;
    });
  }
  return segmenterPromise;
}

/**
 * Fotoğraf telefonun ön kamerasıyla mı çekildi? iPhone EXIF'teki lens adına "front camera" yazar
 * (ör. "iPhone 13 front camera 2.71mm f/2.2"). Bulunamazsa false: galeriden seçilen fotoğraf çevrilmez.
 */
export async function looksLikeFrontCamera(file) {
  try {
    const head = new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer());
    let text = '';
    for (let i = 0; i < head.length; i += 1) text += head[i] >= 32 && head[i] < 127 ? String.fromCharCode(head[i]) : ' ';
    return /front\s?camera|frontcamera/i.test(text);
  } catch {
    return false;
  }
}

async function decode(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    // Eski Safari: createImageBitmap(Blob) yoksa <img> ile çöz.
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** Maske kişiyi mi arka planı mı gösteriyor? Ortası kenarlarından parlaksa kişi. */
function personMask(conf, w, h) {
  let center = 0;
  let cn = 0;
  let edge = 0;
  let en = 0;
  for (let y = 0; y < h; y += 4) {
    for (let x = 0; x < w; x += 4) {
      const v = conf[y * w + x];
      const inCenter = x > w * 0.3 && x < w * 0.7 && y > h * 0.25 && y < h * 0.75;
      const onEdge = x < w * 0.08 || x > w * 0.92 || y < h * 0.06;
      if (inCenter) {
        center += v;
        cn += 1;
      } else if (onEdge) {
        edge += v;
        en += 1;
      }
    }
  }
  return center / Math.max(1, cn) >= edge / Math.max(1, en);
}

const smooth = (v) => {
  const t = Math.min(1, Math.max(0, (v - 0.35) / 0.3));
  return t * t * (3 - 2 * t);
};

/** Kişinin kapladığı kutu (alfa > 0.5). Kimse bulunamazsa null. */
function bbox(alpha, w, h) {
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (alpha[y * w + x] > 128) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0 || (x1 - x0) * (y1 - y0) < w * h * 0.03) return null;
  return { x0, y0, x1, y1 };
}

function toDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

const toBlob = (c, type, q) => new Promise((resolve) => c.toBlob(resolve, type, q));

/**
 * @param {File} file
 * @param {(step: 'model'|'cutout'|'compress') => void} [onStep]
 * @returns {Promise<{ dataUrl: string, bytes: number, cutout: boolean }>}
 */
export async function processSelfie(file, onStep = () => {}, { mirror = false } = {}) {
  if (!file?.type?.startsWith('image/')) throw new Error('Bir fotoğraf dosyası seç.');
  const src = await decode(file);
  const sw = src.width;
  const sh = src.height;
  const k = Math.min(1, WORK_MAX / Math.max(sw, sh));
  const w = Math.round(sw * k);
  const h = Math.round(sh * k);
  const work = canvas(w, h);
  const ctx = work.getContext('2d', { willReadFrequently: true });
  if (mirror) {
    // Ön kamera önizlemesi aynalıdır; kişi kendini öyle tanır. Kayıt da öyle olsun.
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(src, 0, 0, w, h);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  src.close?.();

  // 1) Arka planı sil. Model yüklenemezse fotoğraf olduğu gibi kırpılır.
  let box = null;
  let cutout = false;
  try {
    onStep('model');
    const segmenter = await loadSegmenter();
    onStep('cutout');
    const result = segmenter.segment(work);
    const mask = result.confidenceMasks[0];
    const conf = mask.getAsFloat32Array();
    const mw = mask.width;
    const mh = mask.height;
    const isPerson = personMask(conf, mw, mh);
    const img = ctx.getImageData(0, 0, w, h);
    const alpha = new Uint8ClampedArray(w * h);
    for (let y = 0; y < h; y += 1) {
      const my = Math.min(mh - 1, Math.floor((y / h) * mh));
      for (let x = 0; x < w; x += 1) {
        const mx = Math.min(mw - 1, Math.floor((x / w) * mw));
        const v = conf[my * mw + mx];
        const a = Math.round(smooth(isPerson ? v : 1 - v) * 255);
        alpha[y * w + x] = a;
        img.data[(y * w + x) * 4 + 3] = a;
      }
    }
    result.close?.();
    box = bbox(alpha, w, h);
    if (box) {
      ctx.putImageData(img, 0, 0);
      cutout = true;
    }
  } catch (e) {
    console.warn('Arka plan silinemedi, fotoğraf olduğu gibi kullanılacak', e);
  }

  // 2) Baş-omuz kırpımı: kişinin üstünden başlayan kare.
  onStep('compress');
  let sx;
  let sy;
  let side;
  if (box) {
    const bw = box.x1 - box.x0;
    side = Math.min(Math.max(bw * 1.05, (box.y1 - box.y0) * 0.6), w, h);
    sx = Math.round(Math.min(Math.max(0, (box.x0 + box.x1) / 2 - side / 2), w - side));
    sy = Math.round(Math.min(Math.max(0, box.y0 - side * 0.06), h - side));
  } else {
    side = Math.min(w, h);
    sx = Math.round((w - side) / 2);
    sy = Math.round(Math.max(0, (h - side) * 0.3));
  }

  // 3) En küçük kabul edilebilir dosyayı bul. Safari canvas'tan WebP üretemez → PNG'ye düşer.
  let blob = null;
  for (const size of OUT_SIZES) {
    const out = canvas(size, size);
    const octx = out.getContext('2d');
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(work, sx, sy, side, side, 0, 0, size, size);
    blob = await toBlob(out, 'image/webp', 0.8);
    if (!blob || blob.type !== 'image/webp') {
      blob = cutout ? await toBlob(out, 'image/png') : await toBlob(out, 'image/jpeg', 0.8);
    }
    if (blob && blob.size <= MAX_BYTES) break;
  }
  if (!blob || blob.size > MAX_BYTES) throw new Error('Fotoğraf küçültülemedi. Başka bir fotoğraf dene.');
  return { dataUrl: await toDataUrl(blob), bytes: blob.size, cutout };
}

/** Model ve wasm'ı önceden ısıt (fotoğraf seçme penceresi açılırken). */
export function warmUpSegmenter() {
  loadSegmenter().catch(() => {});
}

export const photoUrl = (id) => (id ? `/api/photos/${id}` : null);
