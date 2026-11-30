'use client';

import { useEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import { daylightModes, defaultOfficeTheme, type LightingMode, type OfficeTheme } from './office-themes';
import { createWindowLight, createRoomOcclusion, createWoodGrain, mapFloorOcclusion, mapWoodGrain } from './room-surfaces';
import { arrangeFurniture, fitFloorLampLight } from './furniture-layout';
import { GuntherFloor } from './gunther-floor';
import { createGunther } from './gunther';
import { createHoverTint, type HoverTarget } from './scene-hover';
import { sceneObjects, scenePoint, type SceneObjectId } from './scene-data';

import { animateBook, type BookControls } from './book-reader';

type RoomSceneProps = {
  bookControls: React.RefObject<BookControls | null>;
  bookPage: React.RefObject<HTMLDivElement | null>;
  onBookPhase: (phase: 'open' | 'returned') => void;
  theme: OfficeTheme;
  hoveredObject: SceneObjectId | null;
  showHints: boolean;
  onHoverChange: (id: SceneObjectId | null) => void;
  onActivate: (id: SceneObjectId) => void;
  onLightingModeChange: (mode: LightingMode) => void;
  onSpeakerClick: () => void;
  musicState: { playing: boolean; connected: boolean };
};

type ScreenAnchor = { left: string; top: string };
type ScreenAnchors = Partial<Record<SceneObjectId, ScreenAnchor>>;
type ShelfCompartment = {
  left: number;
  right: number;
  bottom: number;
  top: number;
  surface: number;
  contents: import('three').Object3D[];
  action?: SceneObjectId;
};

type SceneAssetAnchors = {
  plant?: import('three').Group;
  penguin?: import('three').Group;
  telephone?: import('three').Group;
};

const FLOOR_TOP = -0.03;
const SHELF_BACK = -0.58;
const SHELF_FRONT = 0.32;
const SPEAKER_TARGET_HEIGHT = 0.56;
const TOP_SHELF_ART_BOTTOM_Y = -0.2825;
const ARTWORK_SCALE_MOBILE = 0.48;

export default function RoomThree({ bookControls, bookPage, onBookPhase, theme, hoveredObject, showHints, onHoverChange, onActivate, onLightingModeChange, onSpeakerClick, musicState }: RoomSceneProps) {
  const currentTheme = useRef(theme);
  const refreshTheme = useRef<(() => void) | undefined>(undefined);
  useEffect(() => {
    currentTheme.current = theme;
    refreshTheme.current?.();
  }, [theme]);

  const host = useRef<HTMLDivElement>(null);
  const petButton = useRef<HTMLButtonElement>(null);
  const lampButton = useRef<HTMLButtonElement>(null);
  const speakerButton = useRef<HTMLButtonElement>(null);
  const musicStatus = useRef(musicState);
  useEffect(() => { musicStatus.current = musicState; }, [musicState]);
  const telephoneButton = useRef<HTMLButtonElement>(null);
  const petFocused = useRef(false);
  const greetPet = useRef<() => void>(() => {});
  const [petReady, setPetReady] = useState(false);
  const [petHappy, setPetHappy] = useState(false);
  const activate = useRef(onActivate);
  const hoverChange = useRef(onHoverChange);
  const lightingModeChange = useRef(onLightingModeChange);
  const [anchors, setAnchors] = useState<ScreenAnchors>({});
  const [sceneUnavailable, setSceneUnavailable] = useState(false);
  const [lampHovered, setLampHovered] = useState(false);
  const cycleLighting = useRef<() => void>(() => {});

  useEffect(() => { activate.current = onActivate; }, [onActivate]);
  useEffect(() => { hoverChange.current = onHoverChange; }, [onHoverChange]);
  useEffect(() => { lightingModeChange.current = onLightingModeChange; }, [onLightingModeChange]);

  useEffect(() => {
    const container = host.current;
    if (!container) return;
    const sceneHost = container;

    let disposed = false;
    let closeFrameLoop: (() => void) | undefined;
    let renderer: import('three').WebGLRenderer | undefined;
    let animation: gsap.core.Tween | undefined;
    let cleanupThree = () => {};

    void import('three').then(async (THREE) => {
      if (disposed) return;
      const [{ GLTFLoader }, { GuntherBrain }, { officeLoop }] = await Promise.all([
        import('three/addons/loaders/GLTFLoader.js'), import('./gunther-ai'), import('./office-loop'),
      ]);

      if (disposed) return;
      const scene = new THREE.Scene();
      scene.background = new THREE.Color(currentTheme.current.surfaces.wall);
      const fog = new THREE.Fog(currentTheme.current.surfaces.wall, 24, 44);
      scene.fog = fog;

      const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 80);
      const view = { mobile: false, width: 1, height: 1, cameraTargetY: 2.8 };
      const phonePoint = new THREE.Vector3();
      const rendererInstance = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
      renderer = rendererInstance;
      rendererInstance.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      rendererInstance.outputColorSpace = THREE.SRGBColorSpace;
      rendererInstance.toneMapping = THREE.ACESFilmicToneMapping;
      rendererInstance.shadowMap.enabled = true;
      rendererInstance.shadowMap.type = THREE.PCFShadowMap;
      rendererInstance.domElement.className = 'room-three__canvas';
      rendererInstance.domElement.setAttribute('aria-hidden', 'true');
      rendererInstance.domElement.tabIndex = -1;
      sceneHost.appendChild(rendererInstance.domElement);

      const loop = officeLoop(rendererInstance, camera, scene, sceneHost.clientWidth, sceneHost.clientHeight);
      closeFrameLoop = loop.close;
      await loop.ready;
      if (disposed) return;

      const hemisphere = new THREE.HemisphereLight('#fff0d0', '#302317', 1.55);
      scene.add(hemisphere);
      const keyLight = new THREE.SpotLight('#ffe0a0', 220, 50, 0.97, 0.88, 2);
      keyLight.name = 'Studio key';
      keyLight.position.set(-5.5, 9, 8);
      keyLight.castShadow = true;
      keyLight.shadow.camera.near = 0.5;
      keyLight.shadow.camera.far = 50;
      keyLight.shadow.bias = -0.00018;
      keyLight.shadow.radius = 3;
      scene.add(keyLight, keyLight.target);
      const fill = new THREE.PointLight('#f4ad47', 18, 18, 2);
      fill.position.set(3.3, 5.3, 3.4);
      scene.add(fill);
      const windowLight = createWindowLight(THREE);
      scene.add(windowLight, windowLight.target);

      const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
      const mouseAvailable = window.matchMedia('(any-hover: hover) and (any-pointer: fine)');
      let targetCameraX = 0;
      let trackingHover = false;
      let fitBackdrop: (aspect: number) => void;

      const world = new THREE.Group();
      world.name = 'office-world';
      scene.add(world);

      const materials = createMaterials(THREE);
      const woodGrain = createWoodGrain(THREE);
      for (const name of ['floor', 'shelf', 'shelfLight', 'shelfSide']) {
        const surface = material(materials, name);
        surface.map = woodGrain;
        surface.userData.woodGrain = true;
      }
      const occlusion = createRoomOcclusion(THREE);
      material(materials, 'shelfBack').aoMap = occlusion.cubby;
      material(materials, 'floor').aoMap = occlusion.plinth;
      const tint = createHoverTint(THREE);
      const shelfContents = new WeakMap<import('three').Object3D, import('three').Object3D[]>();
      let shelves: ShelfCompartment[] = [];
      const mixers: import('three').AnimationMixer[] = [];
      let plants: import('three').Group[] = [];
      let assetAnchors: SceneAssetAnchors = {};
      let plantAssetRoot: import('three').Group | null = null;
      let furniture: import('three').Group | undefined;
      let speaker: import('three').Group | undefined;
      let speakerLed: import('three').PointLight | undefined;
      let speakerBounds: import('three').Box3 | undefined;
      const speakerPoint = new THREE.Vector3();
      let telephoneAsset: import('three').Group | undefined;
      let gunther: ReturnType<typeof createGunther> | undefined;
      let floor = new GuntherFloor(false, 1);
      let brain: InstanceType<typeof GuntherBrain> | undefined;
      let petHovered = false;
      let wasHappy = false;
      let floorLamp: ReturnType<typeof fitFloorLampLight> | undefined;
      const lampPoint = new THREE.Vector3();
      let lightingModeIndex = 0;
      let lightingTransition: gsap.core.Timeline | undefined;
      let layoutKey = '';

      function applyAppearance(animate = true) {
        const mode = daylightModes[lightingModeIndex];
        const { surfaces, light } = currentTheme.current;
        lightingTransition?.kill();
        lightingTransition = undefined;
        const duration = animate && !motionPreference.matches ? 1.15 : 0;

        const setValue = (target: object, values: Record<string, number>) => {
          if (!duration) {
            Object.assign(target, values);
            return;
          }
          lightingTransition?.to(target, { ...values, duration, ease: 'power2.inOut' }, 0);
        };
        const setColor = (target: import('three').Color, surface: string, illuminant?: string) => {
          const color = new THREE.Color(surface);
          if (illuminant) color.multiply(new THREE.Color(illuminant));
          setValue(target, { r: color.r, g: color.g, b: color.b });
        };

        if (duration) lightingTransition = gsap.timeline();
        for (const [name, color] of Object.entries(surfaces)) setColor(material(materials, name).color, color);
        setColor(material(materials, 'shelfBack').color, surfaces.shelfSide);
        setColor(scene.background as import('three').Color, surfaces.wall, mode.sky);
        setColor(fog.color, surfaces.wall, mode.sky);
        setColor(hemisphere.color, light.sky, mode.sky);
        setColor(hemisphere.groundColor, light.ground, mode.ground);
        setColor(keyLight.color, light.key, mode.key);
        setColor(fill.color, light.fill, mode.fill);
        setColor(windowLight.color, light.window, mode.name === 'Night' ? mode.sky : mode.key);
        if (floorLamp) {
          setColor(floorLamp.down.color, mode.lamp);
          setColor(floorLamp.spill.color, mode.lamp);
        }
        setValue(rendererInstance, { toneMappingExposure: mode.exposure * light.exposure });
        setValue(hemisphere, { intensity: mode.ambientIntensity * light.ambientGain });
        setValue(windowLight, { intensity: mode.windowIntensity * light.windowGain });
        setValue(keyLight, { intensity: mode.keyIntensity });
        setValue(keyLight.position, { x: mode.keyPosition[0], y: mode.keyPosition[1], z: mode.keyPosition[2] });
        setValue(fill, { intensity: mode.fillIntensity * light.fillGain });
        setValue(fill.position, light.fillOrigin === 'window'
          ? { x: view.mobile ? -2.35 : -6.5, y: 2.3, z: 1.7 }
          : { x: 3.3, y: 5.3, z: 3.4 });
        setValue(keyLight.shadow, { radius: mode.shadowRadius, intensity: mode.shadowIntensity });
        if (floorLamp) {
          setValue(floorLamp.down, { intensity: mode.lampIntensity * 0.64 });
          setValue(floorLamp.spill, { intensity: mode.lampIntensity * 0.26 });
          setValue(floorLamp.shade, { emissiveIntensity: mode.emissiveIntensity });
        }
      }

      function cycleLightingMode() {
        lightingModeIndex = (lightingModeIndex + 1) % daylightModes.length;
        const mode = daylightModes[lightingModeIndex];
        applyAppearance();
        lightingModeChange.current(mode.name);
      }
      cycleLighting.current = cycleLightingMode;
      refreshTheme.current = applyAppearance;

      function rebuild(mobile: boolean) {
        tint.clear();
        disposeGroup(world, materials);
        plants = [];
        assetAnchors = {};
        layoutKey = mobile ? 'mobile' : 'desktop';

        keyLight.shadow.mapSize.setScalar(view.width < 1024 ? 1024 : 2048);
        keyLight.target.position.set(mobile ? 0.2 : 2.45, mobile ? 3.6 : 2.5, -0.6);
        if (furniture) {
          arrangeFurniture(THREE, furniture, mobile, FLOOR_TOP);
          registerPetChair(false);
        }
        fitBackdrop = addRoom(THREE, world, mobile, materials);
        shelves = addObjects(THREE, world, mobile, materials, plants, assetAnchors, shelfContents);
        applyAppearance(false);
        if (plantAssetRoot && assetAnchors.plant) assetAnchors.plant.add(plantAssetRoot);
        if (gunther) assetAnchors.penguin?.add(gunther.root);
        mountTelephone();
        placeSpeaker();
        const petAnchor = assetAnchors.penguin!;
        petShadow.position.set(petAnchor.position.x, FLOOR_TOP + 0.001, petAnchor.position.z + 0.15);
        updateAnchors();
      }

      function updateAnchors() {
        scene.updateMatrixWorld(true);
        const nextAnchors: ScreenAnchors = {};
        sceneObjects.forEach(({ id }) => {
          if (id === 'contact') return;
          const [x, y, z] = scenePoint(id, view.mobile);
          const point = new THREE.Vector3(x, y, z);
          if (id === 'artwork') {
            const frame = world.getObjectByName('artwork-frames')?.children[1];
            if (frame) {
              const bounds = new THREE.Box3().setFromObject(frame, true);
              bounds.getCenter(point);
              if (view.width < 768) point.x = bounds.max.x;
            }
          }
          point.project(camera);
          nextAnchors[id] = {
            left: `${((point.x + 1) / 2) * 100}%`,
            top: `${((1 - point.y) / 2) * 100}%`,
          };
        });
        setAnchors(nextAnchors);
        updateMovingAnchors();
      }

      function updateMovingAnchors() {
        if (floorLamp && lampButton.current) {
          floorLamp.down.getWorldPosition(lampPoint).project(camera);
          lampButton.current.hidden = false;
          lampButton.current.style.left = `${(lampPoint.x + 1) * 50}%`;
          lampButton.current.style.top = `${(1 - lampPoint.y) * 50}%`;
        }
        if (speaker && speakerButton.current && speakerBounds) {
          speakerBounds.getCenter(speakerPoint);
          speakerPoint.y = speakerBounds.max.y;
          speakerPoint.project(camera);
          speakerButton.current.hidden = false;
          speakerButton.current.style.left = `${(speakerPoint.x + 1) * 50}%`;
          speakerButton.current.style.top = `${(1 - speakerPoint.y) * 50}%`;
        }
        const button = telephoneButton.current;
        if (!button) return;
        phonePoint.set(...scenePoint('contact', view.mobile)).project(camera);
        button.style.left = `${((phonePoint.x + 1) / 2) * 100}%`;
        button.style.top = `${((1 - phonePoint.y) / 2) * 100}%`;
      }

      let reading: ReturnType<typeof animateBook> | null = null;
      let pointedBook: import('three').Object3D | undefined;
      bookControls.current = {
        open(id) {
          if (reading || !bookPage.current) return false;
          const rows = world.getObjectByName('books')?.children.filter(row => row.userData.portfolioId === id);
          if (!rows?.length) return false;
          const anchor = new THREE.Vector3(...scenePoint(id,view.mobile));
          const distance = (row: import('three').Object3D) => row.children[0].getWorldPosition(new THREE.Vector3()).distanceToSquared(anchor);
          const row = rows.reduce((best,r)=>distance(r)<distance(best)?r:best);
          const book = pointedBook?.parent && rows.includes(pointedBook.parent) ? pointedBook : row.children[Math.floor(row.children.length/2)];
          pointedBook = undefined;
          showHover(null);
          tint.clear();
          reading = animateBook(THREE,scene,camera,book,bookPage.current,view.width,view.height,motionPreference.matches,
            ()=>onBookPhase('open'),()=>{reading=null;targetCameraX=camera.position.x-(view.mobile ? -1.45 : 0);onBookPhase('returned');});
          return true;
        },
        close() { reading?.close(); }
      };
      let shadowElapsed = 0;
      let slowFrames = 0;
      function resize() {
        const width = Math.max(1, sceneHost.clientWidth);
        const height = Math.max(1, sceneHost.clientHeight);
        if (width !== view.width || height !== view.height) reading?.cancel();
        view.width = width;
        view.height = height;
        view.mobile = width < 1024 && height > width;
        const aspect = width / height;
        camera.aspect = aspect;
        const phone = width < 768;
        const tablet = width >= 768 && width < 1024;
        const smallDesktop = width >= 1024 && width < 1280;
        camera.fov = view.mobile ? (phone ? 39 : 35) : width < 1024 ? 36 : 32;
        camera.zoom = view.mobile ? 0.96 : smallDesktop ? 0.98 : 1;
        // Fit the compact phone composition to its measured width instead of
        // reserving the larger portrait-tablet margin on narrow screens.
        const sceneHalfWidth = view.mobile ? (phone ? 3.85 : 4.4) : 6.9;
        const fitDistance = 1.8 + sceneHalfWidth * camera.zoom / (aspect * Math.tan(camera.fov * Math.PI / 360));
        const distance = Math.max(view.mobile ? 19.2 : 17.2, fitDistance);
        const centerX = view.mobile ? -1.45 : 0;
        view.cameraTargetY = view.mobile ? (phone ? 3.8 : 4.6) : 2.8;
        camera.position.set(centerX, view.mobile ? 6.0 : 4.65, distance);
        camera.lookAt(centerX, view.cameraTargetY, 0);
        frameStore.getState().setDpr(Math.min(window.devicePixelRatio || 1, phone ? 1.15 : tablet ? 1.3 : 1.5));
        slowFrames = 0;
        rendererInstance.shadowMap.autoUpdate = width >= 1280;
        rendererInstance.shadowMap.needsUpdate = true;
        keyLight.shadow.mapSize.setScalar(width < 1024 ? 1024 : 2048);
        handlePointerLeave();
        camera.updateMatrixWorld();
        camera.updateProjectionMatrix();
        floor = new GuntherFloor(view.mobile, aspect);
        brain?.resize(floor);
        frameStore.getState().setSize(width, height);
        if (layoutKey !== (view.mobile ? 'mobile' : 'desktop')) rebuild(view.mobile);
        else updateAnchors();
        fitBackdrop(aspect);
        const windowX = (view.mobile ? -4.3 : -5.35) * aspect;
        const windowY = view.mobile ? 5.7 : 3.65;
        windowLight.position.set(windowX - 3, windowY + 4.2, 6.4);
        windowLight.target.position.set(windowX, windowY, -1.325);
        windowLight.angle = view.mobile ? 0.33 : 0.46;
      }

      const raycaster = new THREE.Raycaster();
      const pointer = new THREE.Vector2();

      const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -FLOOR_TOP);
      const floorCursor = new THREE.Vector3();
      const opening = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.33);
      const openingPoint = new THREE.Vector3();
      function readPointer(event: MouseEvent) {
        const bounds = rendererInstance.domElement.getBoundingClientRect();
        pointer.set((event.clientX - bounds.left) / bounds.width * 2 - 1,
          1 - (event.clientY - bounds.top) / bounds.height * 2);
      }

      function pick() {
        raycaster.setFromCamera(pointer, camera);
        const hit = furniture ? raycaster.intersectObjects([world,furniture], true)[0] : raycaster.intersectObject(world,true)[0];
        let target: HoverTarget | null = null;
        let object: import('three').Object3D | null = hit?.object ?? null;
        while (object) {
          if (object === gunther?.root) return { id: null, lamp: false, pet: true, target: null };
          if (object.userData.hoverTarget) target ??= shelfContents.get(object) ?? object;
          if (object === floorLamp?.lamp) return { id: null, lamp: true, target };
          if (object.userData.portfolioId) {
            return { id: object.userData.portfolioId as SceneObjectId, lamp: false, target };
          }
          object = object.parent;
        }
        // Hit the interior opening in the spaces between books. A nearer
        // opaque mesh (such as the penguin) still occludes the compartment.
        if (raycaster.ray.intersectPlane(opening, openingPoint) &&
          (!hit || raycaster.ray.origin.distanceTo(openingPoint) <= hit.distance)) {
          const shelf = shelves.find(s => s.action && openingPoint.x >= s.left && openingPoint.x <= s.right &&
            openingPoint.y >= s.bottom && openingPoint.y <= s.top);
          if (shelf?.action) return { id: shelf.action, lamp: false, target: shelf.contents };
        }
        return null;
      }

      function showHover(hit: ReturnType<typeof pick>) {
        petHovered = hit?.pet === true;
        petButton.current?.classList.toggle('is-hovered', petHovered);
        tint.select(hit?.target ?? null);
        hoverChange.current(hit?.id ?? null);
        setLampHovered(hit?.lamp ?? false);
        rendererInstance.domElement.style.cursor = hit ? 'pointer' : 'default';
      }

      let needsPick = false;
      const followMouse = (event: PointerEvent) => {
        if (reading) return;
        const canPan = event.pointerType === 'mouse' && mouseAvailable.matches && !motionPreference.matches;
        const horizontal = 2 * event.clientX / sceneHost.clientWidth - 1;
        targetCameraX = canPan ? THREE.MathUtils.clamp(horizontal, -1, 1) * 0.68 : 0;
      };
      const handlePointerMove = (event: PointerEvent) => {
        readPointer(event);
        trackingHover = event.pointerType !== 'touch';
        needsPick = trackingHover;
        raycaster.setFromCamera(pointer, camera);
        brain?.pointAt(trackingHover && event.target === rendererInstance.domElement
          ? raycaster.ray.intersectPlane(floorPlane, floorCursor) : null);
        if (!trackingHover) showHover(null);
      };
      const handlePointerLeave = () => {
        trackingHover = false;
        brain?.pointAt(null);
        targetCameraX = 0;
        showHover(null);
      };
      const rememberBook = (event: PointerEvent) => {
        if (reading) return;
        readPointer(event);
        raycaster.setFromCamera(pointer,camera);
        let object: import('three').Object3D | undefined = raycaster.intersectObject(world,true)[0]?.object;
        while(object && !object.userData.bookVolume) object = object.parent ?? undefined;
        pointedBook = object;
      };
      const handleClick = (event: MouseEvent) => {
        if (reading) return;
        if (event.target instanceof Element && event.target.closest('.scene-hotspot, .floor-lamp-hotspot, .gunther-button')) return;
        readPointer(event);
        const hit = pick();
        if (hit?.pet) brain?.pet();
        else if (hit?.lamp) cycleLighting.current();
        else if (hit?.id) activate.current(hit.id);
      };

      const stage = sceneHost.parentElement!;
      stage.addEventListener('pointermove', followMouse);
      stage.addEventListener('pointerleave', handlePointerLeave);
      sceneHost.addEventListener('pointermove', handlePointerMove);
      sceneHost.addEventListener('pointerleave', handlePointerLeave);
      sceneHost.addEventListener('pointercancel', handlePointerLeave);
      window.addEventListener('blur', handlePointerLeave);
      sceneHost.addEventListener('pointerdown', rememberBook);
      sceneHost.addEventListener('click', handleClick);

      const resizeObserver = new ResizeObserver(resize);
      const petShadow = addPetShadow(THREE, scene);
      resizeObserver.observe(sceneHost);

      if (!motionPreference.matches) {
        animation = gsap.fromTo(rendererInstance.domElement, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.8, ease: 'power2.out' });
      }

      const startedAt = performance.now();
      const petCenter = new THREE.Vector3();
      const petTop = new THREE.Vector3();
      let lastPetTransform = '';
      let lastLabelOffset = '';
      let petPickIn = 0;
      function updatePet(delta: number, reduced: boolean) {
        const anchor = assetAnchors.penguin;
        const button = petButton.current;
        if (!gunther || !brain || !anchor || !button) return;
        const near = petHovered || petFocused.current;
        brain.tick(delta, daylightModes[lightingModeIndex].name === 'Night', reduced, near);
        anchor.position.set(brain.position.x, FLOOR_TOP + brain.position.y, brain.position.z);
        if (button.dataset.action !== brain.action) button.dataset.action = brain.action;
        const posture = brain.action === 'perch' || brain.action === 'sleep' || brain.action === 'sit' ? 0.79 : 1;
        petCenter.copy(anchor.position);
        petCenter.y += gunther.root.position.y + 0.86 * posture;
        petCenter.project(camera);
        petTop.copy(anchor.position);
        petTop.y += gunther.root.position.y + 1.72 * posture;
        petTop.project(camera);
        const height = (petTop.y - petCenter.y) * view.height / 2;
        const clamp = THREE.MathUtils.clamp;
        const gazeX = clamp((pointer.x - petCenter.x) * view.width / (1.25 * height), -1, 1);
        const gazeY = clamp((pointer.y - petCenter.y) * view.height / (2 * height), -1, 1);
        const happy = gunther.update(delta, reduced, near, trackingHover ? gazeX : 0,
          trackingHover ? gazeY : 0, brain, trackingHover);
        petShadow.position.set(anchor.position.x, FLOOR_TOP + 0.001, anchor.position.z + 0.12);
        petShadow.rotation.z = -brain.yaw;
        // A walking pet can enter or leave a stationary cursor. Only repeat
        // the mesh pick close to his projected silhouette.
        petPickIn -= delta;
        if (trackingHover && petPickIn <= 0 && (petHovered || (
          Math.abs(pointer.x - petCenter.x) * view.width < 2.8 * height &&
          Math.abs(pointer.y - petCenter.y) * view.height < 3 * height))) {
          needsPick = true;
          petPickIn = 0.10;
        }
        const lift = gunther.root.position.y;
        petShadow.visible = true;
        petShadow.material.opacity = (0.58 - lift) * Math.max(0, 1 - brain.position.y / 0.65);
        petShadow.scale.setScalar(1 + lift * 0.7);
        if (happy !== wasHappy) {
          wasHappy = happy;
          setPetHappy(happy);
        }
        const x = Math.round((petCenter.x + 1) * view.width / 2);
        const y = Math.round((1 - petCenter.y) * view.height / 2);
        const transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
        const offset = `${Math.round(height)}px`;
        if (transform !== lastPetTransform) button.style.transform = lastPetTransform = transform;
        if (offset !== lastLabelOffset) button.style.setProperty('--pet-label-offset', lastLabelOffset = offset);
      }
      const render = (delta: number) => {
        if (disposed) return;
        if (view.width < 1280) {
          shadowElapsed += delta;
          if (shadowElapsed >= 1 / 12) {
            rendererInstance.shadowMap.needsUpdate = true;
            shadowElapsed = 0;
          }
          slowFrames = delta > 0.035 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
          if (slowFrames >= 22) {
            frameStore.getState().setDpr(Math.max(0.85, rendererInstance.getPixelRatio() - 0.2));
            slowFrames = 0;
          }
        }
        const now = performance.now();
        const reduceMotion = motionPreference.matches;
        if (reduceMotion || !mouseAvailable.matches) targetCameraX = 0;
        const centerX = view.mobile ? -1.45 : 0;
        if (!reading && camera.position.x !== centerX + targetCameraX) {
          const dampedX = THREE.MathUtils.damp(camera.position.x, centerX + targetCameraX, 5, delta);
          camera.position.x = reduceMotion || Math.abs(centerX + targetCameraX - dampedX) < 0.0005 ? centerX + targetCameraX : dampedX;
          camera.lookAt(centerX + (camera.position.x - centerX) * 0.14, view.cameraTargetY, 0);
          camera.updateMatrixWorld();
          updateMovingAnchors();
          needsPick = true;
        }
        if (!reading && needsPick && trackingHover) showHover(pick());
        needsPick = false;
        tint.update(delta, reduceMotion);
        if (!reduceMotion) mixers.forEach((mixer) => mixer.update(delta));
        updatePet(delta, reduceMotion);
        if (speaker && speakerLed) {
          speakerLed.intensity = THREE.MathUtils.damp(speakerLed.intensity, musicStatus.current.connected ? 0.6 : 0, 4, delta);
          speaker.rotation.z = musicStatus.current.playing && !reduceMotion ? Math.sin(now * 0.012) * 0.008 : 0;
        }
        if (!reduceMotion) {
          const elapsed = (now - startedAt) / 1000;
          plants.forEach((plant, index) => { plant.rotation.z = Math.sin(elapsed * 0.42 + index) * 0.012; });
        }
      };
      const frameStore = loop.start(render);
      resize();

      const loader = new GLTFLoader();
      const basePath = (process.env.NEXT_PUBLIC_BASE_PATH ?? '').replace(/\/$/, '');
      let furnitureSettled = false;
      function registerPetChair(spawn: boolean) {
        const chair = furniture?.getObjectByName('Seat');
        if (brain && chair?.visible) {
          // Sample the curved cushion at its front-center, clear of the backrest.
          const probe = chair.localToWorld(new THREE.Vector3(0, 1, 0.20));
          const surface = new THREE.Raycaster(probe, new THREE.Vector3(0,-1,0)).intersectObject(chair,false)[0];
          if (surface) {
            const lipProbe = chair.localToWorld(new THREE.Vector3(0, 1, 0.50));
            const lip = new THREE.Raycaster(lipProbe, new THREE.Vector3(0,-1,0)).intersectObject(chair,false)[0];
            brain.registerChair(surface.point.x, surface.point.z, surface.point.y - FLOOR_TOP,
              chair.rotation.y, spawn, (lip ?? surface).point.y - FLOOR_TOP);
          }
        }
      }
      function startPet() {
        if (!gunther || brain || !furnitureSettled) return;
        brain = new GuntherBrain(floor);
        registerPetChair(true);
        gunther.root.visible = true;
        greetPet.current = () => brain?.pet();
        needsPick = true;
        setPetReady(true);
      }
      loader.loadAsync(`${basePath}/models/reading-corner.glb`).then(({ scene: pieces }) => {
        if (disposed) { disposeImportedAsset(pieces); return; }
        furniture = pieces;
        arrangeFurniture(THREE, pieces, view.mobile, FLOOR_TOP);
        scene.add(pieces);
        registerPetChair(false);
        floorLamp = fitFloorLampLight(THREE,pieces);
        applyAppearance(false);
        updateMovingAnchors();
      }).catch((error: unknown) => console.error('Unable to load the reading corner.', error)).finally(() => {
        if (disposed) return;
        furnitureSettled = true;
        startPet();
      });

      function placeSpeaker() {
        if (!speaker) return;
        const [x, y] = scenePoint('artwork', view.mobile);
        const scale = view.mobile ? ARTWORK_SCALE_MOBILE : 1;
        speaker.position.set(
          x - (view.mobile ? 0.18 : 0.36),
          y,
          -0.80,
        );
        speaker.scale.setScalar(scale);
        const shelfSurface = world.getObjectByName('speaker-shelf-surface');
        if (!shelfSurface) return;

        scene.updateMatrixWorld(true);
        const shelfBounds = new THREE.Box3().setFromObject(shelfSurface, true);
        const bounds = new THREE.Box3().setFromObject(speaker, true);
        if (shelfBounds.isEmpty() || bounds.isEmpty()) return;

        speaker.position.y += shelfBounds.max.y - bounds.min.y;
        scene.updateMatrixWorld(true);
        speakerBounds = new THREE.Box3().setFromObject(speaker, true);
        updateMovingAnchors();
      }
      loader.loadAsync(`${basePath}/models/speaker.glb`).then(({ scene: model }) => {
        if (disposed) { disposeImportedAsset(model); return; }
        markImportedModel(model);
        speaker = new THREE.Group();
        speaker.add(createFittedAssetRoot(THREE, model, SPEAKER_TARGET_HEIGHT, 0, 0, false));
        speaker.name = 'office-speaker';
        speakerLed = new THREE.PointLight('#e4bd6d', 0, 0.7);
        speakerLed.position.set(0, SPEAKER_TARGET_HEIGHT * 0.48, 0.24); speaker.add(speakerLed);
        scene.add(speaker); placeSpeaker();
      }).catch((error: unknown) => console.error('Unable to load the speaker.', error));

      function mountTelephone() {
        const anchor = assetAnchors.telephone;
        if (!anchor || !telephoneAsset) return;
        const [x] = scenePoint('contact', view.mobile);
        const compartment = shelves.find(shelf => shelf.contents.includes(anchor))!;
        anchor.add(telephoneAsset);
        telephoneAsset.rotation.y = -0.10;
        fitOnShelf(THREE, telephoneAsset, compartment, x);
      }

      function loadModel(file: string, kind: 'plant' | 'penguin', targetHeight: number, groundOffset = 0, rotationY = 0) {
        loader.load(`${basePath}/models/${file}`, (gltf) => {
          if (disposed) {
            disposeImportedAsset(gltf.scene);
            return;
          }

          markImportedModel(gltf.scene);
          const fittedRoot = createFittedAssetRoot(THREE, gltf.scene, targetHeight, groundOffset, rotationY, kind === 'penguin');
          if (kind === 'plant') {
            plantAssetRoot = fittedRoot;
            tint.clear();
            assetAnchors.plant?.add(fittedRoot);
            needsPick = true;
          } else {
            gunther = createGunther(THREE, fittedRoot);
            assetAnchors.penguin?.add(gunther.root);
            gunther.root.visible = false;
            startPet();
          }
          if (gltf.animations.length) {
            const mixer = new THREE.AnimationMixer(gltf.scene);
            gltf.animations.forEach((clip) => mixer.clipAction(clip).play());
            mixers.push(mixer);
          }
        }, undefined, (error) => {
          console.error(`Unable to load the ${kind} model.`, error);
        });
      }
      loadModel('indoor_plant.glb', 'plant', 1.65, -0.0625);
      loadModel('gunther.glb', 'penguin', 1.6);
      loader.loadAsync(`${basePath}/models/sfm_telephone.glb`).then(({ scene: model }) => {
        if (disposed) {
          disposeImportedAsset(model);
          return;
        }
        tint.clear();
        markImportedModel(model);
        const phoneGlow = new THREE.Color('#ffdc58');
        model.traverse((object) => {
          const mesh = object as import('three').Mesh<import('three').BufferGeometry, import('three').MeshStandardMaterial>;
          if (mesh.isMesh) mesh.material.userData.hoverEmission = phoneGlow;
        });
        telephoneAsset = model;
        mountTelephone();
        needsPick = true;
      }).catch((error: unknown) => console.error('Unable to load the telephone model.', error));

      cleanupThree = () => {
        reading?.cancel();
        bookControls.current = null;
        sceneHost.removeEventListener('pointerdown',rememberBook);
        resizeObserver.disconnect();
        stage.removeEventListener('pointermove', followMouse);
        stage.removeEventListener('pointerleave', handlePointerLeave);
        sceneHost.removeEventListener('pointermove', handlePointerMove);
        sceneHost.removeEventListener('pointerleave', handlePointerLeave);
        sceneHost.removeEventListener('click', handleClick);
        sceneHost.removeEventListener('pointercancel', handlePointerLeave);
        window.removeEventListener('blur', handlePointerLeave);
        animation?.kill();
        lightingTransition?.kill();
        cycleLighting.current = () => {};
        refreshTheme.current = undefined;
        windowLight.map?.dispose();
        windowLight.dispose();
        keyLight.dispose();
        occlusion.cubby.dispose();
        occlusion.plinth.dispose();
        tint.clear();
        disposeGroup(world, materials);
        woodGrain.dispose();
        if (plantAssetRoot) disposeImportedAsset(plantAssetRoot);
        greetPet.current = () => {};
        if (gunther) disposeImportedAsset(gunther.root);
        floorLamp?.down.dispose();
        if (furniture) disposeImportedAsset(furniture);
        if (telephoneAsset) disposeImportedAsset(telephoneAsset);
        if (speaker) disposeImportedAsset(speaker);
        speakerLed?.dispose();
        petShadow.geometry.dispose();
        petShadow.material.map?.dispose();
        petShadow.material.dispose();
        mixers.forEach((mixer) => mixer.stopAllAction());
        materials.forEach((material) => material.dispose());
        scene.clear();
      };
    }).catch((error: unknown) => {
      console.error('The 3D office could not be initialized.', error);
      setSceneUnavailable(true);
    });

    return () => {
      disposed = true;
      cleanupThree();
      closeFrameLoop?.();
      renderer?.domElement.remove();
      renderer?.dispose();
    };
  }, [bookControls, bookPage, onBookPhase]);

  return (
    <div className="room-three" ref={host} aria-label="Interactive 3D office scene">
      {sceneUnavailable && <p className="scene-fallback" role="status">Use the Menu to explore the office.</p>}
      <div className={`scene-hotspots${showHints ? ' has-hints' : ''}`} role="group" aria-label="Interactive objects in the office">
        <button
          ref={petButton}
          className="gunther-button"
          type="button"
          hidden={!petReady}
          data-happy={petHappy}
          aria-label="Pet Gunther the penguin"
          onFocus={event => { petFocused.current = event.currentTarget.matches(':focus-visible'); }}
          onBlur={() => { petFocused.current = false; }}
          onClick={() => greetPet.current()}
        >
          <span className="gunther-dream" aria-hidden="true"><i>z</i><i>z</i><i>Z</i></span>
          <span className="gunther-name" aria-hidden="true">GUNTHER</span>
        </button>
        <span className="sr-only" role="status">{petHappy ? 'Gunther is happy!' : ''}</span>
        {sceneObjects.map(({ id, label, objectName }, index) => (
          <button
            key={id}
            ref={id === 'contact' ? telephoneButton : undefined}
            className={`scene-hotspot${['about', 'projects', 'skills', 'resume'].includes(id) ? ' books-hotspot' : ''}${hoveredObject === id ? ' is-hovered' : ''}`}
            type="button"
            style={anchors[id]}
            aria-label={`Open ${label} from the ${objectName.toLowerCase()}`}
            aria-haspopup="dialog"
            aria-controls="object-dialog"
            onPointerEnter={() => onHoverChange(id)}
            onPointerLeave={() => onHoverChange(null)}
            onFocus={() => onHoverChange(id)}
            onBlur={() => onHoverChange(null)}
            onClick={() => onActivate(id)}
          >
            <span className="hotspot-ring" aria-hidden="true" />
            {(showHints || hoveredObject === id) && <span className="scene-hotspot__label" data-number={index + 1}>{label}</span>}
          </button>
        ))}
        <button ref={speakerButton} hidden type="button" className="floor-lamp-hotspot speaker-hotspot"
          aria-label="Open music player" onClick={onSpeakerClick}>
          <span className="floor-lamp-hotspot__ring" aria-hidden="true" />
          <span className="floor-lamp-tooltip">SPEAKER ? MUSIC</span>
        </button>
        <button
          className={`floor-lamp-hotspot${lampHovered ? ' is-hovered' : ''}`}
          type="button"
          ref={lampButton}
          hidden
          aria-label="Floor lamp – change the light"
          onPointerEnter={() => setLampHovered(true)}
          onPointerLeave={() => setLampHovered(false)}
          onFocus={() => setLampHovered(true)}
          onBlur={() => setLampHovered(false)}
          onClick={() => cycleLighting.current()}
        >
          <span className="floor-lamp-hotspot__ring" aria-hidden="true" />
          <span className="floor-lamp-tooltip">FLOOR LAMP – CHANGE THE LIGHT</span>
        </button>
      </div>
    </div>
  );
}

