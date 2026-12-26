import type { Grid } from "./halftone-grid";
import type { GroundStroke, LayerPlacement, SceneFrame } from "./mythic-scene";
import {
  MYTHIC_LAYERS,
  STAGE,
  type MythicAssetId,
  type MythicLayerId,
} from "./mythic-rig";

/**
 * Draws a scene frame into the low-resolution buffer that the halftone screen
 * samples.
 *
 * This is the only place the animation touches a canvas. Everything upstream is
 * pure simulation and everything downstream is the existing dot screen, which
 * means the moving artwork is screened exactly the way a still image is.
 */

export type StageFit = {
  /** Stage units to buffer pixels. */
  scale: number;
  offsetX: number;
  offsetY: number;
};

/**
 * How many buffer pixels are rendered per dot cell along each axis.
 *
 * Compositing straight into a grid-sized buffer means each sprite is rasterized
 * at roughly 150x265, so every edge lands on a whole cell and the screen prints
 * a staircase instead of a curve. Rendering at this multiple and box-filtering
 * down gives each cell the average coverage of the artwork beneath it, which is
 * what a real halftone screen measures. 3x is the point where the remaining
 * aliasing is below one alpha step; 4x costs 78% more fill for no visible gain.
 */
export const SUPERSAMPLE = 3;

/**
 * Cover-fits the fixed stage box into the sampling grid, matching how a still
 * image fills the panel so the two treatments frame the subject alike.
 *
 * `sample` is the number of buffer pixels per dot cell. It only multiplies the
 * result, so framing is identical at every supersampling factor.
 */
export function fitStage(grid: Grid, sample = 1): StageFit {
  const { columns, rows } = grid;
  if (columns <= 0 || rows <= 0) {
    return { scale: 0, offsetX: 0, offsetY: 0 };
  }
  const scale =
    Math.max(columns / STAGE.width, rows / STAGE.height) * sample;
  return {
    scale,
    offsetX: (columns * sample - STAGE.width * scale) / 2,
    offsetY: (rows * sample - STAGE.height * scale) / 2,
  };
}

function drawGround(
  context: CanvasRenderingContext2D,
  strokes: GroundStroke[],
  fit: StageFit,
) {
  for (const stroke of strokes) {
    const shade = Math.round(255 * (1 - stroke.tone));
    context.strokeStyle = `rgb(${shade},${shade},${shade})`;
    context.lineWidth = Math.max(0.6, stroke.width * fit.scale);
    context.lineCap = "round";
    context.beginPath();
    context.moveTo(
      fit.offsetX + stroke.x1 * fit.scale,
      fit.offsetY + stroke.y1 * fit.scale,
    );
    context.lineTo(
      fit.offsetX + stroke.x2 * fit.scale,
      fit.offsetY + stroke.y2 * fit.scale,
    );
    context.stroke();
  }
}

/**
 * White silhouettes, cached per layer.
 *
 * Two overlapping ink drawings screen to the same mid grey, so a figure drawn
 * over a boulder disappears into it. Laying a slightly enlarged white
 * silhouette down first knocks a gap out of whatever is behind, which is how an
 * illustrator would separate them.
 */
const silhouettes = new Map<MythicLayerId, HTMLCanvasElement>();

function silhouetteFor(
  id: MythicLayerId,
  image: HTMLImageElement,
): HTMLCanvasElement | null {
  const cached = silhouettes.get(id);
  if (cached) return cached;

  const { source } = MYTHIC_LAYERS[id];
  const canvas = document.createElement("canvas");
  canvas.width = source.width;
  canvas.height = source.height;
  const context = canvas.getContext("2d");
  if (!context) return null;

  context.drawImage(
    image,
    source.x,
    source.y,
    source.width,
    source.height,
    0,
    0,
    source.width,
    source.height,
  );
  // Keep the alpha, replace the colour: a solid white cut-out of the drawing.
  context.globalCompositeOperation = "source-in";
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, source.width, source.height);

  silhouettes.set(id, canvas);
  return canvas;
}

function drawLayer(
  context: CanvasRenderingContext2D,
  placement: LayerPlacement,
  images: Partial<Record<MythicAssetId, HTMLImageElement>>,
  fit: StageFit,
) {
  const layer = MYTHIC_LAYERS[placement.id];
  const image = images[layer.asset];
  if (!image || !image.naturalWidth) return;

  const { source, pivot } = layer;
  const width = source.width * placement.scale * fit.scale;
  const height = source.height * placement.scale * fit.scale;

  context.save();
  context.globalAlpha = placement.opacity ?? 1;
  context.translate(
    fit.offsetX + placement.x * fit.scale,
    fit.offsetY + placement.y * fit.scale,
  );
  context.rotate(placement.rotation);

  if (placement.knockout) {
    const silhouette = silhouetteFor(placement.id, image);
    if (silhouette) {
      // A narrow separation preserves the body's contour without severing the
      // wing behind Icarus's outstretched arm with a broad white stripe.
      const grow = placement.id === "sisyphus-figure" ? 1.06 : 1.01;
      const haloWidth = width * grow;
      const haloHeight = height * grow;
      context.drawImage(
        silhouette,
        -haloWidth * pivot.x - (haloWidth - width) * (0.5 - pivot.x),
        -haloHeight * pivot.y - (haloHeight - height) * (0.5 - pivot.y),
        haloWidth,
        haloHeight,
      );
    }
  }

  // Offset by the pivot so rotation happens about the intended joint.
  context.drawImage(
    image,
    source.x,
    source.y,
    source.width,
    source.height,
    -width * pivot.x,
    -height * pivot.y,
    width,
    height,
  );
  context.restore();
}

/**
 * Composites one frame onto white, at `sample` buffer pixels per dot cell.
 *
 * Filling white first is essential: the layer sheets are transparent WebP whose
 * RGB is black under the transparent ground, so sampling an uncleared buffer
 * would read the empty background as solid ink.
 */
export function drawSceneFrame(
  context: CanvasRenderingContext2D,
  frame: SceneFrame,
  images: Partial<Record<MythicAssetId, HTMLImageElement>>,
  grid: Grid,
  sample = 1,
): void {
  const fit = fitStage(grid, sample);
  if (fit.scale <= 0) return;

  context.setTransform(1, 0, 0, 1, 0, 0);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, grid.columns * sample, grid.rows * sample);

  drawGround(context, frame.ground, fit);

  const ordered = [...frame.layers].sort((a, b) => a.depth - b.depth);
  for (const placement of ordered) {
    drawLayer(context, placement, images, fit);
  }
}

/**
 * Box-filters the supersampled stage down to one pixel per dot cell.
 *
 * This is the step that turns geometric coverage into tone. Without it the dot
 * screen samples a single point of a hard-edged rasterization, so a curve
 * quantizes to the cell lattice; with it each dot carries the mean ink under its
 * own cell and the silhouette reads smooth at the same pitch.
 */
export function resolveStage(
  target: CanvasRenderingContext2D,
  stage: HTMLCanvasElement,
  grid: Grid,
): void {
  if (grid.columns <= 0 || grid.rows <= 0) return;
  target.setTransform(1, 0, 0, 1, 0, 0);
  target.imageSmoothingEnabled = true;
  target.imageSmoothingQuality = "high";
  target.clearRect(0, 0, grid.columns, grid.rows);
  target.drawImage(
    stage,
    0,
    0,
    stage.width,
    stage.height,
    0,
    0,
    grid.columns,
    grid.rows,
  );
}
