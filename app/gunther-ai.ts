import { GameEntity, State, StateMachine } from 'yuka';
import { GuntherFloor, type FloorPoint } from './gunther-floor';

const durations = {
  perch: [3.4, 4.4], returnChair: [0, 0], alignChair: [1.0, 1.0], climb: [1.0, 1.0],
  settle: [1.32, 1.32], edge: [0.82, 0.82], dismount: [0.85, 0.85], land: [0.4, 0.4],
  idle: [1.8, 4.2], look: [2.2, 4.8], flap: [1.3, 2.3], jump: [0.96, 0.96],
  wander: [0, 0], explore: [0, 0], approach: [0, 0], findBed: [0, 0],
  sit: [3.5, 7.5], sleep: [9, 15], stretch: [1.5, 2.3],
} as const;
export type PetAction = keyof typeof durations;
const between = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
const unit = (value: number) => Math.min(1, Math.max(0, value));
const walking = (id: PetAction) => id === 'wander' || id === 'explore' || id === 'approach' || id === 'findBed' || id === 'returnChair';

const chairMotion = (action: PetAction) => ['alignChair','climb','settle','perch','edge','dismount','land'].includes(action);
const ease = (t: number) => t * t * (3 - 2 * t);
const angleDifference = (from: number, to: number) => Math.atan2(Math.sin(to-from), Math.cos(to-from));

class PetState extends State<GuntherBrain> {
  constructor(readonly id: PetAction) { super(); }
  enter(pet: GuntherBrain) { pet.begin(this.id); }
  execute(pet: GuntherBrain) { pet.consider(); }
}

export class GuntherBrain extends GameEntity {
  readonly needs = { energy: 0.83, happiness: 0.66, curiosity: 0.86, tiredness: 0.15, attention: 0.18 };
  readonly machine = new StateMachine(this);
  action: PetAction = 'idle';
  elapsed = 0;
  duration = 0;
  yaw = 0;
  angularVelocity = 0;
  speed = 0;
  distance = 0;
  greeting = false;
  private path: FloorPoint[] = [];
  private previousPlace: FloorPoint;
  private cursor: FloorPoint | null = null;
  private cursorCooldown = 6;
  private thinkIn = 0;
  private night = false;
  private reduced = false;
  private near = false;
  private greetedFor = 0;
  private wakingGrace = 0;
  private nestled = false;
  private chair?: FloorPoint & { height: number; edgeHeight: number; yaw: number };
  private chairCooldown = 0;
  private entryYaw = 0;
  private entryDistance = 0;
  private pace = 0.64;

  constructor(public floor: GuntherFloor) {
    super();
    this.previousPlace = floor.home;
    this.position.set(floor.home.x, 0, floor.home.z);
    for (const id of Object.keys(durations) as PetAction[]) this.machine.add(id, new PetState(id));
    this.machine.changeTo('idle');
  }

  registerChair(x: number, z: number, height: number, yaw: number, spawn: boolean, edgeHeight = height) {
    this.chair = { x, z, height, edgeHeight, yaw };
    if (!spawn) return;
    this.position.set(x, height, z);
    this.yaw = yaw;
    this.machine.changeTo('perch');
  }

  resize(next: GuntherFloor) {
    if (chairMotion(this.action) && next.mobile === this.floor.mobile) {
      this.floor = next;
      return;
    }
    if (this.chair && next.mobile !== this.floor.mobile) {
      this.chair = undefined;
      this.machine.changeTo('idle');
    }
    const p = next.mobile === this.floor.mobile ? next.project(this.position) : next.home;
    this.floor = next;
    this.position.set(p.x, 0, p.z);
    this.cursor = null;
    this.previousPlace = p;
    if (walking(this.action)) this.machine.changeTo('idle');
  }

  pointAt(floorPoint: FloorPoint | null) {
    this.cursor = floorPoint && this.floor.contains(floorPoint) ? floorPoint : null;
  }

  pet() {
    const n = this.needs;
    n.happiness = unit(n.happiness + 0.18);
    n.attention = 1;
    this.greetedFor = 1.4;
    if (chairMotion(this.action)) return;
    if (this.action === 'sleep' || this.action === 'sit' || this.action === 'findBed') {
      this.wakingGrace = 12;
      this.machine.changeTo('stretch');
    } else if (this.action !== 'jump' && this.action !== 'stretch') {
      this.machine.changeTo('jump');
    }
  }

  begin(action: PetAction) {
    this.nestled = action === 'sit' && this.action === 'findBed';
    this.entryYaw = this.yaw;
    this.entryDistance = this.distance;
    this.action = action;
    this.elapsed = 0;
    const [lo, hi] = durations[action];
    this.duration = between(lo, hi);
    this.path = [];
    this.speed = 0;
    this.angularVelocity = 0;
    this.thinkIn = 0;
    if (!walking(action)) return;
    let destination: FloorPoint;
    if (action === 'returnChair') destination = this.chairLanding();
    else if (action === 'findBed') destination = this.floor.restingSpot(this.position);
    else if (action === 'approach' && this.cursor) {
      destination = { ...this.cursor };
      this.cursorCooldown = between(20, 36);
    } else destination = this.floor.destination(this.position, action === 'explore', this.previousPlace);
    this.previousPlace = { x: this.position.x, z: this.position.z };
    this.path = this.floor.route(this.position, destination);
    this.pace = between(0.48, 0.81) * (action === 'findBed' ? 0.84 : 1);
  }

