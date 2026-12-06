import type * as Three from 'three';

type ThreeModule = typeof Three;

export const RUG_PILE_HEIGHT = 0.012;
const rugAngle = 0.022;
const desktopRug = { x: 0.65, z: 3.1, width: 6.6, depth: 3.47 };
const portraitRug = { x: -1.43, z: 2.99, width: 5.1, depth: 3.15 };

export function rugLift(x: number, z: number, mobile: boolean) {
  const rug = mobile ? portraitRug : desktopRug;
  const dx = x - rug.x, dz = z - rug.z;
  const across = Math.cos(rugAngle) * dx - Math.sin(rugAngle) * dz;
  const along = Math.sin(rugAngle) * dx + Math.cos(rugAngle) * dz;
  const edge = Math.min(rug.width / 2 - Math.abs(across), rug.depth / 2 - Math.abs(along));
  // Blend up just before the binding, leaving the navigation plane and gait intact.
  const blend = Math.max(0, Math.min(1, (edge + 0.045) / 0.045));
  return RUG_PILE_HEIGHT * blend * blend * (3 - 2 * blend);
}

export function mapWalnutFloor(floor: Three.Mesh<Three.BoxGeometry>) {
  const { position, normal, uv } = floor.geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) * floor.scale.x + floor.position.x;
    const y = position.getY(i);
    const z = position.getZ(i) + floor.position.z;
    // One tile spans 12.8 by 5.12 room units. Keep board widths and joints
    // fixed in room space as the backdrop extends for wider viewports.
    if (Math.abs(normal.getY(i)) > 0.5) uv.setXY(i, x / 12.8, z / 5.12);
    else if (Math.abs(normal.getX(i)) > 0.5) uv.setXY(i, z / 12.8, y / 5.12);
    else uv.setXY(i, x / 12.8, y / 5.12);
  }
  uv.needsUpdate = true;
}

export function addVintageRug(
  THREE: ThreeModule, world: Three.Group, mobile: boolean, floorTop: number, finish: Three.MeshStandardMaterial,
) {
  const { x, z, width, depth } = mobile ? portraitRug : desktopRug;
  const rug = new THREE.Group();
  rug.name = 'Vintage Heriz rug';
  rug.position.set(x, floorTop, z);
  rug.rotation.y = rugAngle;
  world.add(rug);

  const pile = new THREE.BoxGeometry(width, RUG_PILE_HEIGHT, depth);
  const { position, uv } = pile.attributes;
  for (let i = 0; i < position.count; i++) {
    // Carry the binding colors over the short vertical edges.
    uv.setXY(i, 0.5 + position.getX(i) / width, 0.5 - position.getZ(i) / depth);
  }
  const textile = new THREE.Mesh(pile, finish);
  textile.position.y = RUG_PILE_HEIGHT / 2;
  textile.receiveShadow = true;
  textile.raycast = () => {};
  rug.add(textile);

  // A feathered contact shadow stays close to the binding in all light modes
  // without adding another caster to the room's shadow passes.
  const padding = 0.16;
  const shadowWidth = width + 2 * padding;
  const shadowDepth = depth + 2 * padding;
  const columns = 128, rows = 64;
  const pixels = new Uint8Array(columns * rows * 4);
  pixels.fill(255);
  for (let y = 0; y < rows; y++) {
    const z = Math.abs(((y + 0.5) / rows - 0.5) * shadowDepth) - depth / 2;
    for (let x = 0; x < columns; x++) {
      const across = Math.abs(((x + 0.5) / columns - 0.5) * shadowWidth) - width / 2;
      const distance = Math.hypot(Math.max(0, across), Math.max(0, z));
      const feather = Math.max(0, 1 - distance / padding);
      pixels[(y * columns + x) * 4 + 3] = Math.round(255 * feather ** 2);
    }
  }
  const map = new THREE.DataTexture(pixels, columns, rows);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(shadowWidth, shadowDepth),
    new THREE.MeshBasicMaterial({
      color: '#25180f', map, opacity: 0.38, transparent: true, depthWrite: false, toneMapped: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.001;
  shadow.raycast = () => {};
  rug.add(shadow);
}
