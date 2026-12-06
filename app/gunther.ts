import type { Group, Mesh, MeshStandardMaterial } from 'three';
import type { GuntherBrain } from './gunther-ai';

// Each disconnected foot receives translation
// and rotation morphs so its sole can remain planted while the body turns.
function rigFeet(THREE: typeof import('three'), feet: Mesh) {
  const geometry = feet.geometry;
  const vertices = geometry.attributes.position;
  const centers = [new THREE.Vector3(), new THREE.Vector3()];
  const counts = [0, 0];
  for (let i = 0; i < vertices.count; i++) {
    const side = vertices.getX(i) < 0 ? 0 : 1;
    centers[side].add(new THREE.Vector3(vertices.getX(i), vertices.getY(i), vertices.getZ(i)));
    counts[side]++;
  }
  centers.forEach((center, side) => center.multiplyScalar(1 / Math.max(1, counts[side])));
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = Array.from({ length: 10 }, (_, index) => {
    const offsets = new Float32Array(vertices.count * 3);
    const side = Math.floor(index / 5), kind = index % 5;
    for (let i = 0; i < vertices.count; i++) {
      if ((vertices.getX(i) < 0 ? 0 : 1) !== side) continue;
      const x = vertices.getX(i) - centers[side].x, z = vertices.getZ(i) - centers[side].z;
      if (kind < 3) offsets[i * 3 + kind] = 1;
      else if (kind === 3) { offsets[i * 3] = z; offsets[i * 3 + 2] = -x; }
      else { offsets[i * 3] = x; offsets[i * 3 + 2] = z; }
    }
    return new THREE.BufferAttribute(offsets, 3);
  });
  feet.updateMorphTargets();
  const weights = feet.morphTargetInfluences!;
  const anchors = centers.map(() => new THREE.Vector3());
  const starts = centers.map(() => new THREE.Vector3());
  const angle = [0, 0], startAngle = [0, 0];
  const target = new THREE.Vector3(), local = new THREE.Vector3();
  let lastYaw = 0, lastDistance = 0, phase = 0, initialized = false;
  return (yaw: number, distance: number, enabled: boolean, dt: number, travel: boolean) => {
    feet.updateWorldMatrix(true, false);
    if (!enabled) {
      weights.fill(0); initialized = false; return 0;
    }
    if (!initialized) {
      centers.forEach((center, side) => { anchors[side].copy(center); feet.localToWorld(anchors[side]); angle[side] = yaw; starts[side].copy(anchors[side]); startAngle[side] = yaw; });
      lastYaw = yaw; lastDistance = distance; initialized = true;
    }
    const rotation = Math.atan2(Math.sin(yaw - lastYaw), Math.cos(yaw - lastYaw));
    const movement = Math.abs(distance - lastDistance);
    lastYaw = yaw; lastDistance = distance;
    const previous = Math.floor(phase);
    const activity = movement / (travel ? 0.34 : 0.225) + Math.abs(rotation) / 0.30;
    phase += activity > 0.00001 ? activity : (phase % 1 > 0.001 ? Math.min(dt * 2.5, 1 - phase % 1) : 0);
    const current = Math.floor(phase), side = current % 2;
    if (current !== previous) {
      starts[side].copy(anchors[side]); startAngle[side] = angle[side];
    }
    const t = phase - current;
    if (activity > 0.000001 || t > 0.001) {
      target.copy(centers[side]); feet.localToWorld(target);
      // Set the swinging foot a little ahead of the center at a brisk pace.
      // Once planted the opposite foot stays fixed in world space.
      if (travel) {
        const reach = Math.min(0.15, movement / Math.max(0.001, dt) * 0.10);
        target.x += Math.sin(yaw) * reach;
        target.z += Math.cos(yaw) * reach;
      }
      const blend = t * t * (3 - 2 * t);
      anchors[side].lerpVectors(starts[side], target, blend);
      angle[side] = startAngle[side] + Math.atan2(Math.sin(yaw - startAngle[side]), Math.cos(yaw - startAngle[side])) * blend;
    }
    for (let i = 0; i < 2; i++) {
      local.copy(anchors[i]); feet.worldToLocal(local); local.sub(centers[i]);
      const turn = angle[i] - yaw;
      weights[i * 5] = local.x;
      weights[i * 5 + 1] = local.y + (i === side ? Math.sin(Math.PI * t) * 0.07 / feet.getWorldScale(target).y : 0);
      weights[i * 5 + 2] = local.z;
      weights[i * 5 + 3] = Math.sin(turn);
      weights[i * 5 + 4] = Math.cos(turn) - 1;
    }
    return phase * Math.PI;
  };
}

