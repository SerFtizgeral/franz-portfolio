import type * as Three from 'three';

type ThreeModule = typeof Three;

// Tiled, low-contrast wood reflectance. Use object-space grain coordinates
// so a stile, a shelf board and a floorboard each follow their long axis.
export function createWoodGrain(THREE: ThreeModule) {
  const width = 256, height = 128;
  const pixels = new Uint8Array(width * height * 4);
  let seed = 42;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const u = 2 * Math.PI * x / width, v = 2 * Math.PI * y / height;
      const bend = 0.8 * Math.sin(u) + 0.35 * Math.sin(2 * u + v);
      const grain = 0.5 + 0.5 * Math.sin(12 * v + bend);
      const value = 247 - 12 * grain ** 4 - 4 * Math.sin(3 * v + 0.5 * bend) - 4 * seed / 0xffffffff;
      const index = 4 * (y * width + x);
      pixels[index] = pixels[index + 1] = pixels[index + 2] = value;
      pixels[index + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(pixels, width, height);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export function mapWoodGrain(geometry: Three.BoxGeometry, upright: boolean) {
  const { position, normal, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    if (Math.abs(normal.getY(i)) > 0.5) uv.setXY(i, x / 4, z / 0.95);
    else if (Math.abs(normal.getX(i)) > 0.5) uv.setXY(i, y / 4, z / 0.95);
    else uv.setXY(i, (upright ? y : x) / 4, (upright ? x : y) / 0.95);
  }
}

// A projected light mask. The black mullions and feathered edges modulate
// incident light on whichever room surfaces the beam reaches.
export function createWindowLight(THREE: ThreeModule) {
  const mask = document.createElement('canvas');
  mask.width = mask.height = 256;
  const ctx = mask.getContext('2d')!;
  ctx.fillStyle = 'black';
  ctx.fillRect(0, 0, 256, 256);
  ctx.save();
  ctx.transform(1, 0.39, -0.04, 1, 0, -51);
  ctx.filter = 'blur(2.7px)';
  ctx.fillStyle = 'white';
  for (let row = 0; row < 3; row++) {
    for (let column = 0; column < 2; column++) {
      ctx.fillRect(42 + column * 86, 58 + row * 46, 80, 40);
    }
  }
  ctx.restore();
  const falloff = ctx.createRadialGradient(72, 104, 20, 98, 116, 119);
  falloff.addColorStop(0, 'transparent');
  falloff.addColorStop(0.67, 'rgba(0,0,0,.22)');
  falloff.addColorStop(1, 'black');
  ctx.fillStyle = falloff;
  ctx.fillRect(0, 0, 256, 256);
  const windowLight = new THREE.SpotLight(0xffffff, 0, 28, 0.46, 0.65, 2);
  windowLight.name = 'Window light';
  windowLight.map = new THREE.CanvasTexture(mask);
  return windowLight;
}

function scalarTexture(THREE: ThreeModule, size: number, sample: (u: number, v: number) => number) {
  const pixels = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      pixels[y * size + x] = Math.round(255 * sample((x + 0.5) / size, (y + 0.5) / size));
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size, THREE.RedFormat);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.channel = 1;
  texture.needsUpdate = true;
  return texture;
}

export function createRoomOcclusion(THREE: ThreeModule) {
  const cubby = scalarTexture(THREE, 64, (u, v) => {
    const side = Math.min(u, 1 - u);
    const end = Math.min(v, 1 - v);
    return 1 - 0.36 * Math.exp(-side * 11) - 0.45 * Math.exp(-end * 9);
  });
  cubby.wrapT = THREE.RepeatWrapping;

  // The plinth occupies the center of this map. Only indirect light is
  // attenuated, so the floor still picks up the sun and the lamp.
  const plinth = scalarTexture(THREE, 128, (u, v) => {
    const x = Math.max(0, Math.abs(u - 0.5) - 0.36);
    const z = Math.max(0, Math.abs(v - 0.5) - 0.25);
    return 1 - 0.77 * Math.exp(-Math.hypot(x * 30, z * 15));
  });
  return { cubby, plinth };
}

export function mapFloorOcclusion(
  floor: Three.Mesh<Three.BoxGeometry>, centerX: number, plinthWidth: number,
) {
  const geometry = floor.geometry;
  const positions = geometry.attributes.position;
  const uv = geometry.getAttribute('uv1') ?? geometry.attributes.uv.clone();
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i) * floor.scale.x + floor.position.x;
    const z = positions.getZ(i) + floor.position.z;
    uv.setXY(i, 0.5 + 0.72 * (x - centerX) / plinthWidth, 0.5 + 0.5 * (z + 0.04) / 1.03);
  }
  geometry.setAttribute('uv1', uv);
  uv.needsUpdate = true;
}
