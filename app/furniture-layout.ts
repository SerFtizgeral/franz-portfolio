import type { Group, Mesh, MeshStandardMaterial } from 'three';

// Both placements use the back edge, so the measured depth determines how
// far the seat projects into the room. Bounds include turning flippers.
export function furnitureFootprint(mobile: boolean) {
  return mobile ? [{ left: -5.45, right: -1.49, front: 1.95 }, { left: -6.1, right: -3.94, front: 0.68 }]
    : [{ left: -4.29, right: -0.31, front: 1.95 }, { left: -1.80, right: 0.44, front: 0.64 }];
}

export function arrangeFurniture(THREE: typeof import('three'), group: Group, mobile: boolean, floor: number) {
  const bounds = new THREE.Box3();
  function place(name: string, x: number, height: number, yaw: number, back: number) {
    const piece = group.getObjectByName(name) as Mesh;
    piece.geometry.computeBoundingBox();
    const local = piece.geometry.boundingBox!;
    piece.scale.setScalar(height / (local.max.y - local.min.y));
    piece.rotation.y = yaw;
    piece.position.set(0, 0, 0);
    bounds.setFromObject(piece, true);
    piece.position.set(x - (bounds.min.x + bounds.max.x) / 2, floor - bounds.min.y, back - bounds.min.z);
    piece.castShadow = piece.receiveShadow = true;
  }
  const seat = group.getObjectByName('Seat') as Mesh;
  seat.visible = true;
  place('Seat', mobile ? -3.48 : -2.30, 1.22, 0.16, -0.83);
  place('StandingPiece', mobile ? -5.02 : -0.68, mobile ? 1.52 : 1.84, 0.10, -0.80);
  const finish = seat.material as MeshStandardMaterial;
  finish.color.set('#eee3d5');
  finish.roughness = 0.94;
  finish.metalness = 0.28;
  finish.normalScale.setScalar(0.65);
}

export function fitFloorLampLight(THREE: typeof import('three'), furniture: Group) {
  const lamp = furniture.getObjectByName('StandingPiece') as Mesh;
  const geometry = lamp.geometry;
  const finish = lamp.material as MeshStandardMaterial;
  const shade = finish.clone();
  shade.emissiveMap = finish.map;
  shade.emissive.set('#ffddac');
  shade.emissiveIntensity = 0;

  // The supplied mesh shares one atlas with the chair. Isolate the fabric
  // triangles above the shade rim so the stem and chair keep their finish.
  const index = geometry.index!;
  const vertices = geometry.attributes.position;
  const body: number[] = [], cloth: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    const part = Math.min(vertices.getY(a), vertices.getY(b), vertices.getY(c)) > 0.37 ? cloth : body;
    part.push(a,b,c);
  }
  geometry.setIndex([...body,...cloth]);
  geometry.clearGroups();
  geometry.addGroup(0,body.length,0);
  geometry.addGroup(body.length,cloth.length,1);
  lamp.material = [finish,shade];

  const down = new THREE.SpotLight('#ffdbab', 0, 6, 1.05, 0.85, 2);
  down.position.set(0,0.49,0.015);
  down.target.position.set(0,-0.65,0.12);
  down.castShadow = true;
  down.shadow.mapSize.set(512,512);
  down.shadow.camera.near = 0.06;
  down.shadow.bias = -0.0005;
  down.shadow.normalBias = 0.012;
  const spill = new THREE.PointLight('#ffdbab',0,6,2);
  spill.position.copy(down.position);
  lamp.add(down,down.target,spill);
  return { lamp, shade, down, spill };
}