type Materials = Map<string, import('three').MeshStandardMaterial>;

function createMaterials(THREE: typeof import('three')): Materials {
  const palette: Record<string, string> = {
    ...defaultOfficeTheme.surfaces, shelfBack: defaultOfficeTheme.surfaces.shelfSide, decorTrim: '#937a48',
    cork: '#a27f61', corkFrame: '#695645', paper: '#e8ddca', paper2: '#cebea5',
    wine: '#70414c', red: '#a45f54', green: '#66765a', blue: '#455b76', teal: '#4d7978',
    cream: '#f0e8dc', dark: '#262524', penguinNavy: '#172344', gold: '#b89a59', pot: '#b68062',
    leaf: '#567d32', leafLight: '#85a741', leafDark: '#385725', phone: '#df8d82',
    beak: '#f1c13d',
    glow: '#f5ddb1',
  };
  const materials: Materials = new Map();
  Object.entries(palette).forEach(([name, color]) => {
    materials.set(name, new THREE.MeshStandardMaterial({
      color,
      roughness: name === 'phone' || name === 'gold' ? 0.5 : 0.88,
      metalness: name === 'gold' ? 0.32 : 0,
    }));
  });
  return materials;
}

function material(materials: Materials, name: string) {
  return materials.get(name)!;
}

