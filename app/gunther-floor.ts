import { furnitureFootprint } from './furniture-layout';

export type FloorPoint = { x: number; z: number };
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

// Navigation is in room units at the soles. Expand the solid plinth by the
// radius of the fitted penguin, including outstretched flippers when turning.
export class GuntherFloor {
  readonly minZ = -0.14;
  readonly maxZ: number;
  readonly halfWidth: number;
  readonly minX: number;
  readonly cabinetLeft: number;
  readonly cabinetRight: number;
  readonly aisle = 1.29;
  private readonly furniture: ReturnType<typeof furnitureFootprint>;
  readonly home: FloorPoint;

  constructor(readonly mobile: boolean, aspect: number, welcomeEdge = -Infinity) {
    this.furniture = furnitureFootprint(mobile);
    this.maxZ = mobile ? 2.5 : 4.25;
    this.halfWidth = mobile ? 2.30 : Math.max(0.18, Math.min(7.2, 3.92 * aspect - 0.70));
    this.minX = clamp(welcomeEdge, mobile ? -4.35 : -this.halfWidth, this.halfWidth - 0.20);
    const center = mobile ? 0.18 : 3.1;
    const radius = (mobile ? 3.8 : 6.1) / 2 + 0.76;
    this.cabinetLeft = center - radius;
    this.cabinetRight = center + radius;
    this.home = this.project({ x: mobile ? 1.6 : -0.18, z: this.aisle });
  }

  contains(p: FloorPoint) {
    return p.x >= this.minX && p.x <= this.halfWidth && p.z >= this.minZ && p.z <= this.maxZ &&
      this.furniture.every(b => p.z >= b.front || p.x <= b.left || p.x >= b.right) &&
      (p.z >= this.aisle || p.x <= this.cabinetLeft || p.x >= this.cabinetRight);
  }

  project(p: FloorPoint): FloorPoint {
    const x = clamp(p.x, this.minX, this.halfWidth);
    let z = clamp(p.z, this.minZ, this.maxZ);
    if (x > this.cabinetLeft && x < this.cabinetRight) z = Math.max(z, this.aisle);
    for (const b of this.furniture) if (x > b.left && x < b.right) z = Math.max(z, b.front);
    return { x, z };
  }

  route(start: FloorPoint, end: FloorPoint): FloorPoint[] {
    const goal = this.project(end);
    const blocks = [{left:this.cabinetLeft, right:this.cabinetRight, front:this.aisle}, ...this.furniture]
      .filter(b => Math.max(start.x,goal.x) > b.left && Math.min(start.x,goal.x) < b.right &&
        Math.min(start.z,goal.z) < b.front);
    if (!blocks.length) return [goal];
    // Follow the clear strip in front of the cabinet before turning into a side bay.
    const z = Math.max(start.z, goal.z, ...blocks.map(b => b.front + 0.04));
    return [{ x: start.x, z }, { x: goal.x, z }, goal];
  }

  destination(start: FloorPoint, exploring: boolean, previous: FloorPoint) {
    let best = this.home, bestScore = -Infinity;
    for (let i = 0; i < 9; i++) {
      const point = this.project(exploring
        ? { x: this.minX + Math.random() * (this.halfWidth - this.minX), z: this.minZ + Math.random() * (this.maxZ - this.minZ) }
        : { x: start.x + (Math.random() * 2 - 1) * 1.7, z: start.z + (Math.random() * 2 - 1) * 1.15 });
      const distance = Math.hypot(point.x - start.x, point.z - start.z);
      const novelty = Math.hypot(point.x - previous.x, point.z - previous.z);
      const score = Math.random() + Math.min(distance, 2) + (exploring ? novelty * 0.32 : 0);
      if (score > bestScore) { best = point; bestScore = score; }
    }
    return best;
  }

  restingSpot(start: FloorPoint) {
    const options = [this.home, this.project({ x: this.cabinetLeft - 0.32, z: 0.1 }),
      this.project({ x: this.halfWidth * 0.85, z: this.aisle + 0.06 })];
    return options.reduce((best, p) => Math.hypot(p.x - start.x, p.z - start.z) <
      Math.hypot(best.x - start.x, best.z - start.z) ? p : best);
  }
}
