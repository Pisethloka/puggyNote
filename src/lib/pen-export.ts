import {
  PEN_NOTE_DEFAULT_HEIGHT,
  PEN_NOTE_DEFAULT_WIDTH,
  drawPaperTemplate,
  drawSketchTextItem,
  renderStrokeToCanvas,
  resolveSketchColor,
  type SketchColorId,
  type SketchImageItem,
  type SketchPage,
  type SketchPaperBg,
} from "@/lib/sketch";

export interface PenExportRenderOptions {
  defaultWidth?: number;
  defaultBg: SketchPaperBg;
  palette: Record<SketchColorId, string>;
  paperCol: string;
  borderCol: string;
  accentCol: string;
  scale?: number;
  imageCache?: Map<string, HTMLImageElement>;
}

async function loadAttachmentImage(
  attId: string,
  cache?: Map<string, HTMLImageElement>
): Promise<HTMLImageElement | null> {
  const existing = cache?.get(attId);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    return existing;
  }
  return new Promise((resolve) => {
    const img = new Image();
    const timer = window.setTimeout(() => resolve(null), 5000);
    img.onload = () => {
      window.clearTimeout(timer);
      cache?.set(attId, img);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = `/api/attachments/${attId}`;
  });
}

function drawExportImages(
  ctx: CanvasRenderingContext2D,
  imgs: SketchImageItem[] | undefined,
  loaded: Map<string, HTMLImageElement>
): void {
  if (!imgs || imgs.length === 0) return;
  for (const item of imgs) {
    const img = loaded.get(item.attId);
    if (!img || !img.complete || img.naturalWidth <= 0) continue;
    ctx.save();
    if (item.r) {
      const deg = ((item.r % 360) + 360) % 360;
      const swapAxes = deg === 90 || deg === 270;
      const drawW = swapAxes ? item.h : item.w;
      const drawH = swapAxes ? item.w : item.h;
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate((deg * Math.PI) / 180);
      ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    } else {
      ctx.drawImage(img, item.x, item.y, item.w, item.h);
    }
    ctx.restore();
  }
}

export async function renderPenPageToCanvas(
  page: SketchPage,
  options: PenExportRenderOptions
): Promise<HTMLCanvasElement> {
  const logicalW = page.w ?? options.defaultWidth ?? PEN_NOTE_DEFAULT_WIDTH;
  const logicalH = page.h || PEN_NOTE_DEFAULT_HEIGHT;
  const requestedScale = options.scale ?? 2;
  const maxDim = Math.max(logicalW, logicalH);
  const scale = Math.min(requestedScale, 3200 / Math.max(1, maxDim));

  const attIds = new Set<string>();
  if (page.pdfBg?.attId) attIds.add(page.pdfBg.attId);
  if (page.images) {
    for (const im of page.images) attIds.add(im.attId);
  }

  const loaded = new Map<string, HTMLImageElement>();
  if (attIds.size > 0) {
    await Promise.all(
      Array.from(attIds).map(async (id) => {
        const img = await loadAttachmentImage(id, options.imageCache);
        if (img) loaded.set(id, img);
      })
    );
  }

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(logicalW * scale));
  canvas.height = Math.max(1, Math.round(logicalH * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not create export canvas.");
  }

  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  // Pass 1: Background sheet or PDF slide
  ctx.fillStyle = page.pdfBg?.attId ? "#ffffff" : options.paperCol;
  ctx.fillRect(0, 0, logicalW, logicalH);

  if (page.pdfBg?.attId) {
    const bgImg = loaded.get(page.pdfBg.attId);
    if (bgImg) {
      ctx.drawImage(bgImg, 0, 0, logicalW, logicalH);
    }
  } else {
    drawPaperTemplate(
      ctx,
      logicalW,
      logicalH,
      page.bg ?? options.defaultBg,
      options.borderCol,
      options.accentCol
    );
  }

  const backImages = page.images?.filter((im) => im.layer !== "front");
  const frontImages = page.images?.filter((im) => im.layer === "front");

  // Pass 2: Back-layer embedded images
  drawExportImages(ctx, backImages, loaded);

  // Pass 3: Translucent highlighter strokes underneath pen ink
  for (const stroke of page.strokes) {
    if (stroke.t === "hl") {
      renderStrokeToCanvas(ctx, stroke, resolveSketchColor(stroke.c, options.palette));
    }
  }

  // Pass 4: Opaque pen ink strokes on top
  for (const stroke of page.strokes) {
    if (stroke.t !== "hl") {
      renderStrokeToCanvas(ctx, stroke, resolveSketchColor(stroke.c, options.palette));
    }
  }

  // Pass 4b: Typed keyboard text blocks
  if (page.texts && page.texts.length > 0) {
    for (const item of page.texts) {
      drawSketchTextItem(
        ctx,
        item,
        resolveSketchColor(item.color ?? "ink", options.palette)
      );
    }
  }

  // Pass 5: Front-layer embedded images above ink
  drawExportImages(ctx, frontImages, loaded);

  return canvas;
}

export async function exportPageToPngBlob(
  page: SketchPage,
  options: PenExportRenderOptions
): Promise<Blob> {
  const canvas = await renderPenPageToCanvas(page, { ...options, scale: options.scale ?? 2 });
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Could not encode PNG image."));
      },
      "image/png"
    );
  });
}