function box(
  THREE: typeof import('three'), parent: import('three').Object3D,
  position: [number, number, number], size: [number, number, number],
  surface: import('three').Material, castShadow = true, receiveShadow = true,
) {
  const geometry = new THREE.BoxGeometry(...size);
  if (surface.userData.woodGrain) mapWoodGrain(geometry, size[1] > size[0]);
  const mesh = new THREE.Mesh(geometry, surface);
  mesh.position.set(...position);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  parent.add(mesh);
  return mesh;
}

function cylinder(
  THREE: typeof import('three'), parent: import('three').Object3D,
  position: [number, number, number], radiusTop: number, radiusBottom: number, height: number,
  surface: import('three').Material, radialSegments = 12,
) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radialSegments), surface);
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function sphere(
  THREE: typeof import('three'), parent: import('three').Object3D,
  position: [number, number, number], size: [number, number, number], surface: import('three').Material,
  segments = 16,
) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, segments, Math.max(8, Math.round(segments * 0.65))), surface);
  mesh.position.set(...position);
  mesh.scale.set(...size);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function plane(
  THREE: typeof import('three'), parent: import('three').Object3D,
  position: [number, number, number], size: [number, number], surface: import('three').Material,
) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(...size), surface);
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addObjectGroup(
  THREE: typeof import('three'), parent: import('three').Object3D, id: SceneObjectId,
  point: readonly [number, number, number], hoverTarget = true,
) {
  const group = new THREE.Group();
  group.name = id;
  group.userData.portfolioId = id;
  group.userData.hoverTarget = hoverTarget;
  group.position.set(...point);
  parent.add(group);
  return group;
}

