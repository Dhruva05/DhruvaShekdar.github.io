import type { MythicPalette } from "./config";
import { bayerThreshold } from "./print-halftone";
import { clamp } from "./physics";
import {
  hillY,
  northStarWaveY,
  type IcarusState,
  type MythicSceneState,
  type NorthStarState,
  type SisyphusState,
} from "./scenes";

type NorthStarPrintTextureCache = {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
};

const northStarPrintTextureCache = new WeakMap<
  NorthStarState,
  NorthStarPrintTextureCache
>();

function drawSceneBackdrop(
  context: CanvasRenderingContext2D,
  state: MythicSceneState,
  palette: MythicPalette,
) {
  if (state.kind === "sisyphus") {
    const radius = Math.max(state.width, state.height) * 0.9;
    const glow = context.createRadialGradient(
      state.width * 0.72,
      state.height * 0.62,
      0,
      state.width * 0.42,
      state.height * 0.45,
      radius,
    );
    glow.addColorStop(0, palette.accent);
    glow.addColorStop(0.72, palette.background);
    glow.addColorStop(1, palette.background);
    context.fillStyle = glow;
    context.fillRect(0, 0, state.width, state.height);
  } else if (state.kind === "icarus") {
    const wash = context.createLinearGradient(0, 0, state.width, state.height);
    wash.addColorStop(0, palette.background);
    wash.addColorStop(1, palette.mid);
    context.save();
    context.globalAlpha = 0.18;
    context.fillStyle = wash;
    context.fillRect(0, 0, state.width, state.height);
    context.restore();
  } else {
    const seam = context.createLinearGradient(0, 0, state.width, 0);
    seam.addColorStop(0, palette.background);
    seam.addColorStop(0.12, palette.background);
    seam.addColorStop(0.28, "#30364d");
    seam.addColorStop(0.58, "#777b8c");
    seam.addColorStop(1, "#d3b3d7");
    context.fillStyle = seam;
    context.fillRect(0, 0, state.width, state.height);

    const atmosphere = context.createLinearGradient(0, 0, 0, state.height);
    atmosphere.addColorStop(0, "rgb(31 38 59 / 0.06)");
    atmosphere.addColorStop(0.66, "rgb(217 184 216 / 0.08)");
    atmosphere.addColorStop(1, "rgb(229 199 225 / 0.12)");
    context.fillStyle = atmosphere;
    context.fillRect(0, 0, state.width, state.height);
  }
}

function drawAtmosphere(
  context: CanvasRenderingContext2D,
  state: MythicSceneState,
  palette: MythicPalette,
) {
  context.fillStyle = palette.faint;
  const spacing = 4;
  for (let y = 2; y < state.height; y += spacing) {
    for (let x = (y / spacing) % 2 === 0 ? 2 : 4; x < state.width; x += 8) {
      const field =
        Math.sin(x * 0.17 + state.time * 0.11) +
        Math.cos(y * 0.13 - state.time * 0.08);
      if (field > 0.35) context.fillRect(x, y, 0.6, 0.6);
    }
  }
}

