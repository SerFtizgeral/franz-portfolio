'use client';

import { useEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import { daylightModes, defaultOfficeTheme, type LightingMode, type OfficeTheme } from './office-themes';
import { createRoomOcclusion, createWoodGrain, loadRoomTexture, mapFloorOcclusion, mapPlaster, mapWoodGrain } from './room-surfaces';
import { addVintageRug, mapWalnutFloor, rugLift, RUG_PILE_HEIGHT } from './room-flooring';
import { createStudioWindow } from './room-window';
import { bathMatLift, createBathroom } from './room-bathroom';
import { addBathroomDoorway, roomExtension } from './room-connection';
import { arrangeFurniture, fitFloorLampLight } from './furniture-layout';
import { GuntherFloor, type RoomId } from './gunther-floor';
import { createGunther } from './gunther';
import { createHoverTint, type HoverTarget } from './scene-hover';
import { sceneObjects, scenePoint, type SceneObjectId } from './scene-data';
import { mediaPath } from './media';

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
  pausePinturaPreview: boolean;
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
const WALL_FRONT = -1.325;
const WALL_DEPTH = 0.45;
const desktopWindow = { x: -7.04, y: 4.08, width: 1.62, height: 2.14 };
const compactDesktopWindow = { ...desktopWindow, x: -6.82, width: 1.46 };
const portraitWindow = { x: -4.34, y: 6.25, width: 2.07, height: 2.56 };
// Keep the existing ground shadow visible across both wood and rug.
const PET_SHADOW_Y = FLOOR_TOP + RUG_PILE_HEIGHT + 0.001;
const SHELF_BACK = -0.58;
const SHELF_FRONT = 0.32;
const SPEAKER_TARGET_HEIGHT = 0.56;
const TOP_SHELF_ART_BOTTOM_Y = -0.2825;
const ARTWORK_SCALE_MOBILE = 0.48;

export default function RoomThree({
  bookControls, bookPage, onBookPhase, theme, hoveredObject, showHints, onHoverChange, onActivate,
  onLightingModeChange, onSpeakerClick, musicState, pausePinturaPreview,
}: RoomSceneProps) {
  const currentTheme = useRef(theme);
  const refreshTheme = useRef<(() => void) | undefined>(undefined);
  useEffect(() => {
    currentTheme.current = theme;
    refreshTheme.current?.();
  }, [theme]);

  const host = useRef<HTMLDivElement>(null);
  const petButton = useRef<HTMLButtonElement>(null);
  const lampButton = useRef<HTMLButtonElement>(null);
  const windowButton = useRef<HTMLButtonElement>(null);
  const speakerButton = useRef<HTMLButtonElement>(null);
  const musicStatus = useRef(musicState);
  useEffect(() => { musicStatus.current = musicState; }, [musicState]);
  const previewPaused = useRef(pausePinturaPreview);
  const syncPreview = useRef<(() => void) | undefined>(undefined);
  useEffect(() => {
    previewPaused.current = pausePinturaPreview;
    syncPreview.current?.();
  }, [pausePinturaPreview]);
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
  const [windowHovered, setWindowHovered] = useState(false);
  const [windowOpen, setWindowOpen] = useState(false);
  const [currentRoom, setCurrentRoom] = useState<RoomId>('main');
  const [roomTraveling, setRoomTraveling] = useState(false);
  const requestRoom = useRef<(room: RoomId) => void>(() => {});
  const cycleLighting = useRef<() => void>(() => {});
  const toggleWindow = useRef<() => void>(() => {});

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
      const sunlight = new THREE.SpotLight('#fff0d8', 0, 37, 0.23, 0.36, 2);
      sunlight.name = 'Sunlight through the studio window';
      sunlight.castShadow = true;
      sunlight.shadow.camera.near = 4;
      sunlight.shadow.camera.far = 37;
      sunlight.shadow.mapSize.set(1024, 1024);
      sunlight.shadow.bias = -0.00025;
      sunlight.shadow.normalBias = 0.012;
      scene.add(sunlight, sunlight.target);
      const fill = new THREE.PointLight('#f4ad47', 18, 18, 2);
      fill.position.set(3.3, 5.3, 3.4);
      scene.add(fill);
      const interior = new THREE.SpotLight('#f5dfc3', 0, 34, 0.88, 0.94, 2);
      interior.name = 'Soft interior fill';
      interior.position.set(-4.4, 8.1, 7.2);
      interior.castShadow = true;
      interior.shadow.mapSize.set(512, 512);
      interior.shadow.camera.near = 2;
      interior.shadow.bias = -0.0003;
      interior.shadow.normalBias = 0.018;
      interior.shadow.radius = 3;
      interior.shadow.intensity = 0.78;
      interior.shadow.autoUpdate = false;
      scene.add(interior, interior.target);
      const skyBounce = new THREE.PointLight('#dce7f4', 0, 8, 2);
      skyBounce.name = 'Diffuse light from the window reveal';
      scene.add(skyBounce);
      const daylight = { power: 0, outside: 1, bounce: 0 };
      const outsideTint = new THREE.Color();
      let windowAngle = 0;
      let windowFrom = 0;
      let windowStartedAt = 0;
      let windowGoal = false;
      let studioWindow: ReturnType<typeof createStudioWindow> | undefined;
      let windowLayout = desktopWindow;
      const windowPoint = new THREE.Vector3();

      const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
      const mouseAvailable = window.matchMedia('(any-hover: hover) and (any-pointer: fine)');
      let targetCameraX = 0;
      let trackingHover = false;
      let fitBackdrop: (aspect: number, right: number) => void;
      let extension = roomExtension(false, 1);
      let bathroom: ReturnType<typeof createBathroom> | undefined;
      let doorway: import('three').Group | undefined;
      let transitionTarget: RoomId | null = null;
      let previewAway = false;
      let mainCenterX = 0;
      let roomCenterX = 0;
      let cameraPan = 0;
      let mainCameraDistance = 17.2;

      const world = new THREE.Group();
      world.name = 'office-world';
      scene.add(world);

      const basePath = (process.env.NEXT_PUBLIC_BASE_PATH ?? '').replace(/\/$/, '');
      const materials = createMaterials(THREE);
      const woodGrain = createWoodGrain(THREE);
      for (const name of ['shelf', 'shelfLight', 'shelfSide', 'baseboard', 'pinturaWalnut']) {
        const surface = material(materials, name);
        surface.map = woodGrain;
        surface.userData.woodGrain = true;
      }
      const floorAnisotropy = Math.min(8, rendererInstance.capabilities.getMaxAnisotropy());
      const floorFinish = material(materials, 'floor');
      floorFinish.bumpScale = 0.028;
      floorFinish.roughness = 0.94;
      const rugFinish = material(materials, 'vintageRug');
      rugFinish.roughness = 1;
      const wallFinish = material(materials, 'wall');
      wallFinish.roughness = 1;
      wallFinish.bumpScale = 0.018;
      wallFinish.shadowSide = THREE.DoubleSide;
      const disposeWalnut = loadRoomTexture(
        THREE, `${basePath}/media/walnut-hardwood.webp`, floorAnisotropy, [124, 83, 54],
        (texture) => { floorFinish.map = floorFinish.bumpMap = texture; }, THREE.RepeatWrapping,
      );
      const disposeRug = loadRoomTexture(
        THREE, `${basePath}/media/vintage-heriz-rug.webp`, floorAnisotropy, [143, 89, 61],
        (texture) => { rugFinish.map = texture; },
      );
      const disposePlaster = loadRoomTexture(
        THREE, `${basePath}/media/lime-plaster.webp`, 4, [222, 217, 207],
        (texture) => { wallFinish.map = wallFinish.bumpMap = texture; }, THREE.MirroredRepeatWrapping,
      );
      const preview = createPinturaPreview(
        THREE, material(materials, 'pinturaScreen'), motionPreference, () => previewPaused.current || previewAway,
      );
      syncPreview.current = preview.sync;
      const neighborhood = new THREE.TextureLoader().load(`${basePath}/media/neighborhood-window.webp`);
      neighborhood.colorSpace = THREE.SRGBColorSpace;
      neighborhood.anisotropy = 4;
      const occlusion = createRoomOcclusion(THREE);
      material(materials, 'shelfBack').aoMap = occlusion.cubby;
      floorFinish.aoMap = occlusion.plinth;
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
      let floor = new GuntherFloor(false, 1, -Infinity, extension);
      let brain: InstanceType<typeof GuntherBrain> | undefined;
      let petHovered = false;
      let wasHappy = false;
      let floorLamp: ReturnType<typeof fitFloorLampLight> | undefined;
      const lampPoint = new THREE.Vector3();
      let lightingModeIndex = 0;
      let lightingTransition: gsap.core.Timeline | undefined;
      let layoutKey = '';

      toggleWindow.current = () => {
        if (!studioWindow || reading) return;
        windowGoal = !windowGoal;
        setWindowOpen(windowGoal);
        windowFrom = windowAngle;
        windowStartedAt = performance.now();
        rendererInstance.shadowMap.needsUpdate = true;
      };

      function applyAppearance(animate = true) {
        const mode = daylightModes[lightingModeIndex];
        bathroom?.setLighting(mode.name);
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
        setColor(fill.color, light.fill, mode.fill);
        setColor(interior.color, light.fill, '#f4dbbf');
        setColor(sunlight.color, light.window, mode.sunColor);
        setColor(skyBounce.color, light.sky, mode.sky);
        setColor(outsideTint, mode.sky);
        if (floorLamp) {
          setColor(floorLamp.down.color, mode.lamp);
          setColor(floorLamp.spill.color, mode.lamp);
        }
        setValue(rendererInstance, { toneMappingExposure: mode.exposure * light.exposure });
        setValue(hemisphere, { intensity: mode.ambientIntensity * light.ambientGain });
        setValue(daylight, { power: mode.sunPower * light.windowGain, outside: mode.outside, bounce: mode.windowBounce });
        const targetX = (view.mobile ? -1.25 : -2.42) + mode.sunOffset[0];
        const targetZ = 3.42 + mode.sunOffset[1];
        const outsideDistance = 2.05;
        setValue(sunlight.position, {
          x: windowLayout.x + (windowLayout.x - targetX) * outsideDistance,
          y: windowLayout.y + (windowLayout.y - FLOOR_TOP) * outsideDistance,
          z: WALL_FRONT + (WALL_FRONT - targetZ) * outsideDistance,
        });
        setValue(sunlight.target.position, { x: targetX, y: FLOOR_TOP, z: targetZ });
        setValue(fill, { intensity: mode.fillIntensity * light.fillGain });
        setValue(interior, { intensity: mode.fillIntensity * 1.42 });
        setValue(fill.position, light.fillOrigin === 'window'
          ? { x: windowLayout.x, y: windowLayout.y, z: -0.3 }
          : { x: 2.8, y: 5.0, z: 5.4 });
        setValue(sunlight.shadow, { radius: mode.shadowRadius, intensity: 1 });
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

      function rebuild(mobile: boolean, aperture: typeof desktopWindow) {
        tint.clear();
        studioWindow?.dispose();
        bathroom?.dispose();
        disposeGroup(world, materials);
        plants = [];
        assetAnchors = {};
        layoutKey = `${mobile}/${extension.bathroomWidth}`;

        if (furniture) {
          arrangeFurniture(THREE, furniture, mobile, FLOOR_TOP);
          registerPetChair(false);
        }
        windowLayout = aperture;
        fitBackdrop = addRoom(THREE, world, mobile, materials, windowLayout);
        bathroom = createBathroom(THREE, extension.bathroomWidth, FLOOR_TOP, mobile);
        bathroom.setBoundary(extension.boundaryX);
        world.add(bathroom.root);
        doorway = addBathroomDoorway(THREE, world, FLOOR_TOP, wallFinish, material(materials, 'baseboard'));
        doorway.position.x = extension.boundaryX;
        studioWindow = createStudioWindow(THREE, windowLayout.width, windowLayout.height, neighborhood, woodGrain);
        studioWindow.root.position.set(windowLayout.x, windowLayout.y, WALL_FRONT);
        studioWindow.setPose(windowAngle, 0, motionPreference.matches);
        world.add(studioWindow.root);
        skyBounce.position.set(windowLayout.x + 0.22, windowLayout.y + 0.38, WALL_FRONT + 1.38);
        interior.target.position.set(mobile ? -0.65 : 0.1, mobile ? 3.9 : 2.6, -0.35);
        interior.shadow.needsUpdate = true;
        shelves = addObjects(THREE, world, mobile, materials, plants, assetAnchors, shelfContents);
        applyAppearance(false);
        if (plantAssetRoot && assetAnchors.plant) assetAnchors.plant.add(plantAssetRoot);
        if (gunther) assetAnchors.penguin?.add(gunther.root);
        mountTelephone();
        placeSpeaker();
        const petAnchor = assetAnchors.penguin!;
        petShadow.position.set(petAnchor.position.x, PET_SHADOW_Y, petAnchor.position.z + 0.15);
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
          if (id === 'pintura') world.getObjectByName('pintura-print')?.getWorldPosition(point);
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
        if (studioWindow && windowButton.current) {
          windowPoint.set(windowLayout.x, windowLayout.y - 0.13, WALL_FRONT + 0.075).project(camera);
          windowButton.current.hidden = Math.abs(windowPoint.x) >= 1 || Math.abs(windowPoint.y) >= 1;
          windowButton.current.style.left = `${(windowPoint.x + 1) * 50}%`;
          windowButton.current.style.top = `${(1 - windowPoint.y) * 50}%`;
        }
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
      requestRoom.current = (destination) => {
        if (disposed || reading || previewPaused.current || transitionTarget || !brain?.travelTo(destination)) return;
        transitionTarget = destination;
        previewAway = true;
        preview.sync();
        setRoomTraveling(true);
        targetCameraX = 0;
        pointedBook = undefined;
        brain.pointAt(null);
        showHover(null);
      };
      bookControls.current = {
        open(id) {
          if (reading || transitionTarget || brain?.room === 'bathroom' || !bookPage.current) return false;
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
            () => onBookPhase('open'), () => {
              reading = null;
              targetCameraX = cameraPan = camera.position.x - mainCenterX;
              onBookPhase('returned');
            });
          return true;
        },
        close() { reading?.close(); }
      };
      let shadowElapsed = 0;
      let interiorShadowElapsed = 0;
      let slowFrames = 0;

      const bathroomCenter = () => extension.boundaryX + extension.bathroomWidth / 2;
      function updateBathroomVisibility() {
        // Leave a margin beyond the rear corner of the view so the renderer
        // can prepare the room before the camera exposes the doorway.
        const reach = (camera.position.z - WALL_FRONT + 0.45) * camera.aspect *
          Math.tan(camera.fov * Math.PI / 360) / camera.zoom;
        const visible = camera.position.x + reach + 1.25 >= extension.boundaryX;
        if (bathroom) bathroom.root.visible = visible;
        if (doorway) doorway.visible = visible;
      }
      function placeCamera() {
        // Portrait only needs more distance if orientation changed while a
        // wider, desktop-size bathroom was occupied.
        const fit = view.mobile ? Math.max(1, extension.bathroomWidth / 7.6) : 1;
        const travel = THREE.MathUtils.clamp((roomCenterX - mainCenterX) / (bathroomCenter() - mainCenterX), 0, 1);
        camera.position.set(roomCenterX + cameraPan, view.mobile ? 6.0 : 4.65,
          mainCameraDistance * THREE.MathUtils.lerp(1, fit, travel));
        camera.lookAt(roomCenterX + cameraPan * 0.14, view.cameraTargetY, 0);
        camera.updateMatrixWorld();
        updateBathroomVisibility();
      }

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
        mainCameraDistance = Math.max(view.mobile ? 19.2 : 17.2, fitDistance);
        mainCenterX = view.mobile ? -1.45 : 0;
        view.cameraTargetY = view.mobile ? (phone ? 3.8 : 4.6) : 2.8;
        if (!transitionTarget && brain?.room !== 'bathroom') {
          extension = roomExtension(view.mobile, aspect);
          roomCenterX = mainCenterX;
        }
        cameraPan = 0;
        placeCamera();
        frameStore.getState().setDpr(Math.min(window.devicePixelRatio || 1, phone ? 1.15 : tablet ? 1.3 : 1.5));
        slowFrames = 0;
        rendererInstance.shadowMap.autoUpdate = width >= 1280;
        rendererInstance.shadowMap.needsUpdate = true;
        interior.shadow.needsUpdate = true;
        handlePointerLeave();
        camera.updateProjectionMatrix();
        floor = new GuntherFloor(view.mobile, aspect, -Infinity, extension);
        brain?.resize(floor);
        frameStore.getState().setSize(width, height);
        // Taller viewports can still use the desktop room. Keep their
        // casement clear of the edge without moving the camera or poster.
        const aperture = view.mobile ? portraitWindow : aspect < 1.3 ? compactDesktopWindow : desktopWindow;
        if (layoutKey !== `${view.mobile}/${extension.bathroomWidth}` || windowLayout !== aperture) rebuild(view.mobile, aperture);
        else updateAnchors();
        fitBackdrop(aspect, extension.boundaryX);
        bathroom?.setBoundary(extension.boundaryX);
        if (doorway) doorway.position.x = extension.boundaryX;
        updateBathroomVisibility();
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
        if (transitionTarget) return null;
        raycaster.setFromCamera(pointer, camera);
        const hit = furniture ? raycaster.intersectObjects([world,furniture], true)[0] : raycaster.intersectObject(world,true)[0];
        let target: HoverTarget | null = null;
        let object: import('three').Object3D | null = hit?.object ?? null;
        while (object) {
          if (object === gunther?.root) return { id: null, lamp: false, pet: true, target: null };
          if (brain?.room === 'bathroom') {
            object = object.parent;
            continue;
          }
          if (object === studioWindow?.root) return { id: null, lamp: false, window: true, target: null };
          if (object.userData.hoverTarget) target ??= shelfContents.get(object) ?? object;
          if (object === floorLamp?.lamp) return { id: null, lamp: true, target };
          if (object.userData.portfolioId) {
            return { id: object.userData.portfolioId as SceneObjectId, lamp: false, target };
          }
          object = object.parent;
        }
        if (brain?.room === 'bathroom') return null;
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
        setWindowHovered(hit?.window ?? false);
        rendererInstance.domElement.style.cursor = hit ? 'pointer' : 'default';
      }

      let needsPick = false;
      const followMouse = (event: PointerEvent) => {
        if (reading || transitionTarget) return;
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
        if (reading || transitionTarget || brain?.room === 'bathroom') return;
        readPointer(event);
        raycaster.setFromCamera(pointer,camera);
        let object: import('three').Object3D | undefined = raycaster.intersectObject(world,true)[0]?.object;
        while(object && !object.userData.bookVolume) object = object.parent ?? undefined;
        pointedBook = object;
      };
      const handleClick = (event: MouseEvent) => {
        if (reading || transitionTarget) return;
        if (event.target instanceof Element && event.target.closest('.scene-hotspot, .floor-lamp-hotspot, .gunther-button, .room-navigation')) return;
        readPointer(event);
        const hit = pick();
        if (hit?.pet) brain?.pet();
        else if (hit?.lamp) cycleLighting.current();
        else if (hit?.window) toggleWindow.current();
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
        const liftFromRug = brain.position.x < extension.boundaryX
          ? rugLift(brain.position.x, brain.position.z, view.mobile)
          : bathMatLift(brain.position.x - extension.boundaryX, brain.position.z, extension.bathroomWidth, view.mobile);
        anchor.position.set(brain.position.x, FLOOR_TOP + brain.position.y + liftFromRug, brain.position.z);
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
        petShadow.position.set(anchor.position.x, PET_SHADOW_Y, anchor.position.z + 0.12);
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

      function updateRoomCamera(delta: number, reduced: boolean) {
        if (reading) return;
        if (reduced || !mouseAvailable.matches) targetCameraX = 0;
        const bathCenterX = bathroomCenter();
        let center = brain?.room === 'bathroom' ? bathCenterX : mainCenterX;

        if (transitionTarget && brain) {
          const goingRight = transitionTarget === 'bathroom';
          const arrival = goingRight ? bathCenterX : mainCenterX;
          center = arrival;
          if (brain.targetRoom) {
            const goal = goingRight ? floor.bathroomHome : floor.home;
            const remaining = goal ? Math.hypot(brain.position.x - goal.x, brain.position.z - goal.z) : Infinity;
            const lead = goingRight ? 0.82 : -0.82;
            const target = THREE.MathUtils.clamp(brain.position.x + lead, mainCenterX, bathCenterX);
            center = THREE.MathUtils.lerp(arrival, target, THREE.MathUtils.smoothstep(remaining, 0.32, 2.55));
          }
        }

        const damp = (from: number, to: number, rate: number, epsilon: number) => {
          const next = THREE.MathUtils.damp(from, to, rate, delta);
          return Math.abs(next - to) < epsilon ? to : next;
        };
        const nextCenter = damp(roomCenterX, center, 4.1, 0.014);
        const nextPan = reduced ? 0 : damp(cameraPan, transitionTarget ? 0 : targetCameraX, 5, 0.0005);
        if (nextCenter !== roomCenterX || nextPan !== cameraPan) {
          cameraPan = nextPan;
          roomCenterX = nextCenter;
          placeCamera();
          updateMovingAnchors();
          needsPick = true;
        }
        if (transitionTarget && brain?.room === transitionTarget && !brain.targetRoom && roomCenterX === center) {
          const arrived = transitionTarget;
          transitionTarget = null;
          previewAway = arrived === 'bathroom';
          preview.sync();
          setCurrentRoom(arrived);
          setRoomTraveling(false);
          updateAnchors();
        }
      }

      const render = (delta: number) => {
        if (disposed) return;
        interiorShadowElapsed += delta;
        if (interiorShadowElapsed >= 1 / 8) {
          interior.shadow.needsUpdate = true;
          interiorShadowElapsed = 0;
        }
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
        const elapsed = (now - startedAt) / 1000;
        const progress = reduceMotion ? 1 : THREE.MathUtils.smoothstep(now - windowStartedAt, 0, 850);
        const nextWindowAngle = THREE.MathUtils.lerp(windowFrom, windowGoal ? 1 : 0, progress);
        if (nextWindowAngle !== windowAngle) {
          windowAngle = nextWindowAngle;
          rendererInstance.shadowMap.needsUpdate = true;
          interior.shadow.needsUpdate = true;
        }
        studioWindow?.setPose(windowAngle, elapsed, reduceMotion);
        studioWindow?.setDaylight(outsideTint, daylight.outside);
        // Glass transmits most daylight. The changing sash geometry supplies
        // the moving shadow; this small gain accounts for glazing removed.
        sunlight.intensity = daylight.power * (0.83 + 0.17 * windowAngle);
        skyBounce.intensity = daylight.bounce * (0.91 + 0.09 * windowAngle);
        updateRoomCamera(delta, reduceMotion);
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
          plants.forEach((plant, index) => { plant.rotation.z = Math.sin(elapsed * 0.42 + index) * 0.012; });
        }
      };
      const frameStore = loop.start(render);
      resize();

      const loader = new GLTFLoader();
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
        toggleWindow.current = () => {};
        requestRoom.current = () => {};
        refreshTheme.current = undefined;
        syncPreview.current = undefined;
        preview.dispose();
        sunlight.dispose();
        skyBounce.dispose();
        interior.dispose();
        studioWindow?.dispose();
        bathroom?.dispose();
        neighborhood.dispose();
        occlusion.cubby.dispose();
        occlusion.plinth.dispose();
        tint.clear();
        disposeGroup(world, materials);
        woodGrain.dispose();
        disposeWalnut();
        disposeRug();
        disposePlaster();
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

  const nextRoom = currentRoom === 'main' ? 'bathroom' : 'main';
  const roomName = nextRoom === 'bathroom' ? 'Bathroom' : 'Main room';
  return (
    <div className="room-three" ref={host} aria-label="Interactive 3D office and bathroom"
      data-room={currentRoom} data-traveling={roomTraveling}>
      {sceneUnavailable && <p className="scene-fallback" role="status">Use the Menu to explore the office.</p>}
      <div className={`scene-hotspots${showHints ? ' has-hints' : ''}`} role="group" aria-label="Interactive objects in the office">
        <button
          ref={petButton}
          className="gunther-button"
          type="button"
          hidden={!petReady}
          disabled={roomTraveling}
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
        <button
          className="room-navigation"
          type="button"
          hidden={!petReady}
          disabled={roomTraveling}
          data-destination={nextRoom}
          aria-label={`Go to the ${roomName.toLowerCase()}`}
          onClick={() => requestRoom.current(nextRoom)}
        >
          <span className="room-navigation__arrow" aria-hidden="true">{nextRoom === 'bathroom' ? '→' : '←'}</span>
          <span className="room-navigation__label" aria-hidden="true">{roomName}</span>
        </button>
        <span className="sr-only" role="status">
          {roomTraveling ? `Walking to the ${roomName.toLowerCase()}.` : currentRoom === 'main' ? 'Main room.' : 'Bathroom.'}
        </span>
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
          ref={windowButton}
          className={`floor-lamp-hotspot window-hotspot${windowHovered ? ' is-hovered' : ''}`}
          type="button"
          hidden
          aria-label="Studio window"
          aria-pressed={windowOpen}
          onClick={() => toggleWindow.current()}
        >
          <span className="floor-lamp-hotspot__ring" aria-hidden="true" />
          <span className="floor-lamp-tooltip" aria-hidden="true">{windowOpen ? 'Close window' : 'Open window'}</span>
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
    glow: '#f5ddb1', vintageRug: '#ffffff', pinturaWalnut: '#926241', pinturaScreen: '#ffffff',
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

function makeCorkTexture(THREE: typeof import('three')) {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 512;
  const context = canvas.getContext('2d')!;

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

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function textureMaterial(THREE: typeof import('three'), texture: import('three').Texture) {
  return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.96, side: THREE.DoubleSide });
}

function createPinturaPreview(
  THREE: typeof import('three'), surface: import('three').MeshStandardMaterial,
  motion: MediaQueryList, isPaused: () => boolean,
) {
  const poster = new THREE.TextureLoader().load(mediaPath('pintura-preview.webp'));
  poster.colorSpace = THREE.SRGBColorSpace;
  poster.anisotropy = 4;
  surface.map = surface.emissiveMap = poster;
  surface.emissive.set('#ffffff');
  surface.emissiveIntensity = 0.55;

  const video = document.createElement('video');
  video.defaultMuted = video.muted = true;
  video.loop = video.playsInline = true;
  video.preload = 'none';
  const playback = new THREE.VideoTexture(video);
  playback.colorSpace = THREE.SRGBColorSpace;
  let disposed = false;

  function setMap(map: import('three').Texture) {
    if (surface.map === map) return;
    surface.map = surface.emissiveMap = map;
    surface.needsUpdate = true;
  }
  const showPoster = () => setMap(poster);
  const showVideo = () => {
    if (!motion.matches) setMap(playback);
  };
  const sync = () => {
    if (motion.matches || document.hidden || isPaused()) {
      video.pause();
      if (motion.matches) showPoster();
      return;
    }
    if (!video.hasAttribute('src')) video.src = mediaPath('pintura-preview.mp4');
    void video.play().catch(() => {
      if (!disposed && video.paused) showPoster();
    });
  };
  video.addEventListener('playing', showVideo);
  video.addEventListener('error', showPoster);
  motion.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
  sync();

  return {
    sync,
    dispose() {
      disposed = true;
      motion.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
      video.removeEventListener('playing', showVideo);
      video.removeEventListener('error', showPoster);
      playback.dispose();
      poster.dispose();
      video.pause();
      video.removeAttribute('src');
      video.load();
    },
  };
}

function addFramedPrint(
  THREE: typeof import('three'), parent: import('three').Group, z: number,
  width: number, height: number, filename: string,
) {
  const canvas = document.createElement('canvas');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const print = plane(THREE, parent, [0, 0, z], [width, height], textureMaterial(THREE, texture));
  print.visible = false;
  print.castShadow = false;

  new THREE.ImageLoader().load(mediaPath(filename), (image) => {
    const aspect = image.naturalWidth / image.naturalHeight;
    const openingAspect = width / height;
    // The room prints occupy a small part of the view. Keep the existing
    // full-resolution files for the gallery and upload a smaller room texture.
    const scale = Math.min(1, 512 / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    texture.needsUpdate = true;
    print.scale.set(Math.min(1, aspect / openingAspect), Math.min(1, openingAspect / aspect), 1);
    print.visible = true;
  });
  return print;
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
  shelf: ShelfCompartment, x: number, front = SHELF_FRONT - 0.045,
) {
  object.position.set(0, 0, 0);
  object.scale.setScalar(1);
  const bounds = new THREE.Box3().setFromObject(object, true);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const scale = Math.min((shelf.right - shelf.left - 0.035) / size.x,
    (shelf.top - shelf.surface - 0.045) / size.y, (SHELF_FRONT - SHELF_BACK - 0.1) / size.z);
  const halfWidth = size.x * scale / 2 + 0.0175;
  const centerX = THREE.MathUtils.clamp(x, shelf.left + halfWidth, shelf.right - halfWidth);
  object.scale.setScalar(scale);
  object.position.set(centerX - center.x * scale, shelf.surface - bounds.min.y * scale,
    front - bounds.max.z * scale);
}

function addRoom(
  THREE: typeof import('three'), world: import('three').Group, mobile: boolean, materials: Materials,
  aperture: typeof desktopWindow,
) {
  const wallWidth = mobile ? 18 : 40;
  const floorWidth = mobile ? 14 : 24;
  const roomHeight = mobile ? 26 : 16;
  const floorDepth = mobile ? 26 : 11;
  const floorZ = floorDepth / 2 - 2;
  const left = aperture.x - aperture.width / 2, right = aperture.x + aperture.width / 2;
  const bottom = aperture.y - aperture.height / 2, top = aperture.y + aperture.height / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-wallWidth / 2, 0);
  shape.lineTo(wallWidth / 2, 0);
  shape.lineTo(wallWidth / 2, roomHeight);
  shape.lineTo(-wallWidth / 2, roomHeight);
  shape.closePath();
  const cut = new THREE.Path();
  cut.moveTo(left, bottom);
  cut.lineTo(left, top);
  cut.lineTo(right, top);
  cut.lineTo(right, bottom);
  cut.closePath();
  shape.holes.push(cut);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: WALL_DEPTH, bevelEnabled: false });
  const wall = new THREE.Mesh(geometry, material(materials, 'wall'));
  wall.position.z = WALL_FRONT - WALL_DEPTH;
  wall.castShadow = wall.receiveShadow = true;
  world.add(wall);
  const vertices = geometry.attributes.position;
  const sideVertices: Array<{ index: number; side: number }> = [];
  for (let index = 0; index < vertices.count; index++) {
    const x = vertices.getX(index);
    if (Math.abs(x) === wallWidth / 2) sideVertices.push({ index, side: Math.sign(x) });
  }
  const trim = material(materials, 'baseboard');
  const baseboard = [
    box(THREE, world, [0, FLOOR_TOP + 0.143, WALL_FRONT + 0.048], [wallWidth, 0.286, 0.108], trim),
    box(THREE, world, [0, FLOOR_TOP + 0.302, WALL_FRONT + 0.052], [wallWidth, 0.037, 0.129], trim),
    box(THREE, world, [0, FLOOR_TOP + 0.023, WALL_FRONT + 0.096], [wallWidth, 0.046, 0.064], trim),
  ];
  const floor = box(THREE, world, [0, FLOOR_TOP - 0.12, floorZ], [floorWidth, 0.24, floorDepth], material(materials, 'floor'));

  addVintageRug(THREE, world, mobile, FLOOR_TOP, material(materials, 'vintageRug'));
  return (aspect: number, boundaryX: number) => {
    // Cover the back of the view plus a margin for the camera's lateral travel.
    const span = 14 * aspect + 3;
    const halfWidth = Math.max(wallWidth, span) / 2;
    // The existing aperture stays fixed, and the right edge meets the
    // bathroom's tiled back wall at the divider.
    sideVertices.forEach(({ index, side }) => vertices.setX(index, side > 0 ? boundaryX : -halfWidth));
    vertices.needsUpdate = true;
    geometry.computeBoundingSphere();
    mapPlaster(wall, WALL_FRONT);
    baseboard.forEach(board => {
      board.scale.x = (halfWidth + boundaryX) / wallWidth;
      board.position.x = (boundaryX - halfWidth) / 2;
    });
    const leftFloorWidth = Math.max(floorWidth, span) / 2;
    floor.scale.x = (leftFloorWidth + boundaryX) / floorWidth;
    floor.position.x = (boundaryX - leftFloorWidth) / 2;
    mapWalnutFloor(floor);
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
  addStandingPictureFrame(THREE, painting, materials);

  const skills = new THREE.Group();
  skills.name = 'books';
  world.add(skills);
  addBooks(THREE, skills, materials, mobile, shelves);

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
  const [frameX, frameY] = scenePoint('pintura', mobile);
  const frameShelf = compartmentAt(frameX, frameY)!;
  // Set the feet just behind the shelf's brass edge.
  const sideMargin = mobile ? 0.025 : 0.055;
  const frameSpace = { ...frameShelf, left: frameShelf.left + sideMargin, right: frameShelf.right - sideMargin };
  fitOnShelf(THREE, painting, frameSpace, frameX, 0.21);
  register(painting, 'pintura', frameShelf);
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
  plane(THREE, group, [0, 0, -0.02], [2.31, 1.25], textureMaterial(THREE, makeCorkTexture(THREE)));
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
  addPictureFrame(THREE, wallArt, [1.18, TOP_SHELF_ART_BOTTOM_Y + 1.03 / 2, 0.12], 0.76, 1.03, materials, '#c9a46b', 'adams.webp');
  addPictureFrame(THREE, wallArt, [2.05, TOP_SHELF_ART_BOTTOM_Y + 0.88 / 2, 0.12], 0.62, 0.88, materials, '#e0c99c', 'girl.webp');
  const contents = [plant, ...wallArt.children];
  for (const part of [shelfMount, ...contents]) shelfContents.set(part, contents);
}

function addPictureFrame(
  THREE: typeof import('three'), parent: import('three').Object3D, position: [number, number, number],
  width: number, height: number, materials: Materials, frameColor: string, filename: string,
) {
  const frame = new THREE.Group(); frame.userData.hoverTarget = true; frame.position.set(...position); parent.add(frame);
  const frameMaterial = new THREE.MeshStandardMaterial({ color: frameColor, roughness: 0.68 });
  box(THREE, frame, [0, 0, -0.05], [width, height, 0.12], frameMaterial);
  box(THREE, frame, [0, 0, 0.018], [width - 0.12, height - 0.12, 0.035], material(materials, 'paper'));
  addFramedPrint(THREE, frame, 0.04, width - 0.16, height - 0.16, filename);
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

function addStandingPictureFrame(THREE: typeof import('three'), group: import('three').Group, materials: Materials) {
  const width = 1.04, height = 0.71, rail = 0.062;
  const walnut = material(materials, 'pinturaWalnut');
  const frame = new THREE.Group();
  frame.position.y = height / 2;
  frame.rotation.x = -0.16;
  group.add(frame);

  box(THREE, frame, [0, 0, -0.027], [width - 0.026, height - 0.026, 0.045], walnut);
  for (const side of [-1, 1]) {
    box(THREE, frame, [side * (width - rail) / 2, 0, 0.014], [rail, height, 0.086], walnut);
    box(THREE, frame, [0, side * (height - rail) / 2, 0.014], [width - 2 * rail, rail, 0.086], walnut);
  }
  box(THREE, frame, [0, 0, 0.006], [width - 2 * rail, height - 2 * rail, 0.02], material(materials, 'paper'));
  const screenWidth = width - 0.17;
  const screen = plane(THREE, frame, [0, 0, 0.019], [screenWidth, screenWidth * 9 / 16], material(materials, 'pinturaScreen'));
  screen.name = 'pintura-print';
  screen.castShadow = false;
  screen.userData.skipHoverTint = true;

  frame.updateMatrix();
  const hinge = new THREE.Vector3(0, height * 0.21, -0.036).applyMatrix4(frame.matrix);
  const foot = new THREE.Vector3(0, 0.012, -0.32);
  const stand = box(THREE, group, hinge.clone().lerp(foot, 0.5).toArray(),
    [0.27, hinge.distanceTo(foot), 0.044], walnut);
  stand.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), hinge.sub(foot).normalize());
}

