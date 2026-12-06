import type { Material, Mesh, MeshStandardMaterial, Object3D } from 'three';

export type HoverTarget = Object3D | Object3D[];

// Only meshes in a fading target use temporary materials. Textures stay shared.
export function createHoverTint(THREE: typeof import('three')) {
  const yellow = new THREE.Color('#ffd21f');
  const emission = new THREE.Color('#b98700');
  function prepare(target: HoverTarget) {
    const meshes = new Map<Mesh, Material | Material[]>();
    const copies = new Map<MeshStandardMaterial, MeshStandardMaterial>();
    function copy(source: MeshStandardMaterial) {
      let tint = copies.get(source);
      if (!tint) {
        tint = source.clone();
        copies.set(source, tint);
      }
      return tint;
    }
    for (const root of Array.isArray(target) ? target : [target]) {
      root.traverse(object => {
        const mesh = object as Mesh;
        if (!mesh.isMesh || mesh.userData.skipHoverTint) return;
        const original = mesh.material as MeshStandardMaterial | MeshStandardMaterial[];
        meshes.set(mesh, original);
        mesh.material = Array.isArray(original) ? original.map(copy) : copy(original);
      });
    }
    return { meshes, copies, weight: 0 };
  }

  const fades = new Map<HoverTarget, ReturnType<typeof prepare>>();
  let selected: HoverTarget | null = null;
  function restore(fade: ReturnType<typeof prepare>) {
    fade.meshes.forEach((original, mesh) => { mesh.material = original; });
    fade.copies.forEach(material => material.dispose());
  }
  return {
    select(target: HoverTarget | null) {
      selected = target;
      if (target && !fades.has(target)) fades.set(target, prepare(target));
    },
    update(delta: number, reducedMotion: boolean) {
      const step = reducedMotion ? 1 : delta / 0.19;
      for (const [target, fade] of fades) {
        fade.weight = THREE.MathUtils.clamp(fade.weight + (target === selected ? step : -step), 0, 1);
        if (fade.weight === 0 && target !== selected) {
          restore(fade);
          fades.delete(target);
          continue;
        }
        const t = THREE.MathUtils.smoothstep(fade.weight, 0, 1);
        fade.copies.forEach((tint, source) => {
          tint.color.copy(source.color).lerp(yellow, t);
          if (source.emissive) {
            tint.emissive.copy(source.emissive).lerp(source.userData.hoverEmission ?? emission, t);
            tint.emissiveIntensity = THREE.MathUtils.lerp(source.emissiveIntensity, 0.55, t);
          }
        });
      }
    },
    clear() {
      fades.forEach(restore);
      fades.clear();
      selected = null;
    },
  };
}
