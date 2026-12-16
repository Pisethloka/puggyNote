import {
  renderStrokeToCanvas,
  type SketchStroke,
  type StrokeBounds,
} from "@/lib/sketch";

export async function recognizeHandwritingFromStrokes(
  strokes: SketchStroke[],
  pageWidth: number,
  pageHeight: number,
  bounds?: StrokeBounds | null,
  onProgress?: (percent: number) => void
): Promise<string> {
  const hasPenStrokes = strokes.some((s) => s.t === "pen");
  const candidateStrokes = hasPenStrokes
    ? strokes.filter((s) => s.t === "pen")
    : strokes;

  if (candidateStrokes.length === 0) {
    return "";
  }

  const padding = 28;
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
  const scale = Math.min(2.2, Math.max(1.4, 1400 / srcW));

  const canvas = document.createElement("canvas");
  canvas.width = Math.min(2600, Math.round(srcW * scale));
  canvas.height = Math.min(3400, Math.round(srcH * scale));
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
    renderStrokeToCanvas(ctx, { ...stroke, s: Math.max(2.2, stroke.s) }, "#111111");
  }
  ctx.restore();

  const { createWorker } = await import("tesseract.js");
  onProgress?.(10);
  const worker = await createWorker("eng", 1, {
    logger: (msg) => {
      if (msg.status === "recognizing text" && typeof msg.progress === "number") {
        onProgress?.(Math.min(98, 25 + Math.round(msg.progress * 70)));
      }
    },
  });

  try {
    const result = await worker.recognize(canvas);
    onProgress?.(100);
    return (result.data?.text ?? "").replace(/\r\n/g, "\n").trim();
  } finally {
    await worker.terminate();
  }
}