  private choose() {
    const { energy, happiness, curiosity, attention, tiredness } = this.needs;
    // A weighted draw keeps decisions varied. High-need sleep and recovery
    // have explicit priorities; the other activities compete on utility.
    const choices: [PetAction, number][] = [
      ['idle', 0.16], ['look', 0.23 + curiosity * 0.5 + attention * 0.45],
      ['sit', 0.05 + tiredness * 0.32],
      ['flap', 0.23 + energy * (1 - happiness) * 0.7],
      ['jump', energy * (0.14 + (1 - happiness) * 0.55)],
    ];
    if (!this.reduced && !this.near) {
      if (this.chair && this.chairCooldown <= 0 && this.floor.contains(this.chairLanding())) {
        choices.push(['returnChair', 0.8 + tiredness + (1 - energy)]);
      }
      choices.push(['wander', 0.24 + energy * curiosity], ['explore', 1.8 * curiosity ** 2 * energy]);
      if (this.cursor && this.cursorCooldown <= 0 && Math.hypot(this.cursor.x - this.position.x, this.cursor.z - this.position.z) > 0.45) {
        choices.push(['approach', 0.55 + attention * curiosity]);
      }
    }
    const sleepPressure = this.wakingGrace > 0 ? 0 : tiredness + (1 - energy) * 0.7 + (this.night ? 0.44 : 0);
    if (sleepPressure > 1.04) return this.reduced ? 'sit' : 'findBed';
    if (sleepPressure > 0.65) choices.push([this.reduced ? 'sit' : 'findBed', sleepPressure * (this.night ? 2 : 0.65)]);
    let roll = Math.random() * choices.reduce((sum, [, value]) => sum + value, 0);
    for (const [id, weight] of choices) {
      roll -= weight;
      if (roll <= 0) return id;
    }
    return 'look';
  }

  consider() {
    if (walking(this.action)) {
      if (this.path.length) return;
      this.machine.changeTo(this.action === 'returnChair' ? 'alignChair' : this.action === 'findBed' ? 'sit' : 'look');
      return;
    }
    if (this.elapsed < this.duration) return;
    if (this.action === 'sleep') {
      if (this.needs.energy > 0.90 && this.needs.tiredness < 0.23) this.machine.changeTo('stretch');
    } else if (this.action === 'sit' && this.wakingGrace <= 0 && (this.nestled || this.needs.tiredness > 0.49 ||
      this.needs.energy < 0.48 || (this.night && this.needs.tiredness > 0.20))) {
      this.machine.changeTo(this.nestled || this.reduced ? 'sleep' : 'findBed');
    } else if (this.action === 'stretch') this.machine.changeTo('look');
    else this.machine.changeTo(this.choose());
  }

  private walk(dt: number) {
    const waypoint = this.path[0];
    if (!waypoint) return;
    const dx = waypoint.x - this.position.x, dz = waypoint.z - this.position.z;
    const remaining = Math.hypot(dx, dz);
    if (remaining < 0.004) {
      this.position.set(waypoint.x, 0, waypoint.z);
      this.path.shift();
      this.thinkIn = 0;
      return;
    }
    const desired = Math.atan2(dx, dz);
    const next = this.path[1];
    // Look ahead near a corner while still following the collision-checked path.
    const nextYaw = next ? Math.atan2(next.x - waypoint.x, next.z - waypoint.z) : desired;
    const corner = Math.abs(angleDifference(desired, nextYaw));
    const anticipation = next ? Math.max(0, 1 - remaining / 0.55) * 0.35 : 0;
    this.turnToward(desired + angleDifference(desired, nextYaw) * anticipation, dt, false);
    const alignment = Math.abs(angleDifference(this.yaw, desired));
    const turn = Math.max(0, Math.cos(alignment)) ** 2;
    const cornerSpeed = next ? 1 - Math.min(0.65, corner / Math.PI * 0.7) * Math.max(0, 1 - remaining / 0.7) : 1;
    const cruise = this.pace * turn * cornerSpeed * Math.min(1, 0.32 + remaining * 2.4);
    this.speed += (cruise - this.speed) * (1 - Math.exp(-8 * dt));
    const step = Math.min(remaining, this.speed * dt);
    this.position.x += dx / remaining * step;
    this.position.z += dz / remaining * step;
    this.distance += step;
  }