function makeCanvasTexture(THREE: typeof import('three'), kind: 'cork' | 'art' | 'chess') {
  const canvas = document.createElement('canvas');
  canvas.width = kind === 'chess' ? 512 : 768;
  canvas.height = kind === 'chess' ? 512 : 512;
  const context = canvas.getContext('2d')!;

  if (kind === 'cork') {
    context.fillStyle = '#ad7b4e'; context.fillRect(0, 0, 768, 512);
    for (let index = 0; index < 650; index += 1) {
      const shade = index % 2 ? '#d1a46c' : '#764f34';
      context.fillStyle = shade; context.globalAlpha = 0.16;
      context.fillRect(Math.random() * 768, Math.random() * 512, 2 + Math.random() * 5, 2 + Math.random() * 3);
    }
    context.globalAlpha = 1;
    context.fillStyle = '#3c3024'; context.font = 'bold 24px Arial'; context.fillText('FIND THE THREAD', 32, 45);
    const colors = ['#eadcc2', '#d7d4b7', '#e4d1b2', '#e9dfca', '#d5d0ba', '#eddfc5'];
    colors.forEach((color, index) => {
      const x = 30 + (index % 3) * 236; const y = 70 + Math.floor(index / 3) * 194;
      context.fillStyle = '#543b28'; context.fillRect(x + 5, y + 8, 210, 145);
      context.fillStyle = color; context.fillRect(x, y, 210, 145);
      context.fillStyle = ['#c55f4e', '#5e7b80', '#d69d43'][index % 3];
      context.beginPath(); context.arc(x + 106, y + 12, 7, 0, Math.PI * 2); context.fill();
      context.fillStyle = '#514535'; context.fillRect(x + 18, y + 44, 150, 5);
      context.fillStyle = '#897960'; context.fillRect(x + 18, y + 65, 166, 4);
      context.fillRect(x + 18, y + 82, 124, 4); context.fillRect(x + 18, y + 104, 155, 4);
    });
  } else if (kind === 'chess') {
    context.fillStyle = '#d9bd85'; context.fillRect(0, 0, 512, 512);
    for (let row = 0; row < 8; row += 1) for (let column = 0; column < 8; column += 1) {
      if ((row + column) % 2 === 0) { context.fillStyle = '#453326'; context.fillRect(column * 64, row * 64, 64, 64); }
    }
    context.strokeStyle = '#e9d7aa'; context.lineWidth = 10; context.strokeRect(5, 5, 502, 502);
  } else {
    context.fillStyle = '#d9cfb8'; context.fillRect(0, 0, 768, 512);
    context.fillStyle = '#c3b097'; context.fillRect(26, 26, 716, 460);
    const gradient = context.createLinearGradient(30, 50, 700, 430);
    gradient.addColorStop(0, '#31505b'); gradient.addColorStop(0.53, '#c5815b'); gradient.addColorStop(1, '#eee0bd');
    context.fillStyle = gradient; context.fillRect(48, 48, 672, 416);
    context.fillStyle = '#1f3032'; context.beginPath(); context.moveTo(48, 362); context.lineTo(245, 170); context.lineTo(360, 330); context.lineTo(482, 135); context.lineTo(720, 372); context.lineTo(720, 464); context.lineTo(48, 464); context.fill();
    context.fillStyle = '#e4ca91'; context.beginPath(); context.arc(542, 137, 44, 0, Math.PI * 2); context.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function textureMaterial(THREE: typeof import('three'), texture: import('three').Texture) {
  return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.96, side: THREE.DoubleSide });
}

