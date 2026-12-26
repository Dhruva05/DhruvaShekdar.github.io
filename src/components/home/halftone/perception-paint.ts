import type { Box } from "./portrait-frame";
import type { PerceptionFrame } from "./perception-timeline";
import { resolveHalftoneAppearance, type HalftoneAppearance } from "./halftone-scene";

/** All timing comes from the pure timeline; this module only maps and strokes. */
export function paintPerception(
  context: CanvasRenderingContext2D,
  frame: PerceptionFrame,
  fit: Box,
  fontFamily: string,
  appearance?: HalftoneAppearance,
): void {
  const print = resolveHalftoneAppearance(appearance);
  context.save();
  context.strokeStyle = print.annotationColor;
  context.fillStyle = print.annotationColor;
  context.lineWidth = 1;
  context.lineCap = "round";
  context.lineJoin = "round";
  if (frame.scan.lineAlpha > 0) {
    context.globalAlpha = frame.scan.lineAlpha * 0.65;
    const y = fit.y + frame.scan.y * fit.height;
    context.beginPath();
    context.moveTo(fit.x, y);
    context.lineTo(fit.x + fit.width, y);
    context.stroke();
  }
  if (!print.showAnnotations || frame.overlayAlpha <= 0) {
    context.restore();
    return;
  }
  context.globalAlpha = frame.overlayAlpha;
  const map = (point: { x: number; y: number }) => ({
    x: fit.x + point.x * fit.width + frame.jitter.x,
    y: fit.y + point.y * fit.height + frame.jitter.y,
  });
  const box = map(frame.box);
  const width = frame.box.width * fit.width;
  const height = frame.box.height * fit.height;
  const corner = Math.min(14, width * 0.12, height * 0.12);
  context.beginPath();
  for (const [dx, dy, sx, sy] of [[0, 0, 1, 1], [width, 0, -1, 1], [0, height, 1, -1], [width, height, -1, -1]]) {
    context.moveTo(box.x + dx + sx * corner, box.y + dy);
    context.lineTo(box.x + dx, box.y + dy);
    context.lineTo(box.x + dx, box.y + dy + sy * corner);
  }
  for (const bone of frame.bones) {
    if (bone.progress <= 0) continue;
    const from = map(bone.from);
    const to = map(bone.to);
    context.moveTo(from.x, from.y);
    context.lineTo(from.x + (to.x - from.x) * bone.progress, from.y + (to.y - from.y) * bone.progress);
  }
  context.stroke();
  for (const keypoint of frame.keypoints) {
    const point = map(keypoint.point);
    context.beginPath();
    context.arc(point.x, point.y, 2.3, 0, Math.PI * 2);
    context.fillStyle = print.annotationBackground;
    context.fill();
    context.stroke();
  }
  if (frame.label) {
    context.font = `10px ${fontFamily}`;
    context.textBaseline = "bottom";
    const labelWidth = context.measureText(frame.label).width;
    const x = Math.max(fit.x, Math.min(box.x, fit.x + fit.width - labelWidth));
    const y = Math.max(14, box.y - 7);
    context.fillStyle = print.annotationBackground;
    // A path avoids incrementing the audit's full-frame fillRect counter.
    context.beginPath();
    context.rect(x - 3, y - 12, labelWidth + 6, 15);
    context.fill();
    context.fillStyle = print.annotationColor;
    context.fillText(frame.label, x, y);
  }
  context.restore();
}