export interface PdfJpegPageInput {
  jpegBytes: Uint8Array;
  pixelW: number;
  pixelH: number;
  widthPt: number;
  heightPt: number;
}

/**
 * Pure PDF 1.4 writer embedding JPEG pages as native DCTDecode Image XObjects
 * with byte-accurate xref offsets.
 */
export function buildPdfFromJpegPages(pages: PdfJpegPageInput[]): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    totalBytes += b.length;
  };
  const pushText = (s: string) => {
    pushBytes(encoder.encode(s));
  };

  pushBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  const totalObjects = 2 + pages.length * 3;
  const offsets = new Array<number>(totalObjects + 1).fill(0);

  const kidRefs = pages.map((_, idx) => `${3 + idx * 3} 0 R`).join(" ");

  offsets[1] = totalBytes;
  pushText("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

  offsets[2] = totalBytes;
  pushText(`2 0 obj\n<< /Type /Pages /Kids [${kidRefs}] /Count ${pages.length} >>\nendobj\n`);

  for (let i = 0; i < pages.length; i += 1) {
    const pg = pages[i];
    const pageObj = 3 + i * 3;
    const contentObj = pageObj + 1;
    const imgObj = pageObj + 2;

    const wPt = pg.widthPt.toFixed(2);
    const hPt = pg.heightPt.toFixed(2);
    const streamStr = `q\n${wPt} 0 0 ${hPt} 0 0 cm\n/Im0 Do\nQ\n`;
    const streamBytes = encoder.encode(streamStr);

    offsets[pageObj] = totalBytes;
    pushText(
      `${pageObj} 0 obj\n` +
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wPt} ${hPt}] ` +
        `/Resources << /XObject << /Im0 ${imgObj} 0 R >> >> /Contents ${contentObj} 0 R >>\n` +
        `endobj\n`
    );

    offsets[contentObj] = totalBytes;
    pushText(`${contentObj} 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n`);
    pushBytes(streamBytes);
    pushText("endstream\nendobj\n");

    offsets[imgObj] = totalBytes;
    pushText(
      `${imgObj} 0 obj\n` +
        `<< /Type /XObject /Subtype /Image /Width ${pg.pixelW} /Height ${pg.pixelH} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pg.jpegBytes.length} >>\nstream\n`
    );
    pushBytes(pg.jpegBytes);
    pushText("\nendstream\nendobj\n");
  }

  const xrefStart = totalBytes;
  pushText(`xref\n0 ${totalObjects + 1}\n`);
  pushText("0000000000 65535 f \n");
  for (let i = 1; i <= totalObjects; i += 1) {
    pushText(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  }
  pushText(
    `trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
  );

  const out = new Uint8Array(totalBytes);
  let cursor = 0;
  for (const chunk of chunks) {
    out.set(chunk, cursor);
    cursor += chunk.length;
  }
  return out;
}

export async function exportPenNoteToPdfBlob(
  pages: SketchPage[],
  options: PenExportRenderOptions
): Promise<Blob> {
  const inputs: PdfJpegPageInput[] = [];
  for (const page of pages) {
    const canvas = await renderPenPageToCanvas(page, {
      ...options,
      scale: options.scale ?? 1.6,
    });
    const jpegBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => {
          if (b) resolve(b);
          else reject(new Error("Could not encode page for PDF."));
        },
        "image/jpeg",
        0.9
      );
    });
    const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
    const logicalW = page.w ?? options.defaultWidth ?? PEN_NOTE_DEFAULT_WIDTH;
    const logicalH = page.h || PEN_NOTE_DEFAULT_HEIGHT;
    const widthPt = 595.28;
    const heightPt = Math.max(200, (logicalH / Math.max(1, logicalW)) * widthPt);
    inputs.push({
      jpegBytes,
      pixelW: canvas.width,
      pixelH: canvas.height,
      widthPt,
      heightPt,
    });
  }
  const pdfBytes = buildPdfFromJpegPages(inputs);
  const copy = new Uint8Array(pdfBytes.byteLength);
  copy.set(pdfBytes);
  return new Blob([copy], { type: "application/pdf" });
}

interface AndroidShareBridge {
  shareBase64File?: (filename: string, mimeType: string, base64Data: string) => boolean;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function shareOrDownloadExportBlob(
  blob: Blob,
  filename: string,
  mimeType: string
): Promise<"shared" | "downloaded"> {
  if (typeof window !== "undefined") {
    const bridge = (window as unknown as { PuggyAndroid?: AndroidShareBridge }).PuggyAndroid;
    if (bridge?.shareBase64File) {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const b64 = uint8ToBase64(bytes);
      if (bridge.shareBase64File(filename, mimeType, b64)) {
        return "shared";
      }
    }
  }

  if (
    typeof navigator !== "undefined" &&
    typeof navigator.canShare === "function" &&
    typeof File !== "undefined"
  ) {
    try {
      const file = new File([blob], filename, { type: mimeType });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: filename });
        return "shared";
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        throw err;
      }
      // Fall through to standard file download
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  return "downloaded";
}