  private turnToward(target: number, dt: number, stationary: boolean) {
    const angle = angleDifference(this.yaw, target);
    const maxRate = stationary ? 2.1 : 1.35 + 0.55 * (1 - Math.min(1, this.speed / this.pace));
    const desiredRate = Math.abs(angle) < 0.015 ? 0 : Math.max(-maxRate, Math.min(maxRate, angle * 3));
    const change = Math.max(-4 * dt, Math.min(4 * dt, desiredRate - this.angularVelocity));
    this.angularVelocity += change;
    const step = this.angularVelocity * dt;
    if (Math.abs(step) > Math.abs(angle) && Math.sign(step) === Math.sign(angle)) {
      this.yaw = target;
      this.angularVelocity = 0;
    } else this.yaw += step;
  }

  private chairLanding(): FloorPoint {
    const seat = this.chair!;
    return { x: seat.x + Math.sin(seat.yaw) * 1.75, z: seat.z + Math.cos(seat.yaw) * 1.75 };
  }

  private animateChair(dt: number) {
    const seat = this.chair!;
    const end = this.chairLanding();
    const t = unit(this.elapsed / this.duration);
    const blend = ease(t);
    const edge = 0.18; // fraction of the cushion-to-floor path still supported by the seat
    const inward = seat.yaw + Math.PI;
    let along = 0, height = seat.height;
    let next: PetAction;
    switch (this.action) {
      case 'perch':
        this.needs.energy = unit(this.needs.energy + dt * 0.01);
        if (t === 1 && !this.reduced) this.machine.changeTo('edge');
        return;
      case 'alignChair':
        this.yaw = this.entryYaw + angleDifference(this.entryYaw, inward) * blend;
        if (t === 1) this.machine.changeTo('climb');
        return;
      case 'climb':
      case 'dismount': {
        // Traverse the same clear arc in either direction. Rise early on
        // ascent, so the feet clear the cushion lip before crossing it.
        const flight = this.action === 'climb' ? 1 - t : t;
        along = edge + (1 - edge) * ease(flight);
        height = seat.edgeHeight * (1 - ease(unit((flight - 0.28) / 0.72))) +
          0.21 * Math.sin(Math.PI * flight) ** 2;
        next = this.action === 'climb' ? 'settle' : 'land';
        break;
      }
      case 'settle':
      case 'edge': {
        const settling = this.action === 'settle';
        along = edge * (settling ? 1 - blend : blend);
        height = seat.height + (seat.edgeHeight - seat.height) * along / edge;
        if (settling) this.yaw = this.entryYaw + angleDifference(this.entryYaw, seat.yaw) * blend;
        this.distance = this.entryDistance + edge * 1.75 * blend;
        this.speed = edge * 1.75 * 6 * t * (1-t) / this.duration;
        next = settling ? 'perch' : 'dismount';
        break;
      }
      case 'land':
        if (t === 1) {
          this.chairCooldown = between(26, 48);
          this.machine.changeTo(this.reduced ? 'sit' : 'wander');
        }
        return;
      default: return;
    }
    this.position.set(seat.x + (end.x - seat.x) * along, height, seat.z + (end.z - seat.z) * along);
    if (t === 1) this.machine.changeTo(next);
  }

  tick(dt: number, night: boolean, reduced: boolean, near: boolean) {
    if (dt <= 0) return;
    this.night = night;
    this.reduced = reduced;
    this.near = near;
    if (this.chair && chairMotion(this.action)) {
      this.elapsed += dt;
      this.greetedFor = Math.max(0, this.greetedFor - dt);
      this.greeting = this.greetedFor > 0;
      this.animateChair(dt);
      return;
    }
    this.chairCooldown -= dt;
    if (reduced && walking(this.action)) this.machine.changeTo('sit');
    this.elapsed += dt;
    this.greetedFor = Math.max(0, this.greetedFor - dt);
    this.greeting = this.greetedFor > 0;
    this.cursorCooldown -= dt;
    this.wakingGrace -= dt;
    const n = this.needs;
    const moving = walking(this.action), asleep = this.action === 'sleep', seated = this.action === 'sit';
    n.energy = unit(n.energy + dt * (asleep ? 0.041 : seated ? 0.005 : moving ? -0.0075 : -0.0032));
    n.tiredness = unit(n.tiredness + dt * (asleep ? -0.049 : seated ? -0.002 : (moving ? 0.008 : 0.0038) + (night ? 0.006 : 0)));
    n.curiosity = unit(n.curiosity + dt * (this.action === 'explore' ? -0.055 : moving ? -0.023 : 0.015));
    n.happiness = unit(n.happiness + dt * (this.action === 'flap' || this.action === 'jump' ? 0.085 : near ? 0.03 : -0.004));
    n.attention = unit(n.attention + dt * (near ? 0.5 : this.cursor ? 0.04 : -0.09));
    if (moving) this.walk(dt);
    else if (!asleep && !reduced) {
      // Face the visitor again when pausing to observe the room.
      this.turnToward(0, dt, true);
    }
    this.thinkIn -= dt;
    if (this.thinkIn <= 0 || (this.action === 'jump' && this.elapsed >= this.duration)) {
      this.thinkIn = 0.22;
      this.machine.update();
    }
  }
}
