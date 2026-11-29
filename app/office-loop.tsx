import { createRoot, useFrame, useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import type { PerspectiveCamera, Scene, WebGLRenderer } from 'three';

function OfficeUpdates({ step }: { step: (dt: number) => void }) {
  const setFrameloop = useThree(state => state.setFrameloop);
  const invalidate = useThree(state => state.invalidate);
  useEffect(() => {
    const visibility = () => {
      setFrameloop(document.hidden ? 'never' : 'always');
      if (!document.hidden) invalidate();
    };
    visibility();
    document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, [invalidate, setFrameloop]);
  useFrame((_, delta) => { if (!document.hidden) step(Math.min(delta, 0.1)); });
  return null;
}

// Adopt the existing office scene. Fiber advances the pet and renders the
// whole office once per frame with the same camera, lights and WebGL context.
export function officeLoop(gl: WebGLRenderer, camera: PerspectiveCamera, scene: Scene, width: number, height: number) {
  const root = createRoot(gl.domElement);
  const ready = root.configure({ gl, camera, scene, shadows: { type: gl.shadowMap.type },
    frameloop: 'always', dpr: gl.getPixelRatio(), size: { width, height, top: 0, left: 0 } });
  return {
    ready,
    start: (step: (dt: number) => void) => root.render(<OfficeUpdates step={step} />),
    close: () => root.unmount(),
  };
}
