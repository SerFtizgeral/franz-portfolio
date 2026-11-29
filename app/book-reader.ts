import type * as T from 'three';
import { gsap } from 'gsap';
import type { SceneObjectId } from './scene-data';

export type BookId = 'about' | 'projects' | 'skills' | 'resume';
export const isBook = (id: SceneObjectId): id is BookId => ['about', 'projects', 'skills', 'resume'].includes(id);
export type BookControls = { open(id: BookId): boolean; close(): void };

// The shelf models show the spine. Keep its trim and finish on the travelling
// volume, and hinge the cover and leaves around its front edge.
export function animateBook(THREE: typeof T, scene: T.Scene, camera: T.PerspectiveCamera,
  item: T.Object3D, page: HTMLElement, width: number, height: number, reduced: boolean,
  opened: () => void, returned: () => void) {
  const mesh = item.children[0] as T.Mesh<T.BoxGeometry,T.MeshStandardMaterial>;
  const size = mesh.geometry.parameters;
  const rig = new THREE.Group();
  const cover = new THREE.Group();
  rig.add(cover);
  const copy = item.clone();
  copy.rotation.y = -Math.PI / 2;
  copy.position.set(size.depth / 2, -size.height / 2, 0);
  rig.add(copy);
  const paper = new THREE.MeshStandardMaterial({color: '#f4ead6', roughness: 0.94});
  const board = new THREE.BoxGeometry(size.depth, size.height, size.width * 0.08);
  const leaf = new THREE.BoxGeometry(size.depth * .97, size.height * .97, size.width * .05);
  const front = new THREE.Mesh(board, mesh.material);
  front.position.set(size.depth / 2, 0, 0);
  cover.position.z = size.width * .52;
  cover.add(front);
  for (const [parent,z] of [[rig,size.width * .55],[cover,-size.width * .07]] as const) {
    const sheet = new THREE.Mesh(leaf,paper);
    sheet.position.set(size.depth / 2,0,z);
    parent.add(sheet);
  }
  const start = item.localToWorld(new THREE.Vector3(0,size.height/2,size.depth/2));
  const extracted = start.clone().add(new THREE.Vector3(0,.07,.85));
  const startRot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),Math.PI/2);
  const original = camera.position.clone(), orientation = camera.quaternion.clone();
  const forward = camera.getWorldDirection(new THREE.Vector3());
  const depth = 3.8;
  const end = original.clone().addScaledVector(forward,depth+.42);
  const visibleHeight = 2 * depth * Math.tan(camera.fov * Math.PI / 360) / camera.zoom;
  const px = visibleHeight / height;
  const bookWidth = Math.min(width * .94, height * (height < 520 ? 1.65 : .98), 980);
  const bookHeight = Math.min(height * (width < 768 ? .85 : .79), 740);
  const scale = new THREE.Vector3(bookWidth * px / (2*size.depth), bookHeight * px / size.height, .7);
  const progress = { pull:0, travel:0, open:0 };
  item.visible = false;
  scene.add(rig);
  const one = new THREE.Vector3(1,1,1);
  function draw() {
    rig.position.lerpVectors(start, extracted, progress.pull).lerp(end,progress.travel);
    rig.quaternion.slerpQuaternions(startRot,orientation,progress.travel);
    rig.scale.lerpVectors(one,scale,progress.travel);
    cover.rotation.y = -Math.PI * progress.open;
    camera.position.copy(original).addScaledVector(forward,.42*progress.travel);
    camera.updateMatrixWorld();
  }
  function release() {
    rig.removeFromParent();
    item.visible = true;
    camera.position.copy(original);
    camera.quaternion.copy(orientation);
    camera.updateMatrixWorld();
    board.dispose(); leaf.dispose(); paper.dispose();
  }
  page.style.width = (bookWidth * .987)+'px';
  page.style.height = (bookHeight * .985)+'px';
  draw();
  const tl = gsap.timeline({onUpdate:draw,onComplete:opened,onReverseComplete:()=>{release();returned();}})
    .to(progress,{pull:1,duration:.23,ease:'power2.out'})
    .to(progress,{travel:1,duration:.66,ease:'power2.inOut'})
    .to(progress,{open:1,duration:.46,ease:'sine.inOut'},'-=.16');
  if(reduced) tl.progress(1);
  return {
    close(){ if(reduced || tl.time()===0){tl.kill();release();returned();}else tl.reverse(); },
    cancel(){tl.kill();release();returned();}
  };
}
