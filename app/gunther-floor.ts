import { furnitureFootprint } from './furniture-layout';
import type { RoomExtension } from './room-connection';

export type FloorPoint = { x: number; z: number };
export type RoomId = 'main' | 'bathroom';

const doorwayZ = 2.6;
const doorwayClearance = 0.88;
const bathroomMinZ = 1.88;
const bathroomMaxZ = 4.16;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const distance = (a: FloorPoint, b: FloorPoint) => Math.hypot(a.x - b.x, a.z - b.z);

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
  readonly bathroomHome: FloorPoint;

  constructor(readonly mobile: boolean, aspect: number, welcomeEdge = -Infinity,
    readonly connection?: RoomExtension,
  ) {
    this.furniture = furnitureFootprint(mobile);
    this.maxZ = mobile ? 2.5 : 4.25;
    this.halfWidth = mobile ? 2.30 : Math.max(0.18, Math.min(7.2, 3.92 * aspect - 0.70));
    this.minX = clamp(welcomeEdge, mobile ? -4.35 : -this.halfWidth, this.halfWidth - 0.20);
    const center = mobile ? 0.18 : 3.1;
    const radius = (mobile ? 3.8 : 6.1) / 2 + 0.76;
    this.cabinetLeft = center - radius;
    this.cabinetRight = center + radius;
    this.home = this.project({ x: mobile ? 1.6 : -0.18, z: this.aisle });
    this.bathroomHome = connection
      ? this.project({ x: connection.boundaryX + connection.bathroomWidth * 0.48, z: 2.85 }, 'bathroom')
      : this.home;
  }

  contains(p: FloorPoint, room: RoomId = 'main') {
    if (room === 'bathroom') {
      const connection = this.connection;
      return !!connection && p.x >= connection.boundaryX + doorwayClearance &&
        p.x <= connection.boundaryX + connection.bathroomWidth - doorwayClearance &&
        p.z >= bathroomMinZ && p.z <= bathroomMaxZ;
    }
    return p.x >= this.minX && p.x <= this.halfWidth && p.z >= this.minZ && p.z <= this.maxZ &&
      this.furniture.every(b => p.z >= b.front || p.x <= b.left || p.x >= b.right) &&
      (p.z >= this.aisle || p.x <= this.cabinetLeft || p.x >= this.cabinetRight);
  }

  project(p: FloorPoint, room: RoomId = 'main'): FloorPoint {
    const connection = this.connection;
    if (room === 'bathroom' && connection) {
      return {
        x: clamp(p.x, connection.boundaryX + doorwayClearance,
          connection.boundaryX + connection.bathroomWidth - doorwayClearance),
        z: clamp(p.z, bathroomMinZ, bathroomMaxZ),
      };
    }
    const x = clamp(p.x, this.minX, this.halfWidth);
    let z = clamp(p.z, this.minZ, this.maxZ);
    if (x > this.cabinetLeft && x < this.cabinetRight) z = Math.max(z, this.aisle);
    for (const b of this.furniture) if (x > b.left && x < b.right) z = Math.max(z, b.front);
    return { x, z };
  }

  route(start: FloorPoint, end: FloorPoint, room: RoomId = 'main'): FloorPoint[] {
    const goal = this.project(end, room);
    return room === 'bathroom' ? [goal] : this.mainRoute(start, goal);
  }

  private mainRoute(start: FloorPoint, goal: FloorPoint): FloorPoint[] {
    const blocks = [{left:this.cabinetLeft, right:this.cabinetRight, front:this.aisle}, ...this.furniture]
      .filter(b => Math.max(start.x,goal.x) > b.left && Math.min(start.x,goal.x) < b.right &&
        Math.min(start.z,goal.z) < b.front);
    if (!blocks.length) return [goal];
    // Follow the clear strip in front of the cabinet before turning into a side bay.
    const z = Math.max(start.z, goal.z, ...blocks.map(b => b.front + 0.04));
    return [{ x: start.x, z }, { x: goal.x, z }, goal];
  }

  travelRoute(start: FloorPoint, targetRoom: RoomId): FloorPoint[] {
    const connection = this.connection;
    if (!connection) return [];
    const entry = { x: connection.boundaryX - doorwayClearance, z: doorwayZ };
    const exit = { x: connection.boundaryX + doorwayClearance, z: doorwayZ };
    // The two waypoints span the full wall and keep the widest part of the
    // pet centered between the jambs. Main-room approach legs avoid furniture.
    if (targetRoom === 'bathroom') {
      if (start.x >= exit.x) return [this.bathroomHome];
      if (start.x >= entry.x) return [exit, this.bathroomHome];
      return [...this.mainRoute(start, entry), exit, this.bathroomHome];
    }
    if (start.x < entry.x) return this.mainRoute(start, this.home);
    return [...(start.x > exit.x ? [exit] : []), entry, ...this.mainRoute(entry, this.home)];
  }

  destination(start: FloorPoint, exploring: boolean, previous: FloorPoint, room: RoomId = 'main') {
    const connection = this.connection;
    if (room === 'bathroom' && connection) {
      const { boundaryX, bathroomWidth } = connection;
      // Leave clearance in front of the fixtures. The tub stop also brings
      // Gunther close enough to turn toward the duck on its rim.
      const places = [
        { x: boundaryX + bathroomWidth * 0.26, z: 2.04 },
        { x: boundaryX + bathroomWidth * 0.59, z: 2.36 },
        { x: boundaryX + bathroomWidth * 0.63, z: 3.48 },
        this.bathroomHome,
      ].filter(point => distance(point, start) > 0.42);
      return places[Math.floor(Math.random() * places.length)] ?? this.bathroomHome;
    }
    let best = this.home, bestScore = -Infinity;
    for (let i = 0; i < 9; i++) {
      const point = this.project(exploring
        ? { x: this.minX + Math.random() * (this.halfWidth - this.minX), z: this.minZ + Math.random() * (this.maxZ - this.minZ) }
        : { x: start.x + (Math.random() * 2 - 1) * 1.7, z: start.z + (Math.random() * 2 - 1) * 1.15 });
      const novelty = distance(point, previous);
      const score = Math.random() + Math.min(distance(point, start), 2) + (exploring ? novelty * 0.32 : 0);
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
