export interface RenderedPdfSlide {
  pageNumber: number;
  blob: Blob;
  width: number;
  height: number;
}

const MAX_IMPORT_PDF_PAGES = 45;

export async function renderPdfToSlidePngs(
  file: File,
  targetWidth = 960,
  onProgress?: (done: number, total: number) => void
): Promise<{ slides: RenderedPdfSlide[]; totalPdfPages: number; truncated: boolean }> {
  const pdfjs = await import("pdfjs-dist");
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  }

  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
  const pdfDoc = await loadingTask.promise;

  const totalPdfPages = pdfDoc.numPages;
  const pagesToRender = Math.min(totalPdfPages, MAX_IMPORT_PDF_PAGES);
  const slides: RenderedPdfSlide[] = [];

  for (let pageNum = 1; pageNum <= pagesToRender; pageNum += 1) {
    const page = await pdfDoc.getPage(pageNum);
    const unscaled = page.getViewport({ scale: 1 });
    const renderScale = Math.max(1, Math.min(2.4, (targetWidth * 1.4) / Math.max(1, unscaled.width)));
    const viewport = page.getViewport({ scale: renderScale });

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Could not initialize PDF canvas context.");
    }

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvas,
      canvasContext: ctx,
      viewport,
    }).promise;

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => {
          if (b) resolve(b);
          else reject(new Error(`Failed to encode PDF page ${pageNum}.`));
        },
        "image/png",
        0.92
      );
    });

    const logicalHeight = Math.max(
      800,
      Math.round((unscaled.height / Math.max(1, unscaled.width)) * targetWidth)
    );
    slides.push({
      pageNumber: pageNum,
      blob,
      width: targetWidth,
      height: logicalHeight,
    });

    onProgress?.(pageNum, pagesToRender);
    page.cleanup();
  }

  await loadingTask.destroy();
  return {
    slides,
    totalPdfPages,
    truncated: totalPdfPages > pagesToRender,
  };
}