function drawSisyphusGround(
  context: CanvasRenderingContext2D,
  state: SisyphusState,
  palette: MythicPalette,
) {
  context.beginPath();
  context.moveTo(-2, state.height + 2);
  for (let x = -2; x <= state.width + 2; x += 2) {
    context.lineTo(x, hillY(state, x));
  }
  context.lineTo(state.width + 2, state.height + 2);
  context.closePath();
  context.fillStyle = palette.mid;
  context.fill();

  context.save();
  context.clip();
  context.strokeStyle = palette.ink;
  context.lineWidth = 0.55;
  context.globalAlpha = 0.5;
  for (let band = -state.height; band < state.width + state.height; band += 5) {
    context.beginPath();
    context.moveTo(band, state.height + 4);
    context.lineTo(band + state.height * 0.62, state.height * 0.34);
    context.stroke();
  }
  context.globalAlpha = 0.32;
  for (let band = 0; band < state.width + state.height; band += 7) {
    context.beginPath();
    context.moveTo(band, state.height * 0.42);
    context.lineTo(band - state.height * 0.5, state.height + 4);
    context.stroke();
  }
  context.globalAlpha = 1;
  context.restore();

  context.beginPath();
  for (let x = -2; x <= state.width + 2; x += 2) {
    const y = hillY(state, x);
    if (x === -2) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
  context.strokeStyle = palette.ink;
  context.lineWidth = 1.25;
  context.stroke();

  context.strokeStyle = palette.background;
  context.lineWidth = 0.65;
  context.globalAlpha = 0.5;
  for (let index = 0; index < 44; index += 1) {
    const x = (index * 17 + Math.floor(state.hillTravel.value)) % state.width;
    const surface = hillY(state, x);
    const y = surface + 5 + ((index * 13) % Math.max(8, state.height - surface));
    const length = 2 + (index % 5);
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(x + length, y - length * 0.45);
    context.stroke();
  }
  context.globalAlpha = 1;
}

function drawBoulder(
  context: CanvasRenderingContext2D,
  state: SisyphusState,
  palette: MythicPalette,
) {
  const { position, radius, rotation } = state.rock;
  context.save();
  context.translate(Math.round(position.x), Math.round(position.y));
  context.rotate(rotation);
  context.fillStyle = palette.ink;
  context.beginPath();
  for (let point = 0; point <= 28; point += 1) {
    const angle = (point / 28) * Math.PI * 2;
    const irregularity =
      1 + Math.sin(point * 2.73) * 0.045 + Math.sin(point * 5.17) * 0.025;
    const x = Math.cos(angle) * radius * irregularity;
    const y = Math.sin(angle) * radius * irregularity;
    if (point === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
  context.closePath();
  context.fill();

  context.save();
  context.clip();
  context.strokeStyle = palette.background;
  context.lineWidth = 0.7;
  context.globalAlpha = 0.54;
  for (let line = -radius * 2; line < radius * 2; line += 3) {
    context.beginPath();
    context.moveTo(line - radius, radius * 1.25);
    context.lineTo(line + radius, -radius * 1.25);
    context.stroke();
  }
  context.globalAlpha = 0.38;
  for (let line = -radius * 2; line < radius * 2; line += 5) {
    context.beginPath();
    context.moveTo(line - radius, -radius * 1.2);
    context.lineTo(line + radius, radius * 1.2);
    context.stroke();
  }
  context.globalAlpha = 1;
  context.restore();

  context.strokeStyle = palette.mid;
  context.lineWidth = 0.85;
  context.beginPath();
  context.moveTo(-radius * 0.72, -radius * 0.12);
  context.lineTo(-radius * 0.22, -radius * 0.62);
  context.lineTo(radius * 0.42, -radius * 0.45);
  context.moveTo(-radius * 0.5, radius * 0.5);
  context.lineTo(0, -radius * 0.1);
  context.lineTo(radius * 0.62, radius * 0.16);
  context.moveTo(-radius * 0.1, radius * 0.72);
  context.lineTo(radius * 0.18, radius * 0.18);
  context.stroke();
  context.restore();
}

function drawSisyphusFigure(
  context: CanvasRenderingContext2D,
  state: SisyphusState,
  palette: MythicPalette,
) {
  const rock = state.rock;
  const scale = clamp(state.width * 0.145, 14, 21);
  const contact = {
    x: rock.position.x - rock.radius * 0.66,
    y: rock.position.y + rock.radius * 0.72,
  };
  const shoulder = {
    x: contact.x - scale * 0.13,
    y: contact.y + scale * 0.36 + state.shoulder.value,
  };
  const hip = {
    x: shoulder.x - scale * (0.2 - state.lean.value * 0.13),
    y: shoulder.y + scale * 0.64,
  };
  const head = {
    x: shoulder.x - scale * 0.2,
    y: shoulder.y - scale * 0.08,
  };

  context.strokeStyle = palette.ink;
  context.fillStyle = palette.ink;
  context.lineWidth = 1.75;
  context.lineCap = "square";
  context.lineJoin = "miter";

  context.beginPath();
  context.arc(head.x, head.y, scale * 0.15, 0, Math.PI * 2);
  context.fill();

  context.beginPath();
  context.moveTo(shoulder.x - scale * 0.14, shoulder.y);
  context.lineTo(shoulder.x + scale * 0.13, shoulder.y + scale * 0.02);
  context.lineTo(hip.x + scale * 0.09, hip.y);
  context.lineTo(hip.x - scale * 0.12, hip.y + scale * 0.02);
  context.closePath();
  context.fill();

  const elbowA = {
    x: shoulder.x - scale * 0.16,
    y: shoulder.y - scale * 0.4 - state.shoulder.value,
  };
  const elbowB = {
    x: shoulder.x + scale * 0.08,
    y: shoulder.y - scale * 0.36 - state.shoulder.value * 0.6,
  };
  context.beginPath();
  context.moveTo(shoulder.x - scale * 0.08, shoulder.y);
  context.lineTo(elbowA.x, elbowA.y);
  context.lineTo(contact.x - 1.2, contact.y + 0.4);
  context.moveTo(shoulder.x + scale * 0.08, shoulder.y + 0.5);
  context.lineTo(elbowB.x, elbowB.y);
  context.lineTo(contact.x + 1.3, contact.y + 0.6);
  context.stroke();

  const frontKnee = {
    x: hip.x + scale * 0.24 + state.frontKnee.value * 1.8,
    y: hip.y + scale * 0.3,
  };
  const frontFoot = {
    x: frontKnee.x + scale * 0.28,
    y: hillY(state, frontKnee.x + scale * 0.28) - 0.8,
  };
  const backKnee = {
    x: hip.x - scale * 0.2 + state.backKnee.value * 1.6,
    y: hip.y + scale * 0.38,
  };
  const backFoot = {
    x: backKnee.x - scale * 0.3,
    y: hillY(state, backKnee.x - scale * 0.3) - 0.7,
  };

  context.beginPath();
  context.moveTo(hip.x, hip.y);
  context.lineTo(frontKnee.x, frontKnee.y);
  context.lineTo(frontFoot.x, frontFoot.y);
  context.lineTo(frontFoot.x + scale * 0.16, frontFoot.y);
  context.moveTo(hip.x - 0.6, hip.y);
  context.lineTo(backKnee.x, backKnee.y);
  context.lineTo(backFoot.x, backFoot.y);
  context.lineTo(backFoot.x + scale * 0.15, backFoot.y);
  context.stroke();

  context.fillRect(contact.x - 2, contact.y - 0.4, 1.8, 1.8);
  context.fillRect(contact.x + 0.5, contact.y - 0.2, 1.8, 1.8);
}

function drawDust(
  context: CanvasRenderingContext2D,
  state: SisyphusState,
  palette: MythicPalette,
) {
  context.fillStyle = palette.ink;
  for (const particle of state.dust) {
    context.globalAlpha = clamp(1 - particle.age / particle.life, 0, 1) * 0.6;
    context.fillRect(
      Math.round(particle.position.x),
      Math.round(particle.position.y),
      particle.size,
      particle.size,
    );
  }
  context.globalAlpha = 1;
}

function renderSisyphus(
  context: CanvasRenderingContext2D,
  state: SisyphusState,
  palette: MythicPalette,
) {
  drawSisyphusGround(context, state, palette);
  drawDust(context, state, palette);
  drawBoulder(context, state, palette);
  drawSisyphusFigure(context, state, palette);
}

function drawSun(
  context: CanvasRenderingContext2D,
  state: IcarusState,
  palette: MythicPalette,
) {
  const x = state.width * 0.08;
  const y = state.height * 0.06;
  const radius = clamp(state.width * 0.16, 12, 25);
  const pulse = Math.sin(state.time * 0.64) * 0.8;

  context.fillStyle = palette.accent;
  context.strokeStyle = palette.ink;
  context.lineWidth = 0.9;
  context.beginPath();
  context.arc(x, y, radius + pulse, 0, Math.PI * 2);
  context.fill();
  context.stroke();

  context.strokeStyle = palette.mid;
  context.lineWidth = 0.65;
  for (let ring = 1; ring <= 3; ring += 1) {
    context.globalAlpha = 0.42 - ring * 0.08;
    context.beginPath();
    context.arc(
      x,
      y,
      radius + ring * 3.2 + Math.sin(state.time * 0.4 + ring) * 0.8,
      0,
      Math.PI * 2,
    );
    context.stroke();
  }
  context.globalAlpha = 1;

}

function drawFeatherBlade(
  context: CanvasRenderingContext2D,
  rootX: number,
  rootY: number,
  tipX: number,
  tipY: number,
  width: number,
  palette: MythicPalette,
) {
  const dx = tipX - rootX;
  const dy = tipY - rootY;
  const length = Math.max(0.001, Math.sqrt(dx * dx + dy * dy));
  const normalX = (-dy / length) * width;
  const normalY = (dx / length) * width;

  context.strokeStyle = palette.ink;
  context.fillStyle = palette.background;
  context.lineWidth = 0.75;
  context.beginPath();
  context.moveTo(rootX, rootY);
  context.quadraticCurveTo(
    rootX + dx * 0.58 + normalX,
    rootY + dy * 0.58 + normalY,
    tipX,
    tipY,
  );
  context.quadraticCurveTo(
    rootX + dx * 0.5 - normalX * 0.72,
    rootY + dy * 0.5 - normalY * 0.72,
    rootX,
    rootY,
  );
  context.closePath();
  context.globalAlpha = 0.72;
  context.fill();
  context.globalAlpha = 1;
  context.stroke();

  context.globalAlpha = 0.42;
  context.beginPath();
  context.moveTo(rootX, rootY);
  context.lineTo(tipX, tipY);
  context.stroke();
  context.globalAlpha = 1;
}

function drawIcarusWings(
  context: CanvasRenderingContext2D,
  state: IcarusState,
  palette: MythicPalette,
) {
  const raisedSpread = 0.7 + state.wingFold.value * 0.34;
  const trailingSpread = 0.72 + state.trailingWingDrag.value * 0.34;
  const flex = state.armLag.value * 1.8;

  context.strokeStyle = palette.ink;
  context.fillStyle = palette.mid;
  context.lineWidth = 0.9;

  context.beginPath();
  context.moveTo(2, -4);
  context.quadraticCurveTo(11, 2 + flex, 17 * trailingSpread, 14);
  context.quadraticCurveTo(21 * trailingSpread, 23, 18 * trailingSpread, 31);
  context.quadraticCurveTo(11, 22, 4, 7);
  context.closePath();
  context.globalAlpha = 0.58;
  context.fill();
  context.globalAlpha = 1;
  context.stroke();

  const trailingTips = [
    { x: 20, y: 31, width: 2.2 },
    { x: 17, y: 28, width: 2.1 },
    { x: 14, y: 24, width: 1.9 },
    { x: 11, y: 20, width: 1.7 },
  ];
  for (let index = 0; index < trailingTips.length; index += 1) {
    const tip = trailingTips[index];
    drawFeatherBlade(
      context,
      3 + index * 0.5,
      2 + index,
      tip.x * trailingSpread,
      tip.y,
      tip.width,
      palette,
    );
  }

  context.beginPath();
  context.moveTo(-3, -5);
  context.quadraticCurveTo(-12, -14, -19 * raisedSpread, -29);
  context.quadraticCurveTo(
    -23 * raisedSpread,
    -37,
    -27 * raisedSpread,
    -36,
  );
  context.quadraticCurveTo(-28, -20, -20, -7);
  context.quadraticCurveTo(-13, 2, -4, 2);
  context.closePath();
  context.fillStyle = palette.background;
  context.globalAlpha = 0.9;
  context.fill();
  context.globalAlpha = 1;
  context.stroke();

  const raisedTips = [
    { x: -27, y: -38, width: 2.15 },
    { x: -31, y: -32, width: 2.4 },
    { x: -33, y: -25, width: 2.65 },
    { x: -33, y: -17, width: 2.75 },
    { x: -30, y: -10, width: 2.65 },
    { x: -26, y: -4, width: 2.45 },
    { x: -21, y: 1, width: 2.2 },
  ];
  for (let index = 0; index < raisedTips.length; index += 1) {
    const tip = raisedTips[index];
    drawFeatherBlade(
      context,
      -4 - index * 0.55,
      -5 + index * 1.05,
      tip.x * raisedSpread,
      tip.y + flex,
      tip.width,
      palette,
    );
  }

  context.strokeStyle = palette.ink;
  context.globalAlpha = 0.54;
  context.lineWidth = 0.65;
  for (let strand = 0; strand < 5; strand += 1) {
    context.beginPath();
    context.moveTo(-22 + strand * 2.8, -2 + strand);
    context.bezierCurveTo(
      -24 + strand,
      8 + strand * 2,
      -18 + strand * 3,
      10 + strand * 2.5,
      -19 + strand * 3,
      16 + strand * 2,
    );
    context.stroke();
  }
  context.globalAlpha = 1;
}

function drawIcarusFigure(
  context: CanvasRenderingContext2D,
  state: IcarusState,
  palette: MythicPalette,
) {
  const { position } = state.figure;
  const scale = clamp(state.width * 0.13, 13, 18);
  context.save();
  context.translate(Math.round(position.x), Math.round(position.y));
  context.rotate(state.torsoRotation.value);
  context.scale(scale / 10, scale / 10);

  drawIcarusWings(context, state, palette);

  context.strokeStyle = palette.ink;
  context.fillStyle = palette.ink;
  context.lineWidth = 1.05;
  context.lineCap = "square";

  context.beginPath();
  context.moveTo(-3.2, -4.5);
  context.quadraticCurveTo(0, -6.2, 3.2, -3.8);
  context.lineTo(2.3, 7.5);
  context.lineTo(-1.6, 8);
  context.lineTo(-4.2, 1.6);
  context.closePath();
  context.globalAlpha = 0.82;
  context.fill();
  context.globalAlpha = 1;
  context.stroke();

  context.beginPath();
  context.ellipse(-1.1, -8.2, 2.1, 2.6, -0.25, 0, Math.PI * 2);
  context.fill();
  context.beginPath();
  context.moveTo(-2.6, -8.5);
  context.lineTo(-4.1, -8.9);
  context.moveTo(-3, -3.6);
  context.lineTo(-7, -10.2);
  context.lineTo(-8.4 - state.armLag.value, -17.4);
  context.moveTo(2.5, -3.2);
  context.lineTo(7.2, 1.2);
  context.lineTo(10.4 + state.armLag.value, 5.6);
  context.moveTo(-0.9, 7.4);
  context.lineTo(-2.8, 14.4);
  context.lineTo(-3.4, 21.2);
  context.lineTo(-5.1, 22.4);
  context.moveTo(1.4, 7.1);
  context.lineTo(5.1, 13.2);
  context.lineTo(4.1, 19.4);
  context.lineTo(5.7, 20.1);
  context.stroke();

  context.strokeStyle = palette.background;
  context.lineWidth = 0.55;
  context.globalAlpha = 0.6;
  context.beginPath();
  context.moveTo(-2.3, -0.5);
  context.lineTo(2.1, 0.8);
  context.moveTo(-1.8, 2.4);
  context.lineTo(1.9, 3.5);
  context.moveTo(-1.2, 5.1);
  context.lineTo(1.5, 5.8);
  context.stroke();
  context.globalAlpha = 1;
  context.restore();
}

function drawFeathers(
  context: CanvasRenderingContext2D,
  state: IcarusState,
  palette: MythicPalette,
) {
  context.strokeStyle = palette.ink;
  context.lineWidth = 0.75;
  for (const feather of state.feathers) {
    const alpha = clamp(1 - feather.age / feather.life, 0, 1);
    context.globalAlpha = alpha * 0.82;
    context.save();
    context.translate(
      Math.round(feather.position.x),
      Math.round(feather.position.y),
    );
    context.rotate(feather.spin);
    context.beginPath();
    context.moveTo(-feather.size, 0);
    context.lineTo(feather.size, 0);
    context.lineTo(feather.size * 0.35, feather.size * 0.55);
    context.stroke();
    context.restore();
  }
  context.globalAlpha = 1;
}

function drawAirCurrents(
  context: CanvasRenderingContext2D,
  state: IcarusState,
  palette: MythicPalette,
) {
  context.strokeStyle = palette.faint;
  context.lineWidth = 0.65;
  for (let band = 0; band < 7; band += 1) {
    const y = state.height * (0.24 + band * 0.1);
    const drift = Math.sin(state.time * 0.35 + band) * 8;
    context.beginPath();
    context.moveTo(-8 + drift, y);
    context.bezierCurveTo(
      state.width * 0.3,
      y - 5,
      state.width * 0.64,
      y + 5,
      state.width + 8 + drift,
      y - 2,
    );
    context.stroke();
  }
}

function renderIcarus(
  context: CanvasRenderingContext2D,
  state: IcarusState,
  palette: MythicPalette,
) {
  drawAirCurrents(context, state, palette);
  drawSun(context, state, palette);
  drawFeathers(context, state, palette);
  drawIcarusFigure(context, state, palette);
}

function drawNorthStarClouds(
  context: CanvasRenderingContext2D,
  state: NorthStarState,
) {
  const cloudColors = ["#d9bade", "#cfadd3", "#e0c4e3", "#c9a7d0"];
  for (let layer = 0; layer < 4; layer += 1) {
    const baseY = state.height * (0.14 + layer * 0.105);
    const drift = Math.sin(state.time * 0.16 + layer * 1.7) * 2.2;
    context.beginPath();
    context.moveTo(-8, baseY);
    for (let x = -8; x <= state.width + 8; x += 6) {
      const y =
        baseY +
        Math.sin(x * 0.055 + layer * 1.9 + drift * 0.05) * (4 + layer) +
        Math.sin(x * 0.12 - state.time * 0.08 + layer) * 1.8;
      context.lineTo(x, y);
    }
    for (let x = state.width + 8; x >= -8; x -= 6) {
      const y =
        baseY +
        10 +
        layer * 1.4 +
        Math.sin(x * 0.05 + layer * 1.6 + 0.8) * (4.2 + layer);
      context.lineTo(x, y);
    }
    context.closePath();
    context.fillStyle = cloudColors[layer];
    context.strokeStyle = "#302d3c";
    context.lineWidth = 0.8;
    context.fill();
    context.stroke();

    context.globalAlpha = 0.5;
    for (let echo = 1; echo <= 2; echo += 1) {
      context.beginPath();
      for (let x = -4; x <= state.width + 4; x += 6) {
        const y =
          baseY +
          echo * 2.3 +
          Math.sin(x * 0.055 + layer * 1.9 + drift * 0.05) * (4 + layer);
        if (x === -4) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.stroke();
    }
    context.globalAlpha = 1;
  }

  context.strokeStyle = "#302d3c";
  context.lineWidth = 0.9;
  for (let curl = 0; curl < 5; curl += 1) {
    const x = state.width * (0.12 + curl * 0.2);
    const y = state.height * (0.24 + (curl % 2) * 0.13);
    const radius = 5 + (curl % 3) * 2;
    context.beginPath();
    context.moveTo(x - radius * 2.2, y + radius * 0.4);
    context.bezierCurveTo(
      x - radius,
      y - radius,
      x + radius,
      y - radius,
      x + radius,
      y,
    );
    context.bezierCurveTo(
      x + radius,
      y + radius,
      x - radius * 0.25,
      y + radius * 0.8,
      x,
      y + radius * 0.2,
    );
    context.stroke();
  }
}

function drawNorthStar(
  context: CanvasRenderingContext2D,
  state: NorthStarState,
) {
  const x = state.width * 0.76;
  const y = state.height * 0.26;
  const outerRadius = clamp(state.width * 0.16, 17, 29) * state.starPulse.value;
  const innerRadius = outerRadius * 0.34;
  context.save();
  context.translate(x, y);
  context.rotate(Math.sin(state.time * 0.18) * 0.025);
  context.beginPath();
  const points = 16;
  for (let point = 0; point < points * 2; point += 1) {
    const angle = -Math.PI / 2 + (point / (points * 2)) * Math.PI * 2;
    const isRay = point % 2 === 0;
    const cardinal = point % 8 === 0;
    const radius = isRay
      ? outerRadius * (cardinal ? 1.25 : 0.72 + (point % 6) * 0.035)
      : innerRadius;
    const px = Math.cos(angle) * radius;
    const py = Math.sin(angle) * radius;
    if (point === 0) context.moveTo(px, py);
    else context.lineTo(px, py);
  }
  context.closePath();
  context.fillStyle = "#fff35d";
  context.strokeStyle = "#282938";
  context.lineWidth = 1.15;
  context.fill();
  context.stroke();

  context.beginPath();
  for (let point = 0; point < 16; point += 1) {
    const angle = -Math.PI / 2 + (point / 16) * Math.PI * 2;
    const radius = point % 2 === 0 ? outerRadius * 0.48 : outerRadius * 0.22;
    const px = Math.cos(angle) * radius;
    const py = Math.sin(angle) * radius;
    if (point === 0) context.moveTo(px, py);
    else context.lineTo(px, py);
  }
  context.closePath();
  context.fillStyle = "#fffbd2";
  context.fill();
  context.stroke();
  context.restore();
}

function drawNorthStarOcean(
  context: CanvasRenderingContext2D,
  state: NorthStarState,
) {
  const fills = ["#173b75", "#112e65", "#0c2858", "#081f49"];
  for (let layer = 0; layer < 4; layer += 1) {
    context.beginPath();
    context.moveTo(-2, state.height + 2);
    for (let x = -2; x <= state.width + 2; x += 2) {
      context.lineTo(x, northStarWaveY(state, x, layer));
    }
    context.lineTo(state.width + 2, state.height + 2);
    context.closePath();
    context.fillStyle = fills[layer];
    context.fill();

    context.beginPath();
    for (let x = -2; x <= state.width + 2; x += 2) {
      const y = northStarWaveY(state, x, layer);
      if (x === -2) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.strokeStyle = "#70c3d4";
    context.lineWidth = layer === 0 ? 1.15 : 0.8;
    context.stroke();

    context.strokeStyle = "#6ba8c4";
    context.globalAlpha = 0.46;
    for (let hatch = 0; hatch < 3; hatch += 1) {
      context.beginPath();
      for (let x = -2; x <= state.width + 2; x += 3) {
        const y = northStarWaveY(state, x, layer) + 4 + hatch * 3;
        if (x === -2) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.stroke();
    }
    context.globalAlpha = 1;
  }
}

function drawNorthStarFoam(
  context: CanvasRenderingContext2D,
  state: NorthStarState,
) {
  context.fillStyle = "#c8f3ef";
  for (const particle of state.foam) {
    context.globalAlpha = clamp(1 - particle.age / particle.life, 0, 1);
    const x = Math.round(particle.position.x);
    const y = Math.round(particle.position.y);
    const radius = particle.size * 0.72;
    context.beginPath();
    context.moveTo(x, y - radius);
    context.lineTo(x + radius, y);
    context.lineTo(x, y + radius);
    context.lineTo(x - radius, y);
    context.closePath();
    context.fill();
  }
  context.globalAlpha = 1;
}

function renderNorthStarPrintTexture(
  context: CanvasRenderingContext2D,
  state: NorthStarState,
) {
  const spacing = 3;
  const oceanStart = state.height * 0.67;

  context.save();
  context.beginPath();
  for (let y = 1; y < oceanStart; y += spacing) {
    for (let x = 1; x < state.width; x += spacing) {
      const gridX = Math.floor(x / spacing);
      const gridY = Math.floor(y / spacing);
      const atmosphere =
        Math.sin(x * 0.075) * 0.08 + Math.cos(y * 0.11) * 0.08;
      if (bayerThreshold(gridX, gridY) > 0.36 + atmosphere) continue;
      const radius = 0.55 + ((gridX + gridY) % 3) * 0.08;
      context.moveTo(x, y - radius);
      context.lineTo(x + radius, y);
      context.lineTo(x, y + radius);
      context.lineTo(x - radius, y);
      context.closePath();
    }
  }
  context.fillStyle = "#25283a";
  context.globalAlpha = 0.23;
  context.fill();

  context.beginPath();
  for (let y = oceanStart; y < state.height; y += spacing) {
    for (let x = 1; x < state.width; x += spacing) {
      const gridX = Math.floor(x / spacing);
      const gridY = Math.floor(y / spacing);
      if (bayerThreshold(gridX, gridY) > 0.52) continue;
      const radius = 0.5 + ((gridX * 3 + gridY) % 4) * 0.07;
      context.moveTo(x, y - radius);
      context.lineTo(x + radius, y);
      context.lineTo(x, y + radius);
      context.lineTo(x - radius, y);
      context.closePath();
    }
  }
  context.fillStyle = "#9de0dc";
  context.globalAlpha = 0.25;
  context.fill();
  context.restore();
}

function drawNorthStarPrintTexture(
  context: CanvasRenderingContext2D,
  state: NorthStarState,
) {
  let cached = northStarPrintTextureCache.get(state);
  if (
    !cached ||
    cached.width !== state.width ||
    cached.height !== state.height
  ) {
    const canvas = document.createElement("canvas");
    canvas.width = state.width;
    canvas.height = state.height;
    const textureContext = canvas.getContext("2d", { alpha: true });

    if (!textureContext) {
      renderNorthStarPrintTexture(context, state);
      return;
    }

    renderNorthStarPrintTexture(textureContext, state);
    cached = {
      canvas,
      width: state.width,
      height: state.height,
    };
    northStarPrintTextureCache.set(state, cached);
  }

  context.drawImage(cached.canvas, 0, 0);
}

function drawNorthStarShip(
  context: CanvasRenderingContext2D,
  state: NorthStarState,
) {
  const scale = clamp(state.width * 0.13, 13, 22) / 16;
  context.save();
  context.translate(
    Math.round(state.ship.position.x),
    Math.round(state.ship.position.y),
  );
  context.rotate(state.pitch.value);
  context.scale(scale, scale);

  context.strokeStyle = "#2b2731";
  context.lineWidth = 1;
  context.lineJoin = "round";
  context.fillStyle = "#8b5a2b";
  context.beginPath();
  context.moveTo(-15, 0);
  context.quadraticCurveTo(-8, 3, 0, 3.5);
  context.quadraticCurveTo(10, 3, 17, 0);
  context.lineTo(12, 10);
  context.quadraticCurveTo(1, 15, -10, 10);
  context.closePath();
  context.fill();
  context.stroke();

  context.globalAlpha = 0.48;
  context.beginPath();
  context.moveTo(-9, 5);
  context.quadraticCurveTo(0, 10, 11, 5);
  context.moveTo(-6, 8);
  context.quadraticCurveTo(1, 12, 8, 8);
  context.stroke();
  context.globalAlpha = 1;

  context.lineWidth = 1.2;
  context.beginPath();
  context.moveTo(0, 4);
  context.lineTo(0, -43);
  context.moveTo(-10, 0);
  context.lineTo(-10, -25);
  context.stroke();

  const flex = state.sailFlex.value * 4;
  context.fillStyle = "#f1ddb1";
  context.lineWidth = 0.85;
  context.beginPath();
  context.moveTo(-0.8, -40);
  context.quadraticCurveTo(8 + flex, -35, 12 + flex, -25);
  context.lineTo(-0.8, -25);
  context.closePath();
  context.fill();
  context.stroke();

  context.beginPath();
  context.moveTo(-0.8, -23.5);
  context.quadraticCurveTo(11 + flex, -18, 13 + flex, -4);
  context.lineTo(-0.8, -4);
  context.closePath();
  context.fill();
  context.stroke();

  context.beginPath();
  context.moveTo(-10.8, -23);
  context.quadraticCurveTo(-18 + flex * 0.5, -16, -17 + flex * 0.4, -4);
  context.lineTo(-10.8, -5);
  context.closePath();
  context.fill();
  context.stroke();

  context.strokeStyle = "#5e452f";
  context.globalAlpha = 0.58;
  context.beginPath();
  context.moveTo(0, -40);
  context.lineTo(12 + flex, -25);
  context.moveTo(0, -24);
  context.lineTo(13 + flex, -4);
  context.moveTo(-10, -23);
  context.lineTo(-17 + flex * 0.4, -4);
  context.stroke();
  context.globalAlpha = 1;
  context.restore();
}

function renderNorthStar(
  context: CanvasRenderingContext2D,
  state: NorthStarState,
) {
  drawNorthStarClouds(context, state);
  drawNorthStar(context, state);
  drawNorthStarOcean(context, state);
  drawNorthStarFoam(context, state);
  drawNorthStarShip(context, state);
  drawNorthStarPrintTexture(context, state);
}

export function renderMythicScene(
  context: CanvasRenderingContext2D,
  state: MythicSceneState,
  palette: MythicPalette,
) {
  context.globalAlpha = 1;
  context.fillStyle = palette.background;
  context.fillRect(0, 0, state.width, state.height);
  drawSceneBackdrop(context, state, palette);
  if (state.kind !== "northstar") drawAtmosphere(context, state, palette);
  if (state.kind === "sisyphus") renderSisyphus(context, state, palette);
  else if (state.kind === "icarus") renderIcarus(context, state, palette);
  else renderNorthStar(context, state);
}