export function createGunther(THREE: typeof import('three'), model: Group) {
  const root = new THREE.Group();
  root.name = 'GuntherPet';
  root.userData.preserveImportedAsset = true;
  root.add(model);
  const chest = model.getObjectByName('Chest')!;
  const chestHeight = chest.position.y;
  const head = model.getObjectByName('Head')!;
  const eyes = ['EyeLeft', 'EyeRight'].map(name => {
    const eye = model.getObjectByName(name)!;
    return { eye, height: eye.scale.y };
  });
  const feet = rigFeet(THREE, model.getObjectByName('Feet') as Mesh);
  const belly = model.getObjectByName('Belly') as Mesh;
  const wings = belly.morphTargetInfluences!;
  const plumage = belly.material as MeshStandardMaterial;
  plumage.emissive.set('#e9a25d');
  plumage.emissiveIntensity = 0;
  let time = 0, blinkAt = 2.3, blinkCount = 0;
  let seat = 0, sleepy = 0, gait = 0, attention = 0, turnLean = 0;

  function update(dt: number, reduced: boolean, near: boolean, gazeX: number, gazeY: number, brain: GuntherBrain, hasPointer: boolean) {
    const damp = (from: number, to: number, rate: number) => THREE.MathUtils.damp(from, to, rate, dt);
    const action = brain.action;
    const travelling = action === 'travel';
    const gaitEnabled = !reduced || brain.targetRoom !== null;
    time += dt;
    const t = reduced ? 0 : time;
    const watching = !reduced && hasPointer && action === 'look' && brain.needs.attention > 0.28;
    attention = damp(attention, near || watching ? 1 : 0, 7);
    const happy = brain.greeting;
    plumage.emissiveIntensity = damp(plumage.emissiveIntensity, (near ? 0.17 : 0) + (happy ? 0.16 : 0), 9);
    const phaseTime = Math.min(1, brain.elapsed / Math.max(0.001, brain.duration));
    const settling = action === 'settle' && phaseTime > 0.45;
    seat = action === 'perch' ? 1 : damp(seat, action === 'sit' || action === 'sleep' || settling ? 1 : 0, 5.5);
    sleepy = damp(sleepy, action === 'sleep' ? 1 : 0, 3.6);
    gait = damp(gait, gaitEnabled ? Math.min(1, brain.speed / 0.32) : 0, 11);

    const progress = reduced ? 1 : Math.min(1, brain.elapsed / Math.max(0.001, brain.duration));
    const jump = action === 'jump' ? progress : 1;
    const air = THREE.MathUtils.clamp((jump - 0.16) / 0.60, 0, 1);
    const arc = 4 * air * (1 - air);
    const jumpCrouch = jump < 0.16 ? Math.sin(Math.PI * jump / 0.16) :
      Math.sin(Math.PI * THREE.MathUtils.clamp((jump - 0.76) / 0.24, 0, 1)) * 0.65;
    const preparation = action === 'edge' || action === 'alignChair' ? Math.max(0, (phaseTime - 0.62) / 0.38) : 0;
    const airborne = action === 'climb' || action === 'dismount';
    const impact = action === 'land' || action === 'settle' ? Math.sin(Math.PI * Math.min(1, brain.elapsed / 0.36)) : 0;
    const crouch = jumpCrouch + (reduced ? 0 : preparation * 0.85 + impact * 0.95 +
      (airborne ? 0.85 * Math.max(0, 1 - phaseTime * 5) : 0));
    const balance = airborne && !reduced ? Math.sin(Math.PI * phaseTime) : 0;
    const stretch = action === 'stretch' ? Math.sin(Math.PI * progress) ** 2 : 0;
    const breath = Math.sin(t * (2.25 - sleepy * 0.85));
    root.position.y = 0.27 * arc;
    root.rotation.y = brain.yaw;
    const grounded = gaitEnabled && ['idle', 'look', 'flap', 'wander', 'explore', 'approach', 'findBed', 'returnChair', 'travel'].includes(action);
    const footPhase = feet(brain.yaw, brain.distance, grounded, dt, travelling);
    const phase = travelling ? footPhase : brain.distance / 0.45 * Math.PI * 2;
    const weightShift = Math.sin(footPhase);
    chest.position.y = chestHeight + (travelling ? Math.sin(phase) ** 2 * gait * 0.022 : 0);
    chest.scale.set(1 - breath * 0.006 + crouch * 0.038 + seat * 0.055,
      1 + breath * 0.014 - crouch * 0.083 - seat * 0.23 + stretch * 0.10,
      1 - breath * 0.005 + seat * 0.055);
    turnLean = damp(turnLean, gaitEnabled ? -THREE.MathUtils.clamp(brain.angularVelocity, -1.5, 1.5) * (0.035 + gait * 0.025) : 0, 5);
    chest.rotation.z = Math.sin(t * 1.04) * 0.019 * (1 - sleepy) + gait * Math.cos(phase) * 0.095 + turnLean + weightShift * Math.min(1, Math.abs(brain.angularVelocity)) * 0.035;
    const scan = !reduced && action === 'look' ? Math.sin(brain.elapsed * 1.5) : 0;
    const curious = reduced ? 0 : Math.pow(Math.max(0, Math.sin(t * 0.69)), 5);
    head.rotation.z = damp(head.rotation.z, curious * 0.085 + attention * 0.11 + sleepy * 0.20 + gait * Math.cos(phase) * -0.05, 7);
    head.rotation.y = damp(head.rotation.y, (attention * gazeX * 0.44 + scan * (1 - attention) * 0.46) * (1 - sleepy), 7);
    head.rotation.x = damp(head.rotation.x, -attention * gazeY * 0.2 + sleepy * 0.29 - stretch * 0.23 + arc * 0.12, 7);
    if (time > blinkAt + 0.21) {
      blinkAt = time + (++blinkCount % 4 === 0 ? 0.20 : 2.8 + Math.random() * 2.3);
    }
    const blink = reduced ? 0 : Math.sin(Math.PI * THREE.MathUtils.clamp((time - blinkAt) / 0.21, 0, 1));
    for (const { eye, height } of eyes) eye.scale.y = height * (1 - 0.96 * Math.max(blink, sleepy) - 0.10 * arc * (1 - blink));
    const flutter = action === 'flap' && !reduced ? 0.78 * Math.sin(Math.PI * progress) * (0.5 + 0.5 * Math.sin(t * 15)) : 0;
    const flap = Math.max(balance * 0.72, flutter, stretch * 0.82, arc * (0.44 + 0.55 * Math.sin(air * Math.PI * 2) ** 2));
    const wingBalance = travelling ? Math.sin(phase) * gait * 0.048 : 0;
    wings[0] = damp(wings[0], flap + gait * 0.12 + wingBalance, 18);
    wings[1] = damp(wings[1], Math.max(flap, near && !reduced ? attention * 0.32 : 0) + gait * 0.12 - wingBalance, 18);
    return happy;
  }
  return { root, update };
}
