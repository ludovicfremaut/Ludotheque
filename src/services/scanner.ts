import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';

/** Lecture de codes-barres (EAN-13/UPC) via la caméra, avec repli ZXing si BarcodeDetector est absent. */
export async function startScan(video: HTMLVideoElement, onCode: (code: string) => void): Promise<() => void> {
  const Detector = (globalThis as { BarcodeDetector?: new (o: { formats: string[] }) => { detect(s: CanvasImageSource): Promise<{ rawValue: string }[]> } }).BarcodeDetector;
  if (Detector) {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    video.srcObject = stream;
    await video.play();
    const detector = new Detector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
    let alive = true;
    const loop = async () => {
      if (!alive) return;
      try {
        const res = await detector.detect(video);
        if (res[0]?.rawValue) {
          onCode(res[0].rawValue);
          return;
        }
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
    return res.getText();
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