function createFittedAssetRoot(
  THREE: typeof import('three'), asset: import('three').Object3D, targetHeight: number,
  groundOffset: number, rotationY: number, fitRestPose: boolean,
) {
  const root = new THREE.Group();
  root.rotation.y = rotationY;
  root.add(asset);
  root.updateMatrixWorld(true);
  // Use the resting vertices because the flippers' morph bounds extend below the feet.
  const bounds = new THREE.Box3().setFromObject(root, fitRestPose);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const scale = targetHeight / Math.max(size.y, 0.001);
  const feet = fitRestPose ? asset.getObjectByName('Feet') : undefined;
  const soleY = feet ? new THREE.Box3().setFromObject(feet, true).min.y : bounds.min.y;
  root.userData.preserveImportedAsset = true;
  root.position.set(-center.x * scale, -soleY * scale + groundOffset, -center.z * scale);
  root.scale.setScalar(scale);
  return root;
}

function markImportedModel(model: import('three').Object3D) {
  model.userData.preserveImportedAsset = true;
  model.traverse((object) => {
    const mesh = object as import('three').Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });
}

function fitOnShelf(
  THREE: typeof import('three'), object: import('three').Object3D,
  shelf: ShelfCompartment, x: number, left = shelf.left,
) {
  object.position.set(0, 0, 0);
  object.scale.setScalar(1);
  const bounds = new THREE.Box3().setFromObject(object, true);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const scale = Math.min((shelf.right - left - 0.035) / size.x,
    (shelf.top - shelf.surface - 0.045) / size.y, (SHELF_FRONT - SHELF_BACK - 0.1) / size.z);
  const halfWidth = size.x * scale / 2 + 0.0175;
  const centerX = THREE.MathUtils.clamp(x, left + halfWidth, shelf.right - halfWidth);
  object.scale.setScalar(scale);
  object.position.set(centerX - center.x * scale, shelf.surface - bounds.min.y * scale,
    SHELF_FRONT - 0.045 - bounds.max.z * scale);
}

