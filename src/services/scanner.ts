import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import { isValidEan } from '../core';

/** Caméra arrière en bonne définition : les barres fines d'un EAN-13 restent lisibles de plus loin. */
const CAMERA: MediaTrackConstraints = { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } };

/** Lecteur ZXing limité aux codes produit, en mode « effort maximal ». */
function zxing() {
  const hints = new Map<DecodeHintType, unknown>([
    [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E]],
    [DecodeHintType.TRY_HARDER, true],
  ]);
  return new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 120 });
}

/**
 * Lecture de codes-barres (EAN-13/UPC) via la caméra, avec repli ZXing si BarcodeDetector est absent (iPhone).
 * `onMisread` signale un code lu mais dont la clé de contrôle est fausse (lecture floue).
 */
export async function startScan(video: HTMLVideoElement, onScan: (code: string) => void, onMisread?: (code: string) => void): Promise<() => void> {
  // Un seul résultat par lecture, et seulement un vrai code produit (pas un QR code ni une lecture floue).
  let done = false;
  const onCode = (code: string) => {
    if (!done && !isValidEan(code)) onMisread?.(code);
    if (done || !isValidEan(code)) return done;
    done = true;
    onScan(code);
    return true;
  };
  const Detector = (globalThis as { BarcodeDetector?: new (o: { formats: string[] }) => { detect(s: CanvasImageSource): Promise<{ rawValue: string }[]> } }).BarcodeDetector;
  if (Detector) {
    const stream = await navigator.mediaDevices.getUserMedia({ video: CAMERA }).catch(() => navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }));
    try {
      video.srcObject = stream;
      await video.play();
    } catch (e) {
      stream.getTracks().forEach((t) => t.stop());
      throw e;
    }
    const detector = new Detector({ formats: ['ean_13', 'ean_8', 'upc_a'] });
    let alive = true;
    const loop = async () => {
      if (!alive) return;
      try {
        const res = await detector.detect(video);
        if (res[0]?.rawValue && onCode(res[0].rawValue)) return;
      } catch {
        /* image pas prête */
      }
      setTimeout(loop, 180);
    };
    void loop();
    return () => {
      alive = false;
      stream.getTracks().forEach((t) => t.stop());
    };
  }
  const reader = zxing();
  const cb = (result: { getText(): string } | undefined) => {
    if (result) onCode(result.getText());
  };
  const controls: IScannerControls = await reader.decodeFromConstraints({ video: CAMERA }, video, cb).catch(() => reader.decodeFromVideoDevice(undefined, video, cb));
  return () => controls.stop();
}

/** Cherche un code-barres dans une photo (dos de boîte). */
export async function scanImage(dataUrl: string): Promise<string | null> {
  try {
    const res = await zxing().decodeFromImageUrl(dataUrl);
    return isValidEan(res.getText()) ? res.getText() : null;
  } catch {
    return null;
  }
}

/** Recherche d'un EAN inconnu dans une base publique (best effort, sans clé). */
export async function lookupEan(ean: string): Promise<{ title: string; brand?: string; image?: string } | null> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6000);
    const res = await fetch(`https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(ean)}`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) return null;
    const data = await res.json();
    const item = data?.items?.[0];
    return item ? { title: item.title, brand: item.brand, image: item.images?.[0] } : null;
  } catch {
    return null;
  }
}
