// Polyfills für neuere ES2025/2026 Methoden, die von pdfjs-dist v6 intern aufgerufen werden
if (typeof (Promise as any).try !== 'function') {
  (Promise as any).try = function (fn: (...args: any[]) => any, ...args: any[]) {
    return new Promise((resolve) => resolve(fn(...args)));
  };
}

if (typeof (Uint8Array.prototype as any).toHex !== 'function') {
  (Uint8Array.prototype as any).toHex = function (this: Uint8Array) {
    let hex = '';
    for (let i = 0; i < this.length; i++) {
      hex += this[i].toString(16).padStart(2, '0');
    }
    return hex;
  };
}

let cachedPdfJs: typeof import('pdfjs-dist/legacy/build/pdf.mjs') | null = null;

export async function getPdfJs() {
  if (!cachedPdfJs) {
    const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
    if (typeof window !== 'undefined') {
      try {
        pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
          'pdfjs-dist/legacy/build/pdf.worker.mjs',
          import.meta.url,
        ).toString();
      } catch (_err) {
        pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version || '6.4.299'}/legacy/build/pdf.worker.min.mjs`;
      }
    }
    cachedPdfJs = pdfjsLib;
  }
  return cachedPdfJs;
}

export async function extractTextFromPdfArrayBuffer(buffer: ArrayBuffer): Promise<string> {
  const pdfjsLib = await getPdfJs();
  // Sicherheits-Clone des Buffers, damit pdfjs-dist beim Transfer an den Web-Worker
  // keinesfalls den Originalbuffer im Hauptthread detached
  const safeBuffer = buffer.byteLength > 0 ? buffer.slice(0) : buffer;
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(safeBuffer),
    useSystemFonts: true,
  });
  const pdf = await loadingTask.promise;
  let fullText = '';

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    let pageText = '';
    let lastY: number | null = null;
    let lastEndX: number | null = null;

    for (const item of content.items) {
      if (!('str' in item)) continue;
      const str = item.str;
      const hasEOL = Boolean('hasEOL' in item && item.hasEOL);
      const currentY = Array.isArray(item.transform) ? item.transform[5] : null;

      if (!str && !hasEOL) continue;

      // Manche PDFs zerlegen Wörter in mehrere Stücke („Antragsste“ + „ller_in“). Liegen zwei
      // waagrechte Stücke direkt aneinander, gehören sie zum selben Wort. Echte Leerzeichen liefert
      // pdf.js selbst, oder sie sind als Lücke zu erkennen.
      const [a = 1, b = 0, , d = 1, x = 0] = item.transform ?? [];
      const isHorizontal = Math.abs(b) < 0.01 && a > 0;
      const gap = lastEndX !== null && isHorizontal ? x - lastEndX : null;
      const isSameWord =
        gap !== null && Math.abs(gap) <= Math.max(Math.abs(d), 1) * 0.12;

      if (lastY !== null && currentY !== null && Math.abs(currentY - lastY) > 4) {
        if (!pageText.endsWith('\n')) {
          pageText += '\n';
        }
      } else if (
        pageText.length > 0 &&
        !pageText.endsWith('\n') &&
        !pageText.endsWith(' ') &&
        !str.startsWith(' ') &&
        !isSameWord
      ) {
        pageText += ' ';
      }

      pageText += str;

      if (hasEOL && !pageText.endsWith('\n')) {
        pageText += '\n';
      }

      if (currentY !== null) {
        lastY = currentY;
      }
      lastEndX = isHorizontal ? x + (item.width || 0) : null;
    }

    fullText += `\n\n--- SEITE ${i} ---\n` + pageText.trim() + '\n';
  }

  return fullText;
}