function addRoom(THREE: typeof import('three'), world: import('three').Group, mobile: boolean, materials: Materials) {
  const wallWidth = mobile ? 18 : 40;
  const floorWidth = mobile ? 14 : 24;
  const roomHeight = mobile ? 26 : 16;
  const floorDepth = mobile ? 26 : 11;
  const floorZ = floorDepth / 2 - 2;
  const wall = box(THREE, world, [0, roomHeight / 2, -1.55], [wallWidth, roomHeight, 0.45], material(materials, 'wall'), false, true);
  const baseboard = box(THREE, world, [0, 0.23, -1.07], [wallWidth, 0.42, 0.38], material(materials, 'baseboard'));
  const floor = box(THREE, world, [0, FLOOR_TOP - 0.12, floorZ], [floorWidth, 0.24, floorDepth], material(materials, 'floor'));

  const floorRuns = [floor];
  for (let row = 0; row < Math.floor(floorDepth / 0.82); row += 1) {
    const z = -1.7 + row * 0.82;
    floorRuns.push(box(THREE, world, [0, -0.012, z], [floorWidth - 0.12, 0.016, 0.018], material(materials, 'floorLine'), false, true));
  }
  const seamCount = mobile ? 8 : 24;
  for (let seam = 1; seam < seamCount; seam += 1) {
    const x = -floorWidth / 2 + (floorWidth / seamCount) * seam;
    box(THREE, world, [x, -0.011, floorZ], [0.014, 0.015, floorDepth - 0.2], material(materials, 'floorLine'), false, true);
  }
  return (aspect: number) => {
    // Cover the back of the view plus a margin for the camera's lateral travel.
    const span = 14 * aspect + 3;
    wall.scale.x = baseboard.scale.x = Math.max(1, span / wallWidth);
    floorRuns.forEach(mesh => { mesh.scale.x = Math.max(1, span / floorWidth); });
    mapFloorOcclusion(floor, mobile ? 0.18 : 3.1, mobile ? 3.8 : 6.1);
  };
}

function addObjects(
  THREE: typeof import('three'), world: import('three').Group, mobile: boolean, materials: Materials,
  plants: import('three').Group[],
  assetAnchors: SceneAssetAnchors, shelfContents: WeakMap<import('three').Object3D, import('three').Object3D[]>,
) {
  const poster = new THREE.Group();
  poster.position.set(mobile ? -1.58 : -5.25, mobile ? 6.55 : 4.14, -1.185);
  world.add(poster);
  addPoster(THREE, poster);

  const corkboard = new THREE.Group();
  corkboard.position.set(mobile ? 0.12 : -3.45, mobile ? 6.2 : 4.12, -1.12);
  world.add(corkboard);
  addCorkboard(THREE, corkboard, materials);

  const artwork = addObjectGroup(THREE, world, 'artwork', scenePoint('artwork', mobile), false);
  if (mobile) {
    artwork.scale.setScalar(ARTWORK_SCALE_MOBILE);
  }
  addTopShelf(THREE, artwork, materials, plants, assetAnchors, shelfContents);

  const shelves = addYellowBookcase(THREE, world, mobile, materials);

  const painting = addObjectGroup(THREE, world, 'pintura', [0, 0, 0]);
  const chessboard = new THREE.Group();
  painting.add(chessboard);
  addChessboard(THREE, chessboard, materials);

  const skills = new THREE.Group();
  skills.name = 'books';
  // The book geometry uses an origin independent of the navigation hotspots.
  skills.position.set(mobile ? 0.5 : 4.0, mobile ? 1.83 : 2.28, 0.38);
  world.add(skills);
  addBooks(THREE, skills, materials, mobile);

  const contact = addObjectGroup(THREE, world, 'contact', [0, 0, 0]);
  assetAnchors.telephone = contact;

  addPenguin(THREE, world, mobile, assetAnchors);

  const center = new THREE.Vector3();
  function compartmentAt(x: number, y: number) {
    return shelves.find(s => x >= s.left && x <= s.right && y >= s.bottom && y <= s.top);
  }
  function register(object: import('three').Object3D, action: SceneObjectId, shelf?: ShelfCompartment) {
    if (!shelf) return;
    object.userData.portfolioId = action;
    shelf.contents.push(object);
    shelf.action = action;
    shelfContents.set(object, shelf.contents);
  }
  world.updateMatrixWorld(true);
  for (const action of ['about', 'projects', 'resume'] as const) {
    const [x, y] = scenePoint(action, mobile);
    const assigned = compartmentAt(x, y);
    if (assigned) assigned.action = action;
  }
  skills.children.forEach((row) => {
    new THREE.Box3().setFromObject(row).getCenter(center);
    const shelf = compartmentAt(center.x, center.y);
    register(row, shelf?.action ?? 'skills', shelf);
  });
  const [chessX, chessY] = scenePoint('pintura', mobile);
  const chessShelf = compartmentAt(chessX, chessY)!;
  // The mobile cubby shares its left side with books.
  fitOnShelf(THREE, chessboard, chessShelf, chessX, mobile ? 0.59 : chessShelf.left);
  register(painting, 'pintura', chessShelf);
  const [phoneX, phoneY] = scenePoint('contact', mobile);
  register(contact, 'contact', compartmentAt(phoneX, phoneY));
  return shelves;
}

