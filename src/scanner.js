const ZXING_CDN = 'https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js';

let zxingLoadPromise = null;

function loadZXing() {
  if (window.ZXing) return Promise.resolve(window.ZXing);
  if (zxingLoadPromise) return zxingLoadPromise;

  zxingLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = ZXING_CDN;
    script.async = true;
    script.onload = () => {
      if (window.ZXing) resolve(window.ZXing);
      else reject(new Error('ZXing non disponible après chargement.'));
    };
    script.onerror = () => reject(new Error('Impossible de charger le décodeur EAN (vérifiez votre connexion lors du premier scan).'));
    document.head.appendChild(script);
  });
  return zxingLoadPromise;
}

/**
 * Démarre le scanner caméra EAN compatible iOS Safari & Android.
 * @param {HTMLVideoElement} videoEl
 * @param {(code: string) => void} onDetected
 * @param {(err: Error) => void} onError
 * @returns {Promise<() => void>} fonction d'arrêt propre
 */
export async function startEanScanner(videoEl, onDetected, onError) {
  let stopped = false;
  let stream = null;
  let codeReader = null;

  // Attributs critiques pour iOS Safari afin d'éviter le mode plein écran bloquant
  videoEl.setAttribute('playsinline', 'true');
  videoEl.setAttribute('muted', 'true');
  videoEl.setAttribute('autoplay', 'true');
  videoEl.muted = true;
  videoEl.playsInline = true;

  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Caméra indisponible : la PWA doit être ouverte en HTTPS (ou localhost).');
    }

    const ZXing = await loadZXing();
    if (stopped) return () => {};

    const hints = new Map();
    hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [
      ZXing.BarcodeFormat.EAN_13,
      ZXing.BarcodeFormat.EAN_8,
      ZXing.BarcodeFormat.UPC_A,
      ZXing.BarcodeFormat.UPC_E,
      ZXing.BarcodeFormat.CODE_128
    ]);

    codeReader = new ZXing.BrowserMultiFormatReader(hints);

    stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 }
      },
      audio: false
    });

    if (stopped) {
      stream.getTracks().forEach((t) => t.stop());
      return () => {};
    }

    videoEl.srcObject = stream;
    await videoEl.play();

    codeReader.decodeFromVideoElementContinuously(videoEl, (result, err) => {
      if (stopped) return;
      if (result) {
        const text = result.getText();
        if (text) {
          stopped = true;
          cleanup();
          onDetected(text);
        }
      } else if (err && !(err instanceof ZXing.NotFoundException)) {
        // Ignorer les frames sans code-barres
      }
    });
  } catch (err) {
    cleanup();
    onError(err instanceof Error ? err : new Error(String(err)));
  }

  function cleanup() {
    stopped = true;
    try {
      if (codeReader) codeReader.reset();
    } catch (_) {}
    try {
      if (stream) stream.getTracks().forEach((t) => t.stop());
    } catch (_) {}
    if (videoEl) {
      videoEl.srcObject = null;
    }
  }

  return cleanup;
}
