import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';
import { isValidEan } from '../core';

/** Lecture de codes-barres (EAN-13/UPC) via la caméra, avec repli ZXing si BarcodeDetector est absent. */
export async function startScan(video: HTMLVideoElement, onScan: (code: string) => void): Promise<() => void> {
  // Un seul résultat par lecture, et seulement un vrai code produit (pas un QR code ni une lecture floue).
  let done = false;
  const onCode = (code: string) => {
    if (done || !isValidEan(code)) return done;
    done = true;
    onScan(code);
    return true;
  };
  const Detector = (globalThis as { BarcodeDetector?: new (o: { formats: string[] }) => { detect(s: CanvasImageSource): Promise<{ rawValue: string }[]> } }).BarcodeDetector;
  if (Detector) {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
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
  const reader = new BrowserMultiFormatReader();
  const controls: IScannerControls = await reader.decodeFromVideoDevice(undefined, video, (result) => {
    if (result) onCode(result.getText());
  });
  return () => controls.stop();
}

/** Cherche un code-barres dans une photo (dos de boîte). */
export async function scanImage(dataUrl: string): Promise<string | null> {
  try {
    const reader = new BrowserMultiFormatReader();
    const res = await reader.decodeFromImageUrl(dataUrl);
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