function addPoster(THREE: typeof import('three'), group: import('three').Group) {
  const basePath = (process.env.NEXT_PUBLIC_BASE_PATH ?? '').replace(/\/$/, '');
  const artwork = new THREE.TextureLoader().load(`${basePath}/media/room-on-fire-poster.webp`);
  artwork.colorSpace = THREE.SRGBColorSpace;
  artwork.anisotropy = 4;

  const geometry = new THREE.PlaneGeometry(0.98, 1.45, 18, 24);
  const vertices = geometry.attributes.position;
  for (let index = 0; index < vertices.count; index += 1) {
    const x = vertices.getX(index);
    const y = vertices.getY(index);
    const wrinkle = Math.sin(x * 16 + y * 11) * 0.0025
      + Math.sin(y * 25 - x * 9) * 0.0018;
    const creaseDistance = (y - 0.35 * x - 0.1) / 0.13;
    const crease = Math.exp(-creaseDistance * creaseDistance) * 0.004;
    const edge = Math.pow(Math.abs(x) / 0.49, 6) * 0.006;
    vertices.setZ(index, wrinkle + crease + edge);
  }
  geometry.computeVertexNormals();

  const paper = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    map: artwork,
    roughness: 0.96,
    side: THREE.DoubleSide,
  }));
  paper.position.z = -0.13;
  paper.castShadow = true;
  paper.receiveShadow = true;
  group.add(paper);
}

function addCorkboard(THREE: typeof import('three'), group: import('three').Group, materials: Materials) {
  box(THREE, group, [0, 0, -0.12], [2.46, 1.4, 0.17], material(materials, 'corkFrame'));
  plane(THREE, group, [0, 0, -0.02], [2.31, 1.25], textureMaterial(THREE, makeCanvasTexture(THREE, 'cork')));
  box(THREE, group, [0, 0.71, -0.02], [2.6, 0.06, 0.22], material(materials, 'decorTrim'));
  for (let index = 0; index < 3; index += 1) {
    sphere(THREE, group, [-0.88 + index * 0.88, 0.48, 0.13], [0.045, 0.045, 0.04], material(materials, index === 1 ? 'red' : 'gold'), 10);
  }
}

function addTopShelf(
  THREE: typeof import('three'), group: import('three').Group, materials: Materials,
  plants: import('three').Group[], assetAnchors: SceneAssetAnchors,
  shelfContents: WeakMap<import('three').Object3D, import('three').Object3D[]>,
) {
  const depthScale = Math.max(Math.abs(group.scale.z), 0.001);
  const wallFrontZ = -1.325;
  const shelfMount = new THREE.Group();
  shelfMount.userData.hoverTarget = true;
  shelfMount.position.z = (wallFrontZ - group.position.z) / depthScale + 0.41;
  group.add(shelfMount);
  box(THREE, shelfMount, [0, -0.42, -0.05], [5.0, 0.22, 0.72], material(materials, 'shelf'));
  const speakerShelfSurface = box(THREE, shelfMount, [0, -0.3, -0.03], [5.03, 0.035, 0.76], material(materials, 'shelfLight'));
  speakerShelfSurface.name = 'speaker-shelf-surface';
  [-1.9, 1.9].forEach((x) => box(THREE, shelfMount, [x, -0.67, -0.35], [0.11, 0.5, 0.12], material(materials, 'shelfSide')));

  const plant = new THREE.Group();
  plant.userData.hoverTarget = true;
  const plantCenterZ = wallFrontZ + 0.48;
  plant.position.set(-1.72, -0.22, (plantCenterZ - group.position.z) / depthScale);
  group.add(plant);
  plants.push(plant);
  assetAnchors.plant = plant;

  const wallArt = new THREE.Group();
  wallArt.name = 'artwork-frames';
  wallArt.position.z = (wallFrontZ - group.position.z) / depthScale - 0.01;
  group.add(wallArt);
  addPictureFrame(THREE, wallArt, [1.18, TOP_SHELF_ART_BOTTOM_Y + 1.03 / 2, 0.12], 0.76, 1.03, materials, '#c9a46b', 'art');
  addPictureFrame(THREE, wallArt, [2.05, TOP_SHELF_ART_BOTTOM_Y + 0.88 / 2, 0.12], 0.62, 0.88, materials, '#e0c99c', 'art');
  const contents = [plant, ...wallArt.children];
  for (const part of [shelfMount, ...contents]) shelfContents.set(part, contents);
}

function addPictureFrame(
  THREE: typeof import('three'), parent: import('three').Object3D, position: [number, number, number],
  width: number, height: number, materials: Materials, frameColor: string, kind: 'art',
) {
  const frame = new THREE.Group(); frame.userData.hoverTarget = true; frame.position.set(...position); parent.add(frame);
  const frameMaterial = new THREE.MeshStandardMaterial({ color: frameColor, roughness: 0.68 });
  box(THREE, frame, [0, 0, -0.05], [width, height, 0.12], frameMaterial);
  box(THREE, frame, [0, 0, 0.018], [width - 0.12, height - 0.12, 0.035], material(materials, 'paper'));
  plane(THREE, frame, [0, 0, 0.04], [width - 0.2, height - 0.2], textureMaterial(THREE, makeCanvasTexture(THREE, kind)));
}

function addYellowBookcase(THREE: typeof import('three'), world: import('three').Group, mobile: boolean, materials: Materials) {
  const columns = mobile
    ? [
      { x: -1.15, width: 0.95, height: 3.55, rows: 3 },
      { x: -0.32, width: 0.82, height: 2.65, rows: 2 },
      { x: 0.5, width: 1.0, height: 4.55, rows: 4 },
      { x: 1.36, width: 0.96, height: 3.8, rows: 3 },
    ]
    : [
      { x: 1.15, width: 1.35, height: 4.3, rows: 4 },
      { x: 2.55, width: 1.12, height: 3.28, rows: 3 },
      { x: 3.75, width: 1.45, height: 6.02, rows: 5 },
      { x: 5.05, width: 1.35, height: 4.84, rows: 4 },
    ];
  const bottom = 0.18;
  const shelves: ShelfCompartment[] = [];
  columns.forEach(({ x, width, height, rows }, columnIndex) => {
    for (let row = 0; row < rows; row++) {
      shelves.push({
        left: x - width / 2 + 0.1, right: x + width / 2 - 0.1,
        bottom: bottom + height * row / rows + (row === 0 ? 0.07 : 0.0725),
        top: bottom + height * (row + 1) / rows - (row === rows - 1 ? 0.07 : 0.0525),
        surface: bottom + height * row / rows + (row === 0 ? 0.07 : 0.0525),
        contents: [],
      });
    }
    const frame = material(materials, 'shelf');
    const rear = material(materials, 'shelfSide');
    const back = box(THREE, world, [x, bottom + height / 2, -0.64],
      [width - 0.08, height - 0.08, 0.12], material(materials, 'shelfBack'), false);
    const uv = back.geometry.attributes.uv.clone();
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * rows);
    back.geometry.setAttribute('uv1', uv);
    box(THREE, world, [x - width / 2 + 0.045, bottom + height / 2, -0.16], [0.11, height, 0.86], frame);
    box(THREE, world, [x + width / 2 - 0.045, bottom + height / 2, -0.16], [0.11, height, 0.86], material(materials, 'shelfLight'));
    box(THREE, world, [x, bottom, -0.16], [width, 0.14, 0.86], frame);
    box(THREE, world, [x, bottom + height, -0.16], [width, 0.14, 0.86], material(materials, 'shelfLight'));
    for (let row = 1; row < rows; row += 1) {
      const y = bottom + (height / rows) * row;
      box(THREE, world, [x, y, -0.12], [width, 0.105, 0.9], frame);
      box(THREE, world, [x, y + 0.06, 0.31], [width - 0.08, 0.025, 0.18], material(materials, 'gold'), false, false);
    }
    box(THREE, world, [x + width / 2, bottom + 0.07, -0.13], [0.08, 0.32, 0.88], rear);
    if (columnIndex % 2 === 0) box(THREE, world, [x - width / 2, bottom + 0.08, -0.13], [0.08, 0.34, 0.88], rear);
  });
  box(THREE, world, [mobile ? 0.18 : 3.1, bottom - 0.12, -0.04], [mobile ? 3.8 : 6.1, 0.18, 1.03], material(materials, 'shelfSide'));
  return shelves;
}

