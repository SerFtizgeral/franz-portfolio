import type * as Three from 'three';

type ThreeModule = typeof Three;
type Point = [number, number, number];
type Timber = [center: Point, size: Point];

// All coordinates are relative to the opening, with positive Z inside the room.
export function createStudioWindow(
  THREE: ThreeModule, width: number, height: number, outdoor: Three.Texture, woodGrain: Three.Texture,
) {
  const root = new THREE.Group();
  root.name = 'Walnut casement window';
  const walnut = new THREE.MeshStandardMaterial({ color: '#966649', map: woodGrain, roughness: 0.78 });
  const brass = new THREE.MeshStandardMaterial({ color: '#a28352', metalness: 0.46, roughness: 0.45 });
  const linen = new THREE.MeshStandardMaterial({
    color: '#b5a98d', vertexColors: true, side: THREE.DoubleSide, roughness: 1,
  });
  const glazing = new THREE.MeshStandardMaterial({
    color: '#bfd6da', transparent: true, opacity: 0.14, depthWrite: false,
    side: THREE.DoubleSide, roughness: 0.19,
  });

  // Batch the repeated joinery by finish. Long members follow the wood grain.
  function addTimber(parent: Three.Group, material: Three.Material, pieces: Timber[], castShadow = true) {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, pieces.length);
    const transform = new THREE.Object3D();
    pieces.forEach(([position, [x, y, z]], index) => {
      const upright = y > x;
      transform.position.set(...position);
      transform.rotation.z = upright ? Math.PI / 2 : 0;
      transform.scale.set(upright ? y : x, upright ? x : y, z);
      transform.updateMatrix();
      mesh.setMatrixAt(index, transform.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = castShadow;
    parent.add(mesh);
    return mesh;
  }

  const halfWidth = width / 2;
  const halfHeight = height / 2;
  const jamb = 0.102;
  const casing = 0.109;
  addTimber(root, walnut, [
    [[-halfWidth + jamb / 2, 0, -0.20], [jamb, height, 0.43]],
    [[halfWidth - jamb / 2, 0, -0.20], [jamb, height, 0.43]],
    [[0, halfHeight - jamb / 2, -0.20], [width - 2 * jamb, jamb, 0.43]],
    [[0, -halfHeight + jamb / 2, -0.20], [width - 2 * jamb, jamb, 0.43]],
    [[-halfWidth + 0.015, 0, 0.026], [casing, height, 0.074]],
    [[halfWidth - 0.015, 0, 0.026], [casing, height, 0.074]],
    [[0, halfHeight, 0.026], [width + 0.079, casing, 0.074]],
    [[0, -halfHeight, -0.043], [width + 0.24, 0.079, 0.51]],
    [[0, -halfHeight - 0.071, 0.021], [width + 0.107, 0.072, 0.057]],
  ]);

  const gap = 0.013;
  const leafWidth = (width - 2 * jamb - 3 * gap) / 2;
  const leafHeight = height - 2 * jamb - 2 * gap;
  const rail = 0.062;
  const pivotX = halfWidth - jamb - gap;
  const leaves = [-1, 1].map((side) => {
    const leaf = new THREE.Group();
    leaf.name = side < 0 ? 'Left casement' : 'Right casement';
    leaf.position.set(side * pivotX, 0, 0.05);
    root.add(leaf);
    const center = -side * leafWidth / 2;
    const closingEdge = -side * (leafWidth - rail / 2);

    addTimber(leaf, walnut, [
      [[-side * rail / 2, 0, 0.014], [rail, leafHeight, 0.069]],
      [[closingEdge, 0, 0.014], [rail, leafHeight, 0.069]],
      [[center, (leafHeight - rail) / 2, 0.014], [leafWidth - 2 * rail, rail, 0.069]],
      [[center, -(leafHeight - rail) / 2, 0.014], [leafWidth - 2 * rail, rail, 0.069]],
      [[center, 0, 0.014], [leafWidth - 2 * rail, 0.042, 0.049]],
    ]);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(leafWidth - 2 * rail + 0.012, leafHeight - 2 * rail + 0.012), glazing);
    glass.position.set(center, 0, 0.008);
    leaf.add(glass);

    const handleY = -0.28 * leafHeight;
    const handle = new THREE.Object3D();
    handle.position.set(closingEdge, handleY + 0.025, 0.104);
    leaf.add(handle);
    const hardware: Timber[] = [
      [[0, 0.36 * leafHeight, 0.037], [0.033, 0.122, 0.044]],
      [[0, -0.36 * leafHeight, 0.037], [0.033, 0.122, 0.044]],
    ];
    if (side < 0) {
      hardware.push(
        [[closingEdge, handleY, 0.055], [0.042, 0.12, 0.018]],
        [[closingEdge, handleY + 0.009, 0.076], [0.027, 0.032, 0.054]],
        [[closingEdge, handleY - 0.018, 0.1], [0.023, 0.078, 0.022]],
      );
    }
    addTimber(leaf, brass, hardware);
    return { leaf, handle, side };
  });

  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, width + 0.4, 10), brass);
  rod.position.set(0, halfHeight + 0.156, 0.235);
  rod.rotation.z = Math.PI / 2;
  root.add(rod);
  addTimber(root, brass, [
    [[-halfWidth - 0.198, halfHeight + 0.156, 0.235], [0.049, 0.047, 0.048]],
    [[halfWidth + 0.198, halfHeight + 0.156, 0.235], [0.049, 0.047, 0.048]],
  ]);

  const curtains = [-1, 1].map((side) => {
    const geometry = new THREE.PlaneGeometry(1, 1, 20, 14);
    (geometry.attributes.position as Three.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    (geometry.attributes.normal as Three.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    const uv = geometry.attributes.uv;
    const colors = new Float32Array(uv.count * 3);
    for (let i = 0; i < uv.count; i++) {
      const fiber = 0.95 + 0.06 * Math.cos(uv.getX(i) * Math.PI * 7.4) + 0.025 * Math.cos(uv.getY(i) * 9 + side);
      colors.fill(fiber, i * 3, i * 3 + 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const cloth = new THREE.Mesh(geometry, linen);
    cloth.castShadow = cloth.receiveShadow = true;
    cloth.frustumCulled = false;
    root.add(cloth);
    return { cloth, side };
  });

  function updateCurtains(amount: number, seconds: number) {
    for (const { cloth, side } of curtains) {
      const { position, uv } = cloth.geometry.attributes;
      for (let i = 0; i < position.count; i++) {
        const u = uv.getX(i);
        const drop = 1 - uv.getY(i);
        const gather = 0.148 + drop * 0.101 - 0.045 * Math.sin(drop * Math.PI);
        const fold = Math.cos(u * Math.PI * 7.4 + drop * 0.34);
        const breeze = amount * drop ** 1.5 * Math.sin(seconds * 1.9 + side + u * 1.35 - drop * 2.2);
        const x = side * (halfWidth + 0.195 - u * gather) + breeze * 0.025;
        const y = halfHeight + 0.145 - drop * (height + 0.225) + fold * drop ** 7 * 0.019;
        const z = 0.261 + fold * (0.026 + drop * 0.014) + breeze * 0.061;
        position.setXYZ(i, x, y, z);
      }
      position.needsUpdate = true;
      cloth.geometry.computeVertexNormals();
    }
  }

  // The fixed image sits beyond the reveal. A closer exterior rail gives the
  // view real parallax as the camera pans or the viewer opens the casements.
  const outside = new THREE.MeshBasicMaterial({ map: outdoor, color: '#f0e8d6', fog: false });
  const backdropHeight = height * 1.4 + 0.4;
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(backdropHeight, backdropHeight), outside);
  backdrop.position.set(-0.49, 0.12, -2.6);
  root.add(backdrop);
  const exteriorFinish = new THREE.MeshBasicMaterial({ color: '#655348', fog: false });
  addTimber(root, exteriorFinish, [
    [[0, -halfHeight + 0.18, -0.91], [width + 0.67, 0.052, 0.076]],
    [[-width * 0.28, -halfHeight - 0.04, -0.91], [0.044, 0.42, 0.044]],
    [[width * 0.28, -halfHeight - 0.04, -0.91], [0.044, 0.42, 0.044]],
  ], false);

  updateCurtains(0, 0);
  for (const { cloth } of curtains) {
    cloth.geometry.computeBoundingSphere();
    cloth.geometry.boundingSphere!.radius += 0.09;
  }
  let curtainsMoving = false;
  return {
    root,
    handle: leaves[0].handle,
    setPose(openAmount: number, seconds: number, reduced: boolean) {
      for (const { leaf, side } of leaves) leaf.rotation.y = side * openAmount * (64 * Math.PI / 180);
      const breeze = reduced ? 0 : openAmount;
      if (breeze > 0.001 || curtainsMoving) updateCurtains(breeze, seconds);
      curtainsMoving = breeze > 0.001;
    },
    setDaylight(color: Three.Color, brightness: number) {
      outside.color.copy(color).multiplyScalar(brightness);
      exteriorFinish.color.set('#756253').multiply(color).multiplyScalar(brightness);
    },
    dispose() {
      root.removeFromParent();
      const materials = new Set<Three.Material>();
      root.traverse((object) => {
        const mesh = object as Three.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        const instanced = mesh as Three.InstancedMesh;
        if (instanced.isInstancedMesh) instanced.dispose();
        if (!Array.isArray(mesh.material)) materials.add(mesh.material);
      });
      materials.forEach((material) => material.dispose());
    },
  };
}
