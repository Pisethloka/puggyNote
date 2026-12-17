import {
  renderStrokeToCanvas,
  type SketchStroke,
  type StrokeBounds,
} from "@/lib/sketch";

function mapTesseractStatusLabel(rawStatus: string): string {
  const s = rawStatus.toLowerCase();
  if (s.includes("core") || s.includes("worker") || s.includes("initializing tesseract")) {
    return "Loading OCR engine...";
  }
  if (s.includes("traineddata") || s.includes("language")) {
    return "Loading English language data...";
  }
  if (s.includes("initializing api")) {
    return "Preparing recognizer...";
  }
  if (s.includes("recognizing")) {
    return "Reading handwriting...";
  }
  return "Processing handwriting...";
}

export async function recognizeHandwritingFromStrokes(
  strokes: SketchStroke[],
  pageWidth: number,
  pageHeight: number,
  bounds?: StrokeBounds | null,
  onProgress?: (percent: number, statusLabel: string) => void
): Promise<string> {
  const hasPenStrokes = strokes.some((s) => s.t === "pen");
  const candidateStrokes = hasPenStrokes
    ? strokes.filter((s) => s.t === "pen")
    : strokes;

  if (candidateStrokes.length === 0) {
    return "";
  }

  const padding = 48;
  const minX = bounds ? Math.max(0, Math.floor(bounds.minX - padding)) : 0;
  const minY = bounds ? Math.max(0, Math.floor(bounds.minY - padding)) : 0;
  const maxX = bounds
    ? Math.min(pageWidth, Math.ceil(bounds.maxX + padding))
    : pageWidth;
  const maxY = bounds
    ? Math.min(pageHeight, Math.ceil(bounds.maxY + padding))
    : pageHeight;

  const srcW = Math.max(120, maxX - minX);
  const srcH = Math.max(80, maxY - minY);
  const scale = Math.min(2.4, Math.max(1.5, 1400 / srcW));

  const canvas = document.createElement("canvas");
  canvas.width = Math.min(2800, Math.round(srcW * scale));
  canvas.height = Math.min(3600, Math.round(srcH * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not create OCR rendering surface.");
  }

  // Always render dark black ink on clean white paper for optimal OCR contrast
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.scale(scale, scale);
  ctx.translate(-minX, -minY);
  for (const stroke of candidateStrokes) {
    renderStrokeToCanvas(
      ctx,
      { ...stroke, s: Math.max(3, stroke.s * 1.15) },
      "#111111"
    );
  }
  ctx.restore();

  const { createWorker } = await import("tesseract.js");
  onProgress?.(6, "Loading OCR engine...");

  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "";

  let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
  try {
    worker = await createWorker("eng", 1, {
      ...(origin
        ? {
            workerPath: `${origin}/tesseract/worker.min.js`,
            corePath: `${origin}/tesseract/tesseract-core-lstm.wasm.js`,
            workerBlobURL: false,
          }
        : {}),
      logger: (msg) => {
        const label = mapTesseractStatusLabel(String(msg.status || ""));
        const rawProg = typeof msg.progress === "number" ? msg.progress : 0;
        if (msg.status === "recognizing text") {
          onProgress?.(Math.min(98, 45 + Math.round(rawProg * 53)), label);
        } else {
          onProgress?.(Math.min(44, 10 + Math.round(rawProg * 34)), label);
        }
      },
    });

    const result = await worker.recognize(canvas);
    onProgress?.(100, "Done");
    return (result.data?.text ?? "").replace(/\r\n/g, "\n").trim();
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err || "");
    if (
      detail.toLowerCase().includes("fetch") ||
      detail.toLowerCase().includes("network") ||
      detail.toLowerCase().includes("traineddata")
    ) {
      throw new Error(
        "OCR needs a one-time internet connection to download English handwriting data (~4 MB), after which it stays cached offline."
      );
    }
    throw err;
  } finally {
    if (worker) {
      await worker.terminate();
    }
  }
}