function addBooks(
  THREE: typeof import('three'), group: import('three').Group, materials: Materials,
  mobile: boolean, shelves: ShelfCompartment[],
) {
  const books = [
    { id: 'about', colors: ['teal', 'blue', 'paper2'] },
    { id: 'projects', colors: ['wine', 'red', 'paper2'] },
    { id: 'skills', colors: ['green', 'teal', 'blue'] },
    { id: 'resume', colors: ['paper2', 'cream', 'wine'] },
  ] as const;

  for (const { id, colors } of books) {
    const [x, y] = scenePoint(id, mobile);
    const shelf = shelves.find((candidate) =>
      x >= candidate.left && x <= candidate.right && y >= candidate.bottom && y <= candidate.top);
    if (!shelf) continue;

    const row = addBookCollection(THREE, group, materials, colors);
    fitOnShelf(THREE, row, shelf, (shelf.left + shelf.right) / 2);
  }
}

function addBookCollection(
  THREE: typeof import('three'), parent: import('three').Object3D, materials: Materials, colors: readonly string[],
): import('three').Group {
  const row = new THREE.Group();
  row.userData.hoverTarget = true;
  parent.add(row);
  const widths = [0.15, 0.175, 0.14];
  const heights = [0.84, 0.92, 0.79];
  const gap = 0.035;
  const totalWidth = colors.reduce((width, _, index) => width + widths[index % widths.length], 0)
    + gap * Math.max(0, colors.length - 1);
  let left = -totalWidth / 2;

  colors.forEach((color, index) => {
    const width = widths[index % widths.length];
    const height = heights[index % heights.length];
    const item = new THREE.Group();
    item.userData.bookVolume = true;
    item.position.set(left + width / 2, 0, 0.02);
    row.add(item);
    const book = box(THREE, item, [0, height / 2, 0], [width, height, 0.25], material(materials, color));
    book.rotation.z = (index % 2 ? -1 : 1) * 0.018;
    box(THREE, item, [0, height * 0.33, 0.131], [width * 0.66, 0.016, 0.012], material(materials, 'gold'), false, false);
    box(THREE, item, [0, height * 0.39, 0.131], [width * 0.66, 0.009, 0.012], material(materials, 'paper'), false, false);
    left += width + gap;
  });
  return row;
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