function addChessboard(THREE: typeof import('three'), group: import('three').Group, materials: Materials) {
  box(THREE, group, [0, 0, -0.08], [1.0, 0.12, 0.86], material(materials, 'decorTrim'));
  const tilt = -0.14;
  const board = plane(THREE, group, [0, 0.06 + 0.39 * Math.cos(tilt), -0.30],
    [0.78, 0.78], textureMaterial(THREE, makeCanvasTexture(THREE, 'chess')));
  board.rotation.x = tilt;
  const ivory = material(materials, 'paper');
  const dark = material(materials, 'dark');
  for (let index = 0; index < 4; index += 1) {
    const x = -0.28 + (index % 2) * 0.19;
    const z = -0.01 + Math.floor(index / 2) * 0.18;
    cylinder(THREE, group, [x, 0.145, z], 0.055, 0.08, 0.17, index % 2 ? dark : ivory, 8);
    const crown = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.14, 8), index % 2 ? dark : ivory);
    crown.position.set(x, 0.30, z); crown.castShadow = true; group.add(crown);
  }
}

function addBooks(THREE: typeof import('three'), group: import('three').Group, materials: Materials, mobile: boolean) {
  if (mobile) {
    addBookRow(THREE, group, materials, -1.97, -1.58, ['wine', 'wine', 'red', 'red', 'paper2']);
    addBookRow(THREE, group, materials, -1.9, -0.415, ['red', 'paper2', 'wine', 'red']);
    addBookRow(THREE, group, materials, -1.9, 0.768, ['paper', 'paper2', 'cream', 'paper']);
    addBookRow(THREE, group, materials, -1.08, -1.58, ['green', 'green', 'teal', 'green']);
    addBookRow(THREE, group, materials, -1.08, -0.273, ['paper2', 'wine', 'wine', 'paper2']);
    addBookRow(THREE, group, materials, -0.48, -1.58, ['paper2', 'paper2', 'wine', 'wine', 'red']);
    addBookRow(THREE, group, materials, -0.48, -0.46, ['teal', 'blue', 'teal', 'green', 'paper2']);
    addBookRow(THREE, group, materials, -0.48, 0.678, ['paper2', 'paper2', 'wine', 'wine', 'paper2']);
    addBookRow(THREE, group, materials, -0.48, 1.815, ['wine', 'red', 'wine', 'paper2']);
    addBookRow(THREE, group, materials, 0.45, -1.58, ['red', 'red', 'paper2', 'paper2', 'wine']);
    addBookRow(THREE, group, materials, 0.45, -0.332, ['wine', 'paper2', 'red', 'paper2']);
  } else {
    addBookRow(THREE, group, materials, -3.36, -2.03, ['wine', 'wine', 'red', 'red', 'paper2', 'paper2']);
    addBookRow(THREE, group, materials, -3.36, -0.973, ['paper2', 'wine', 'wine', 'red', 'paper2', 'wine']);
    addBookRow(THREE, group, materials, -3.18, 0.102, ['red', 'paper2', 'wine', 'red', 'paper2']);
    addBookRow(THREE, group, materials, -3.18, 1.178, ['paper', 'paper2', 'cream', 'paper', 'paper2']);
    addBookRow(THREE, group, materials, -1.91, -2.03, ['green', 'green', 'teal', 'teal', 'green']);
    addBookRow(THREE, group, materials, -1.91, -0.955, ['paper2', 'paper2', 'wine', 'red', 'paper2']);
    addBookRow(THREE, group, materials, -1.91, 0.138, ['wine', 'red', 'wine', 'paper2', 'wine']);
    addBookRow(THREE, group, materials, -0.68, -2.03, ['paper2', 'paper2', 'wine', 'wine', 'red', 'paper2']);
    addBookRow(THREE, group, materials, -0.68, -0.844, ['teal', 'blue', 'teal', 'green', 'paper2', 'teal']);
    addBookRow(THREE, group, materials, -0.68, 0.361, ['paper2', 'paper2', 'paper2', 'wine', 'wine', 'paper2']);
    addBookRow(THREE, group, materials, -0.68, 1.565, ['wine', 'wine', 'red', 'wine', 'paper2', 'paper2']);
    addBookRow(THREE, group, materials, 0.68, -2.03, ['red', 'red', 'paper2', 'paper2', 'wine']);
    addBookRow(THREE, group, materials, 0.68, -0.838, ['paper2', 'paper2', 'wine', 'wine', 'paper2']);
    addBookRow(THREE, group, materials, 0.68, 1.583, ['red', 'red', 'paper2', 'wine', 'paper2']);
  }

}

function addBookRow(
  THREE: typeof import('three'), parent: import('three').Object3D, materials: Materials,
  startX: number, baselineY: number, colors: string[],
) {
  const row = new THREE.Group();
  row.userData.hoverTarget = true;
  parent.add(row);
  colors.forEach((color, index) => {
    const width = 0.125 + (index % 3) * 0.018;
    const height = 0.78 + (index % 4) * 0.075;
    const x = startX + index * 0.165;
    const item = new THREE.Group();
    item.userData.bookVolume = true;
    item.position.set(x, baselineY, 0.02);
    row.add(item);
    const book = box(THREE, item, [0, height / 2, 0], [width, height, 0.25], material(materials, color));
    book.rotation.z = (index % 2 ? -1 : 1) * 0.018;
    box(THREE, item, [0, height * 0.33, 0.131], [width * 0.66, 0.016, 0.012], material(materials, 'gold'), false, false);
    box(THREE, item, [0, height * 0.39, 0.131], [width * 0.66, 0.009, 0.012], material(materials, 'paper'), false, false);
  });
}

function addPenguin(THREE: typeof import('three'), world: import('three').Group, mobile: boolean, assetAnchors: SceneAssetAnchors) {
  const penguin = new THREE.Group();
  penguin.position.set(mobile ? 1.6 : -0.18, FLOOR_TOP, 1.15);
  world.add(penguin);
  assetAnchors.penguin = penguin;
}

function addPetShadow(THREE: typeof import('three'), scene: import('three').Scene) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d')!;
  const gradient = context.createRadialGradient(32, 32, 4, 32, 32, 32);
  gradient.addColorStop(0, '#180f08');
  gradient.addColorStop(0.56, '#180f0880');
  gradient.addColorStop(1, '#180f0800');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.68),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.visible = false;
  scene.add(shadow);
  return shadow;
}

function disposeGroup(group: import('three').Group, sharedMaterials?: Materials) {
  group.traverse((object) => {
    if (hasImportedAssetAncestor(object)) return;
    const mesh = object as import('three').Mesh;
    if (mesh.geometry && typeof mesh.geometry.dispose === 'function') mesh.geometry.dispose();
    const surfaces = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    surfaces.forEach((surface) => {
      const material = surface as import('three').Material & { map?: import('three').Texture };
      const isShared = sharedMaterials ? [...sharedMaterials.values()].includes(surface as import('three').MeshStandardMaterial) : false;
      if (!isShared) {
        material.map?.dispose();
        material.dispose();
      }
    });
  });
  group.clear();
}

function hasImportedAssetAncestor(object: import('three').Object3D) {
  let current: import('three').Object3D | null = object;
  while (current) {
    if (current.userData.preserveImportedAsset) return true;
    current = current.parent;
  }
  return false;
}

function disposeImportedAsset(root: import('three').Object3D) {
  const geometries = new Set<import('three').BufferGeometry>();
  const materials = new Set<import('three').Material>();
  const textures = new Set<import('three').Texture>();
  root.traverse((object) => {
    const mesh = object as import('three').Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry) geometries.add(mesh.geometry);
    const surfaces = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    surfaces.forEach((surface) => {
      materials.add(surface);
      Object.values(surface).forEach((value) => {
        if (value && typeof value === 'object' && 'isTexture' in value && value.isTexture) {
          textures.add(value as import('three').Texture);
        }
      });
    });
  });
  geometries.forEach((geometry) => geometry.dispose());
  textures.forEach((texture) => texture.dispose());
  materials.forEach((surface) => surface.dispose());
}
