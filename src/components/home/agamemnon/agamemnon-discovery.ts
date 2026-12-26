/** Cumulative discovery of real mesh patches; source areas determine progress. */
export class PatchDiscoveryState {
  readonly mask: Uint8Array;
  readonly totalArea: number;
  revealed = 0;
  revealedArea = 0;
  version = 0;

  constructor(readonly areas: readonly number[]) {
    if (!areas.length || areas.some((area) => !Number.isFinite(area) || area <= 0)) throw new RangeError("Discovery needs positive finite source patch areas");
    this.mask = new Uint8Array(areas.length);
    this.totalArea = areas.reduce((sum, area) => sum + area, 0);
  }

  get complete(): boolean { return this.revealed === this.mask.length; }
  get coverage(): number { return this.complete ? 1 : this.revealedArea / this.totalArea; }

  reveal(ids: Iterable<number>): boolean {
    let changed = false;
    for (const id of ids) {
      if (!Number.isInteger(id) || id < 0 || id >= this.mask.length) throw new RangeError("Unknown reveal patch");
      if (this.mask[id]) continue;
      this.mask[id] = 255;
      this.revealed += 1;
      this.revealedArea += this.areas[id];
      changed = true;
    }
    if (changed) {
      if (this.complete) this.revealedArea = this.totalArea;
      this.version += 1;
    }
    return changed;
  }

  showComplete(): boolean { return this.reveal(this.mask.keys()); }
}
