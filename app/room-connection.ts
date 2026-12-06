import type * as Three from 'three';

export type RoomExtension = { boundaryX: number; bathroomWidth: number };

export function roomExtension(mobile: boolean, aspect: number): RoomExtension {
  // Meet the original hardwood slab at its right edge, including the
  // extra width the existing backdrop needs on ultrawide displays.
  return {
    boundaryX: Math.max(mobile ? 7 : 12, (14 * aspect + 3) / 2),
    bathroomWidth: mobile ? 7.6 : 10.6,
  };
}

export function addBathroomDoorway(
  THREE: typeof Three, world: Three.Group, floor: number,
  plaster: Three.MeshStandardMaterial, casing: Three.MeshStandardMaterial,
) {
  const doorway = new THREE.Group();
  doorway.name = 'Bathroom doorway';
  world.add(doorway);

  function solid(y: number, z: number, size: [number, number, number], finish: Three.Material) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), finish);
    mesh.position.set(0, floor + y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    doorway.add(mesh);
  }

  const wallHeight = 5.52;
  const clearHeight = 3.18;
  const back = -1.325, openingBack = 1.35, openingFront = 3.85, front = 4.12;
  const center = (openingBack + openingFront) / 2;
  solid(wallHeight / 2, (back + openingBack) / 2, [0.24, wallHeight, openingBack - back], plaster);
  solid(wallHeight / 2, (openingFront + front) / 2, [0.24, wallHeight, front - openingFront], plaster);
  solid((clearHeight + wallHeight) / 2, center,
    [0.24, wallHeight - clearHeight, openingFront - openingBack], plaster);

  // The fixed jambs and lintel frame an open passage. Both finished floors
  // meet a nearly flush threshold, so there is no door or step in the route.
  for (const z of [openingBack - 0.045, openingFront + 0.045]) {
    solid(clearHeight / 2, z, [0.32, clearHeight, 0.13], casing);
  }
  solid(clearHeight, center, [0.32, 0.13, openingFront - openingBack + 0.20], casing);
  solid(0.001, center, [0.32, 0.002, openingFront - openingBack], casing);
  return doorway;
}
