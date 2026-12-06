import type * as Three from 'three';
import type { LightingMode } from './office-themes';
import { createWoodGrain, mapPlaster, mapWoodGrain } from './room-surfaces';

type ThreeModule = typeof Three;
type Point = [number, number, number];
type Profile = [y: number, radiusX: number, radiusZ: number];
const matZ = 2.36, matDepth = 0.95, matPile = 0.012;
const vanityPosition = 0.59;
const bathMatWidth = (mobile: boolean) => mobile ? 1.65 : 2;

export function bathMatLift(x: number, z: number, width: number, mobile: boolean) {
  const across = bathMatWidth(mobile) / 2 - Math.abs(x - width * vanityPosition);
  const along = matDepth / 2 - Math.abs(z - matZ);
  const blend = Math.max(0, Math.min(1, (Math.min(across, along) + 0.045) / 0.045));
  return matPile * blend * blend * (3 - 2 * blend);
}

function paintedTexture(
  THREE: ThreeModule, size: number, paint: (context: CanvasRenderingContext2D, size: number) => void,
) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  paint(canvas.getContext('2d')!, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function tileTexture(THREE: ThreeModule, palette: string[], grout: string, floor = false) {
  const texture = paintedTexture(THREE, 256, (ctx, size) => {
    const count = 4;
    const tile = size / count;
    ctx.fillStyle = grout;
    ctx.fillRect(0, 0, size, size);
    for (let row = 0; row < count; row++) {
      for (let column = 0; column < count; column++) {
        const x = column * tile, y = row * tile;
        ctx.fillStyle = palette[(column * 3 + row * 5 + column * row) % palette.length];
        ctx.fillRect(x + 1.5, y + 1.5, tile - 3, tile - 3);
        ctx.fillStyle = '#ffffff39';
        ctx.fillRect(x + 2, y + 2, tile - 4, 1.1);
        ctx.fillRect(x + 2, y + 3, 1.1, tile - 5);
        ctx.fillStyle = '#312a2133';
        ctx.fillRect(x + 3, y + tile - 3, tile - 5, 1.2);
        ctx.fillRect(x + tile - 3, y + 4, 1.1, tile - 6);
        if (floor && (column + row) % 2 === 0) {
          ctx.fillStyle = '#65756860';
          ctx.beginPath();
          ctx.moveTo(x + 32, y + 15); ctx.lineTo(x + 39, y + 25);
          ctx.lineTo(x + 49, y + 32); ctx.lineTo(x + 39, y + 39);
          ctx.lineTo(x + 32, y + 49); ctx.lineTo(x + 25, y + 39);
          ctx.lineTo(x + 15, y + 32); ctx.lineTo(x + 25, y + 25);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#f3ead27a';
          ctx.fillRect(x + 29, y + 29, 6, 6);
        }
      }
    }
    // Speckled glaze is deliberately low contrast so it holds up under the daylight.
    let state = 1357;
    for (let dot = 0; dot < 4200; dot++) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      ctx.fillStyle = state & 1 ? '#ffffff25' : '#42372920';
      ctx.fillRect((state >>> 24) & 255, (state >>> 14) & 255, 1, 1);
    }
  });
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

// Loft the outer body and the inner bowl as a continuous ceramic surface.
function ceramicBowl(THREE: ThreeModule, rings: Profile[], squareness: number) {
  const segments = 44;
  const positions: number[] = [];
  const faces: number[] = [];
  for (const [y, radiusX, radiusZ] of rings) {
    for (let j = 0; j < segments; j++) {
      const theta = Math.PI * 2 * j / segments;
      const x = Math.cos(theta), z = Math.sin(theta);
      positions.push(radiusX * Math.sign(x) * Math.abs(x) ** squareness, y,
        radiusZ * Math.sign(z) * Math.abs(z) ** squareness);
    }
  }
  for (let row = 0; row < rings.length - 1; row++) {
    for (let j = 0; j < segments; j++) {
      const a = row * segments + j;
      const b = row * segments + (j + 1) % segments;
      faces.push(a, a + segments, b, b, a + segments, b + segments);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  return geometry;
}

export function createBathroom(THREE: ThreeModule, width: number, floorTop: number, mobile: boolean) {
  const root = new THREE.Group();
  root.name = 'Bathroom';
  const geometry = new Set<Three.BufferGeometry>();
  const materials = new Set<Three.Material>();
  const textures = new Set<Three.Texture>();
  function material<T extends Three.Material>(finish: T) { materials.add(finish); return finish; }
  function texture<T extends Three.Texture>(map: T) { textures.add(map); return map; }
  function standard(color: string, roughness = 0.83, metalness = 0) {
    return material(new THREE.MeshStandardMaterial({ color, roughness, metalness }));
  }
  function mount(surface: Three.BufferGeometry, finish: Three.Material, point: Point, shadow = true) {
    geometry.add(surface);
    const mesh = new THREE.Mesh(surface, finish);
    mesh.position.set(point[0], point[1] + floorTop, point[2]);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  }
  function box(point: Point, size: Point, finish: Three.Material, shadow = true) {
    const surface = new THREE.BoxGeometry(...size);
    if (finish === walnut || finish === panel) mapWoodGrain(surface, size[1] > size[0]);
    const mesh = mount(surface, finish, point, shadow);
    if (finish === plaster) mapPlaster(mesh, wallFront);
    return mesh;
  }
  const sphere = new THREE.SphereGeometry(1, 14, 9);
  const roundedDetails: Three.Mesh[] = [];
  function oval(point: Point, size: Point, finish: Three.Material, shadow = true) {
    const mesh = mount(sphere, finish, point, shadow);
    mesh.scale.set(...size);
    roundedDetails.push(mesh);
    return mesh;
  }
  function curve(points: Point[], radius: number, finish: Three.Material) {
    const path = new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)));
    return mount(new THREE.TubeGeometry(path, 15, radius, 7), finish, [0, 0, 0]);
  }
  function bevelBox(point: Point, size: Point, finish: Three.Material, bevel: number) {
    const [x, y, z] = size;
    const outline = new THREE.Shape();
    const hx = x / 2 - bevel, hy = y / 2 - bevel;
    outline.moveTo(-hx, -hy); outline.lineTo(hx, -hy);
    outline.lineTo(hx, hy); outline.lineTo(-hx, hy); outline.closePath();
    const surface = new THREE.ExtrudeGeometry(outline, {
      depth: z - 2 * bevel, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, steps: 1,
    });
    surface.translate(0, 0, -z / 2 + bevel);
    return mount(surface, finish, point);
  }
  function tiledPlane(
    point: Point, size: [number, number], finish: Three.Material, tileSize: [number, number],
    origin = [point[0], point[1]],
  ) {
    const surface = new THREE.PlaneGeometry(...size);
    const uv = surface.attributes.uv;
    for (let index = 0; index < uv.count; index++) {
      uv.setXY(index, (origin[0] + (uv.getX(index) - 0.5) * size[0]) / (4 * tileSize[0]),
        (origin[1] + (uv.getY(index) - 0.5) * size[1]) / (4 * tileSize[1]));
    }
    return mount(surface, finish, point, false);
  }
  function tiles(map: Three.Texture, bumpScale: number, roughness: number) {
    return material(new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale, roughness }));
  }

  const tileSage = tiles(texture(tileTexture(THREE, ['#849080', '#879583', '#8d9785', '#7d8c7c'], '#667166')), 0.013, 0.53);
  const tileCream = tiles(texture(tileTexture(THREE, ['#ded4bd', '#e2d7c0', '#d8ceb8', '#dfd3bb'], '#c0b3a0')), 0.012, 0.63);
  const tileFloor = tiles(texture(tileTexture(THREE, ['#b5b5a6', '#a0a79c', '#bab8a9', '#a7ac9e'], '#797d73', true)), 0.019, 0.78);
  const plasterMap = texture(paintedTexture(THREE, 256, (ctx, size) => {
    ctx.fillStyle = '#ede7dc';
    ctx.fillRect(0, 0, size, size);
    let seed = 4821;
    function random() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0x100000000;
    }
    for (let mark = 0; mark < 46; mark++) {
      const x = random() * size, y = random() * size, radius = 12 + random() * 49;
      const color = random() < 0.5 ? '#76624508' : '#ffffff13';
      for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {
        const cx = x + dx, cy = y + dy;
        if (cx + radius < 0 || cy + radius < 0 || cx - radius > size || cy - radius > size) continue;
        const limewash = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
        limewash.addColorStop(0, color);
        limewash.addColorStop(1, '#00000000');
        ctx.fillStyle = limewash;
        ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
      }
    }
  }));
  plasterMap.wrapS = plasterMap.wrapT = THREE.RepeatWrapping;
  const plaster = material(new THREE.MeshStandardMaterial({
    color: '#dbccb6', map: plasterMap, roughness: 0.98,
  }));
  const skirting = standard('#697c6a', 0.58);
  const molding = standard('#a0a98f', 0.54);
  const porcelain = standard('#e9e5d7', 0.34);
  const brass = standard('#a77b4e', 0.44, 0.34);
  const walnutGrain = texture(createWoodGrain(THREE));
  const walnut = material(new THREE.MeshStandardMaterial({ color: '#966845', map: walnutGrain, roughness: 0.76 }));
  const panel = material(new THREE.MeshStandardMaterial({ color: '#ae7d52', map: walnutGrain, roughness: 0.82 }));
  const oat = standard('#d0b892', 1);
  const flax = standard('#8a9b86', 1);

  const wallFront = -1.325, wallBack = -1.775;
  const wallHeight = mobile ? 26 : 16;
  const tubX = width * 0.26, vanityX = width * vanityPosition, toiletX = width * 0.85;
  const windowY = 3.44;
  const windowWidth = mobile ? 1.45 : 1.66, windowHeight = 1.72;
  const windowBottom = windowY - windowHeight / 2;
  const windowTop = windowY + windowHeight / 2;
  const openingLeft = tubX - windowWidth / 2, openingRight = tubX + windowWidth / 2;
  const rightWallDepth = 10.15;
  function rearWall(left: number, right: number, bottom: number, top: number) {
    box([(left + right) / 2, (top + bottom) / 2, (wallFront + wallBack) / 2],
      [right - left, top - bottom, wallFront - wallBack], plaster);
  }
  rearWall(0, width, 0, windowBottom);
  rearWall(0, openingLeft, windowBottom, windowTop);
  rearWall(openingRight, width, windowBottom, windowTop);
  rearWall(0, width, windowTop, wallHeight);
  box([width + 0.12, wallHeight / 2, wallFront + rightWallDepth / 2],
    [0.24, wallHeight, rightWallDepth], plaster);
  const floorDepth = mobile ? 26 : 11;
  const floorCenter = floorDepth / 2 - 2;
  const slab = new THREE.BoxGeometry(width, 0.24, floorDepth);
  const indices = slab.index!;
  const normals = slab.attributes.normal;
  const sides = [];
  for (let face = 0; face < indices.count; face += 3) {
    const a = indices.getX(face);
    if (normals.getY(a) < 0.5) sides.push(a, indices.getX(face + 1), indices.getX(face + 2));
  }
  // The tile plane is the only top face. A second surface here can bleed
  // through the tiles at distance on low-precision mobile depth buffers.
  slab.clearGroups();
  slab.setIndex(sides);
  mount(slab, skirting, [width / 2, -0.12, floorCenter], false);
  const floor = tiledPlane([width / 2, 0, floorCenter], [width, floorDepth], tileFloor, [0.62, 0.62],
    [width / 2, -floorCenter]);
  floor.rotation.x = -Math.PI / 2;

  const sageHeight = 2.26;
  const creamHeight = 4.88;
  function rearTiles(left: number, right: number, bottom: number, top: number, finish: Three.Material) {
    tiledPlane([(left + right) / 2, (bottom + top) / 2, wallFront + 0.008],
      [right - left, top - bottom], finish, [0.61, 0.49]);
  }
  rearTiles(0, width, 0.12, sageHeight, tileSage);
  rearTiles(0, openingLeft, sageHeight, creamHeight, tileCream);
  rearTiles(openingRight, width, sageHeight, creamHeight, tileCream);
  rearTiles(openingLeft, openingRight, sageHeight, windowBottom, tileCream);
  rearTiles(openingLeft, openingRight, windowTop, creamHeight, tileCream);
  for (const [bottom, top, finish] of [[0.12, sageHeight, tileSage], [sageHeight, creamHeight, tileCream]] as const) {
    const side = tiledPlane([width - 0.008, (bottom + top) / 2, wallFront + rightWallDepth / 2],
      [rightWallDepth, top - bottom], finish, [0.61, 0.49], [wallFront + rightWallDepth / 2, (bottom + top) / 2]);
    side.rotation.y = -Math.PI / 2;
  }
  for (const [y, h, d, finish] of [[0.09, 0.18, 0.065, skirting], [sageHeight, 0.105, 0.073, molding],
    [creamHeight, 0.068, 0.058, porcelain]] as const) {
    box([width / 2, y, wallFront + d / 2], [width, h, d], finish, false);
    box([width - d / 2, y, wallFront + rightWallDepth / 2], [d, h, rightWallDepth], finish, false);
  }

  // A recessed, frosted window sits above the tub. Soft shapes read through
  // the glass without suggesting an open view into the bathroom.
  const frostMap = texture(paintedTexture(THREE, 128, (ctx, size) => {
    const sky = ctx.createLinearGradient(0, 0, size, size);
    sky.addColorStop(0, '#f6eee1'); sky.addColorStop(0.53, '#c3d3ca'); sky.addColorStop(1, '#9fb1a0');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, size, size);
    ctx.filter = 'blur(9px)'; ctx.fillStyle = '#667d6348';
    ctx.fillRect(-10, 72, 43, 72); ctx.fillRect(78, 93, 65, 37);
    ctx.filter = 'none';
    for (let y = 0; y < size; y += 2) {
      ctx.fillStyle = y % 4 ? '#ffffff12' : '#667b7715';
      ctx.fillRect(0, y, size, 1);
    }
  }));
  const frosted = material(new THREE.MeshBasicMaterial({ map: frostMap, color: '#ecefe1' }));
  const frostPanel = mount(new THREE.PlaneGeometry(windowWidth - 0.09, windowHeight - 0.08), frosted,
    [tubX, windowY, wallBack + 0.044], false);
  frostPanel.name = 'Frosted glass';
  for (const side of [-1, 1]) {
    box([tubX + side * (windowWidth / 2 - 0.036), windowY, -1.535],
      [0.10, windowHeight, 0.458], walnut);
    box([tubX, windowY + side * (windowHeight / 2 - 0.033), -1.535],
      [windowWidth - 0.13, 0.10, 0.458], walnut);
  }
  box([tubX, windowY, -1.52], [0.053, windowHeight - 0.15, 0.15], panel);
  box([tubX, windowY, -1.52], [windowWidth - 0.15, 0.055, 0.15], panel);
  box([tubX, windowBottom - 0.025, -1.326], [windowWidth + 0.21, 0.083, 0.31], walnut);

  const frostedLight = new THREE.SpotLight('#f3e7d0', 54, 9, 0.244, 0.83, 2);
  frostedLight.name = 'Diffuse daylight from bathroom window';
  frostedLight.position.set(tubX - 0.11, floorTop + windowY + 0.65, -2.74);
  frostedLight.target.position.set(tubX + 0.33, floorTop + 0.55, 3.40);
  frostedLight.castShadow = true;
  frostedLight.shadow.camera.near = 0.5;
  frostedLight.shadow.camera.far = 9;
  frostedLight.shadow.mapSize.set(512, 512);
  frostedLight.shadow.normalBias = 0.014;
  frostedLight.shadow.radius = 2.5;
  frostedLight.shadow.autoUpdate = false;
  frostedLight.shadow.needsUpdate = true;
  root.add(frostedLight, frostedLight.target);

  const tubW = mobile ? 1.16 : 1.52;
  const tubZ = -0.005;
  const tub = mount(ceramicBowl(THREE, [
    [0.19, tubW * 0.72, 0.49], [0.28, tubW * 0.84, 0.56], [0.75, tubW * 0.96, 0.683],
    [0.93, tubW, 0.73], [1.005, tubW + 0.018, 0.754], [1.047, tubW - 0.018, 0.739],
    [1.046, tubW - 0.118, 0.645], [0.975, tubW - 0.14, 0.618], [0.56, tubW * 0.72, 0.43],
    [0.47, tubW * 0.62, 0.34], [0.466, 0.0001, 0.0001],
  ], 0.61), porcelain, [tubX, 0, tubZ]);
  tub.name = 'Clawfoot enamel bathtub';
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    oval([tubX + x * tubW * 0.68, 0.132, tubZ + z * 0.36], [0.122, 0.132, 0.11], brass);
  }
  const spoutX = tubX - tubW * 0.51;
  curve([[spoutX, 1.002, -0.578], [spoutX, 1.27, -0.575],
    [spoutX, 1.35, -0.49], [spoutX, 1.30, -0.37], [spoutX, 1.23, -0.347]], 0.029, brass);
  for (const side of [-1, 1]) oval([spoutX + side * 0.17, 1.054, -0.59], [0.064, 0.036, 0.05], brass);

  const duckX = tubX + (mobile ? 0.54 : 0.65), duckZ = 0.24;
  const duck = standard('#e6aa42', 0.71), beak = standard('#cd713b', 0.69), eye = standard('#392b23');
  box([duckX, 1.072, 0], [0.24, 0.048, 1.42], panel);
  oval([duckX, 1.185, duckZ], [0.109, 0.091, 0.138], duck).name = 'Rubber duck';
  oval([duckX, 1.275, duckZ + 0.076], [0.07, 0.075, 0.073], duck);
  oval([duckX, 1.248, duckZ + 0.139], [0.055, 0.026, 0.049], beak);
  for (const side of [-1, 1]) oval([duckX + side * 0.057, 1.292, duckZ + 0.115], [0.012, 0.014, 0.012], eye, false);

  const vanityW = mobile ? 1.66 : 2.09;
  box([vanityX, 0.617, -0.69], [vanityW, 1.012, 1.07], walnut);
  for (const side of [-1, 1]) {
    const doorX = vanityX + side * vanityW * 0.25;
    box([doorX, 0.56, -0.126], [vanityW / 2 - 0.067, 0.67, 0.072], panel);
    box([doorX, 0.56, -0.087], [vanityW / 2 - 0.181, 0.54, 0.026], walnut);
    oval([vanityX + side * 0.132, 0.71, -0.051], [0.025, 0.039, 0.026], brass);
    for (const z of [-1.06, -0.25]) box([vanityX + side * (vanityW / 2 - 0.14), 0.081, z],
      [0.10, 0.162, 0.106], walnut);
  }
  box([vanityX, 1.007, -0.129], [vanityW - 0.06, 0.167, 0.072], panel);
  mount(ceramicBowl(THREE, [
    [1.117, vanityW * 0.48, 0.528], [1.19, vanityW * 0.53, 0.564], [1.25, vanityW * 0.52, 0.573],
    [1.25, vanityW * 0.32, 0.365], [1.22, vanityW * 0.305, 0.347], [1.146, vanityW * 0.22, 0.25],
    [1.134, 0.0001, 0.0001],
  ], 0.63), porcelain, [vanityX, 0, -0.693]).name = 'Recessed ceramic wash basin';
  curve([[vanityX, 1.239, -1.13], [vanityX, 1.498, -1.13],
    [vanityX, 1.55, -1.051], [vanityX, 1.474, -0.96]], 0.025, brass);
  const bottleGreen = standard('#85937c', 0.49), bottleBrown = standard('#927057', 0.55);
  const bottleX = vanityX + vanityW * 0.43;
  oval([bottleX, 1.345, -0.85], [0.066, 0.116, 0.059], bottleGreen);
  box([bottleX, 1.475, -0.85], [0.045, 0.039, 0.045], brass);
  oval([bottleX - 0.17, 1.291, -1.011], [0.065, 0.062, 0.064], bottleBrown);

  function mirrorArch(w: number, h: number) {
    const shape = new THREE.Shape();
    shape.moveTo(-w / 2, -h / 2);
    shape.lineTo(w / 2, -h / 2);
    shape.lineTo(w / 2, (h - w) / 2);
    shape.absarc(0, (h - w) / 2, w / 2, 0, Math.PI, false);
    shape.closePath();
    return shape;
  }
  const mirrorW = mobile ? 1.16 : 1.37, mirrorH = 1.64;
  mount(new THREE.ExtrudeGeometry(mirrorArch(mirrorW, mirrorH), {
    depth: 0.054, steps: 1, bevelThickness: 0.011, bevelSize: 0.011, bevelSegments: 2, curveSegments: 15,
  }), brass, [vanityX, 2.533, -1.317]);
  const mirrorMap = texture(paintedTexture(THREE, 128, (ctx, size) => {
    const glass = ctx.createLinearGradient(8, 5, 113, 126);
    glass.addColorStop(0, '#d2d3bc'); glass.addColorStop(0.37, '#a1a999');
    glass.addColorStop(0.62, '#8b9990'); glass.addColorStop(1, '#a5a89a');
    ctx.fillStyle = glass; ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#e7e1c322';
    ctx.beginPath(); ctx.moveTo(72, 0); ctx.lineTo(102, 0); ctx.lineTo(21, 128); ctx.lineTo(0, 128);
    ctx.closePath(); ctx.fill();
  }));
  const reflectionFinish = material(new THREE.MeshBasicMaterial({ map: mirrorMap, color: '#cfd3c0' }));
  const mirrorFace = new THREE.ShapeGeometry(mirrorArch(mirrorW - 0.103, mirrorH - 0.105), 18);
  const mirrorUV = mirrorFace.attributes.uv;
  for (let i = 0; i < mirrorUV.count; i++) mirrorUV.setXY(i,
    0.5 + mirrorUV.getX(i) / mirrorW, 0.5 + mirrorUV.getY(i) / mirrorH);
  mount(mirrorFace, reflectionFinish, [vanityX, 2.533, -1.248], false).name = 'Arched vanity mirror';

  const globe = material(new THREE.MeshStandardMaterial({
    color: '#f5e0b8', emissive: '#e9ac64', emissiveIntensity: 0.42, roughness: 0.42,
  }));
  const sconces = [-1, 1].map((side) => {
    const x = vanityX + side * (mirrorW / 2 + 0.33);
    oval([x, 2.683, -1.293], [0.105, 0.124, 0.036], brass);
    curve([[x, 2.68, -1.29], [x, 2.63, -1.13], [x, 2.69, -1.019]], 0.024, brass);
    oval([x, 2.753, -1.025], [0.103, 0.15, 0.099], globe, false);
    const sconce = new THREE.PointLight('#f4c180', 2.45, 2.55, 2);
    sconce.position.set(x, floorTop + 2.753, -0.94);
    root.add(sconce);
    return sconce;
  });

  // Toilet bowl and seat have visible porcelain depth from seated eye level.
  bevelBox([toiletX, 1.18, -0.938], [0.69, 0.65, 0.55], porcelain, 0.055);
  bevelBox([toiletX, 1.527, -0.938], [0.741, 0.075, 0.599], porcelain, 0.027);
  oval([toiletX - 0.191, 1.313, -0.649], [0.06, 0.023, 0.022], brass);
  curve([[toiletX, 0.866, -0.907], [toiletX, 0.753, -0.907],
    [toiletX, 0.665, -0.848], [toiletX, 0.66, -0.648]], 0.037, brass);
  mount(ceramicBowl(THREE, [
    [0.0, 0.299, 0.33], [0.08, 0.31, 0.35], [0.22, 0.254, 0.272],
    [0.39, 0.279, 0.36], [0.53, 0.342, 0.418], [0.705, 0.351, 0.462],
    [0.765, 0.34, 0.46], [0.777, 0.265, 0.367], [0.70, 0.247, 0.339],
    [0.52, 0.154, 0.204], [0.50, 0.0001, 0.0001],
  ], 0.88), porcelain, [toiletX, 0, -0.20]).name = 'Porcelain toilet';

  const towelX = toiletX + (mobile ? 0.01 : 0.14);
  const rod = mount(new THREE.CylinderGeometry(0.024, 0.024, 1.12, 10), brass, [towelX, 2.52, -1.132]);
  rod.rotation.z = Math.PI / 2;
  for (const side of [-1, 1]) oval([towelX + side * 0.56, 2.52, -1.233], [0.052, 0.062, 0.11], brass);
  function towel(x: number, w: number, drop: number, top: number, finish: Three.Material) {
    const cloth = new THREE.PlaneGeometry(w, drop, 12, 6);
    const positions = cloth.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      const u = positions.getX(i) / w + 0.5;
      const v = 0.5 - positions.getY(i) / drop;
      positions.setXYZ(i, positions.getX(i) * (1 - 0.065 * v),
        positions.getY(i) - v ** 6 * 0.009 * Math.cos(u * 21),
        0.024 * Math.sin(u * 23 + v * 0.85) + 0.028 * v);
    }
    cloth.computeVertexNormals();
    mount(cloth, finish, [x, top - drop / 2, -1.105]);
    box([x, top - drop + 0.045, -1.077], [w * 0.937, 0.035, 0.022], finish, false);
  }
  towel(towelX - 0.271, 0.41, 0.61, 2.547, oat);
  towel(towelX + 0.202, 0.416, 0.52, 2.547, flax);

  const textileMap = texture(paintedTexture(THREE, 128, (ctx, size) => {
    ctx.fillStyle = '#b49a79'; ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#c8af8b'; ctx.fillRect(9, 7, 110, 114);
    ctx.strokeStyle = '#726855'; ctx.lineWidth = 1.5; ctx.strokeRect(13, 10, 102, 108);
    ctx.strokeStyle = '#dcbea0'; ctx.lineWidth = 2; ctx.strokeRect(17, 14, 94, 100);
    for (let row = 1; row < size; row += 2) {
      for (let column = row % 4; column < size; column += 4) {
        ctx.fillStyle = (column + row) % 7 ? '#553b2434' : '#ffffff35';
        ctx.fillRect(column, row, 2, 1);
      }
    }
  }));
  const matFinish = material(new THREE.MeshStandardMaterial({
    color: '#dbd0be', map: textileMap, bumpMap: textileMap, bumpScale: 0.007, roughness: 1,
  }));
  const matWidth = bathMatWidth(mobile);
  const mat = box([vanityX, matPile / 2, matZ], [matWidth, matPile, matDepth], matFinish, false);
  mat.name = 'Woven bath mat';
  mat.raycast = () => {};

  const shadowMap = texture(paintedTexture(THREE, 64, (ctx, size) => {
    const shadow = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    shadow.addColorStop(0, '#27221db4'); shadow.addColorStop(0.46, '#3029228a'); shadow.addColorStop(1, '#30292200');
    ctx.fillStyle = shadow; ctx.fillRect(0, 0, size, size);
  }));
  const contact = material(new THREE.MeshBasicMaterial({
    map: shadowMap, transparent: true, depthWrite: false, opacity: 0.79, toneMapped: false,
  }));
  const contactPlane = new THREE.PlaneGeometry(1, 1);
  const shadows: [x: number, z: number, w: number, d: number][] = [
    [tubX, 0, tubW * 2.22, 1.69], [vanityX, -0.47, vanityW * 1.34, 1.34],
    [toiletX, -0.29, 1.04, 1.35], [vanityX, matZ, matWidth + 0.15, matDepth + 0.15],
  ];
  const contactBatch = new THREE.InstancedMesh(contactPlane, contact, shadows.length);
  geometry.add(contactPlane);
  const stamp = new THREE.Object3D();
  stamp.rotation.x = -Math.PI / 2;
  shadows.forEach(([x, z, w, d], i) => {
    stamp.position.set(x, floorTop + 0.0025, z);
    stamp.scale.set(w, d, 1);
    stamp.updateMatrix();
    contactBatch.setMatrixAt(i, stamp.matrix);
  });
  contactBatch.instanceMatrix.needsUpdate = true;
  contactBatch.raycast = () => {};
  root.add(contactBatch);

  // Batch repeated knobs, feet and sconce globes where they share a finish.
  const roundedBatches: Three.InstancedMesh[] = [];
  for (const castsShadow of [false, true]) {
    const groups = new Map<Three.Material, Three.Mesh[]>();
    for (const object of roundedDetails) {
      if (object.name || object.castShadow !== castsShadow || Array.isArray(object.material)) continue;
      const group = groups.get(object.material) ?? [];
      group.push(object);
      groups.set(object.material, group);
    }
    for (const [finish, group] of groups) {
      if (group.length < 2) continue;
      const batch = new THREE.InstancedMesh(sphere, finish, group.length);
      batch.castShadow = castsShadow;
      batch.receiveShadow = true;
      group.forEach((object, i) => {
        object.updateMatrix();
        batch.setMatrixAt(i, object.matrix);
        object.removeFromParent();
      });
      batch.instanceMatrix.needsUpdate = true;
      root.add(batch);
      roundedBatches.push(batch);
    }
  }

  const daylight = {
    Morning: { glass: '#e6ebdc', sun: '#fff0dc', power: 56, sconce: 2.45, emission: 0.32 },
    Noon: { glass: '#edf4ed', sun: '#f4f7ee', power: 74, sconce: 2, emission: 0.27 },
    Evening: { glass: '#c8c7ad', sun: '#f3bd91', power: 38, sconce: 4.1, emission: 0.51 },
    Night: { glass: '#627985', sun: '#a2b6d4', power: 7, sconce: 6.1, emission: 0.68 },
  } as const;
  return {
    root,
    setBoundary(x: number) {
      if (root.position.x === x) return;
      root.position.x = x;
      frostedLight.shadow.needsUpdate = true;
    },
    setLighting(mode: LightingMode) {
      const light = daylight[mode];
      frosted.color.set(light.glass);
      frostedLight.color.set(light.sun);
      frostedLight.intensity = light.power;
      for (const sconce of sconces) sconce.intensity = light.sconce;
      globe.emissiveIntensity = light.emission;
    },
    dispose() {
      root.removeFromParent();
      contactBatch.dispose();
      roundedBatches.forEach(batch => batch.dispose());
      frostedLight.dispose();
      geometry.forEach(surface => surface.dispose());
      materials.forEach(finish => finish.dispose());
      textures.forEach(map => map.dispose());
    },
  };
}
