import * as THREE from "three";
import {
  DEPOT_POSITION,
  DEPOT_RANGE,
  DRONE_CAPSULE,
  DRONE_DEPOT_POSITION,
  DRONE_RATE,
  PLAYER_ROCKET_POSITION,
  ROCKET_RANGE,
  SECTORS,
  STATION_CAPACITY,
  STATION_LAYOUT,
  TOOLS,
  VACUUM_CAPACITY,
  VACUUM_RATE,
} from "@/game/content";
import type { SectorDef } from "@/game/content";
import { buildToolMesh } from "./tool";
import {
  createDustTexture,
  createGround,
  createMountains,
  createRocks,
  createSky,
  heightAt,
  WORLD_RADIUS,
} from "./terrain";

const PATCH_MAX = 420;
const PARTICLE_COUNT = 260;
const EYE_HEIGHT = 1.68;
const DEPOT_X = DEPOT_POSITION.x;
const DEPOT_Z = DEPOT_POSITION.z;
const DRONE_PAD_X = DRONE_DEPOT_POSITION.x;
const DRONE_PAD_Z = DRONE_DEPOT_POSITION.z;
const ROCKET_X = PLAYER_ROCKET_POSITION.x;
const ROCKET_Z = PLAYER_ROCKET_POSITION.z;

export interface WorldConfig {
  sector: SectorDef;
  toolIndex: number;
  power: number;
  capacity: number;
  droneCount: number;
  droneRate: number;
  capsuleValue: number;
  autoHaul: boolean;
  vacuumCount: number;
  vacuumRate: number;
  stationCount: number;
  stationCapacity: number;
  price: number;
}

export interface WorldStatus {
  carried: number;
  capacity: number;
  remaining: number;
  initialDust: number;
  coverage: number;
  depotDistance: number;
  inRange: boolean;
  active: boolean;
  sweeping: boolean;
  drones: number;
  capsules: number;
  relayActive: boolean;
  vacuums: number;
  stations: number;
  stationDust: number;
  stationCapacity: number;
  rocketLaunches: number;
  nearRocket: boolean;
  rocketDistance: number;
}

export interface WorldOptions {
  onCleared: () => void;
  onDroneDelivery: (dust: number) => void;
  onCargoDelivery: (dust: number) => void;
  onVacuumDelivery: (dust: number) => void;
}

export interface World {
  configure: (config: WorldConfig) => void;
  getStatus: () => WorldStatus;
  sell: () => number;
  resetSector: () => void;
  setInputEnabled: (enabled: boolean) => void;
  launchStationRocket: () => boolean;
  dispose: () => void;
}

interface Patch {
  x: number;
  z: number;
  base: number;
  dust: number;
  rich: boolean;
  radius: number;
  rot: number;
}

interface CapsuleFlight {
  capsule: THREE.Group;
  from: THREE.Vector3;
  control: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  duration: number;
  dust: number;
}

interface DroneVisual {
  group: THREE.Group;
  capsule: THREE.Group;
  target: number;
  phase: number;
  cargo: number;
  capacity: number;
  flight: CapsuleFlight | null;
}

interface CreditPopup {
  sprite: THREE.Sprite;
  life: number;
}

interface RelayFlight {
  from: THREE.Vector3;
  control: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  duration: number;
  dust: number;
}

interface VacuumVisual {
  group: THREE.Group;
  brush: THREE.Mesh;
  target: number;
  phase: number;
  cargo: number;
  capacity: number;
  station: number;
  mode: "seek" | "return";
}

interface StationRocketFlight {
  t: number;
  duration: number;
  dust: number;
}

interface StationVisual {
  group: THREE.Group;
  ring: THREE.Mesh;
  fill: THREE.Mesh;
  fillMaterial: THREE.MeshBasicMaterial;
  beacon: THREE.PointLight;
  rocket: THREE.Group;
  x: number;
  z: number;
  dust: number;
  capacity: number;
  flight: StationRocketFlight | null;
}

export function createWorld(
  container: HTMLElement,
  options: WorldOptions,
): World {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(72, 1, 0.1, 400);
  camera.rotation.order = "YXZ";
  scene.add(camera);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.domElement.style.cssText =
    "display:block;width:100%;height:100%;touch-action:none;cursor:grab;user-select:none";
  container.appendChild(renderer.domElement);

  const clock = new THREE.Clock();
  const dummy = new THREE.Object3D();
  const aimPoint = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const scratch = new THREE.Vector3();

  let config: WorldConfig = {
    sector: SECTORS.landing,
    toolIndex: 0,
    power: TOOLS[0].power,
    capacity: 80,
    droneCount: 0,
    droneRate: DRONE_RATE,
    capsuleValue: 1,
    autoHaul: false,
    vacuumCount: 0,
    vacuumRate: VACUUM_RATE,
    stationCount: 0,
    stationCapacity: STATION_CAPACITY,
    price: 2.5,
  };
  let currentSectorId = config.sector.id;

  /* ---------------------------------------------------------------- */
  /* Environment                                                       */
  /* ---------------------------------------------------------------- */

  scene.fog = new THREE.Fog(config.sector.fog, 24, 120);
  const { mesh: sky, uniforms: skyUniforms } = createSky(config.sector);
  scene.add(sky);

  const hemi = new THREE.HemisphereLight(0xffd9b0, 0x3a1a0e, 0.85);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe0bd, 2.6);
  sun.position.set(38, 52, 16);
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0xff8f5a, 0.6);
  rim.position.set(-30, 18, -40);
  scene.add(rim);

  const scenery = new THREE.Group();
  scenery.name = "scenery";
  scene.add(scenery);

  function clearScenery() {
    for (const child of [...scenery.children]) {
      scenery.remove(child);
      child.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          const material = object.material;
          if (Array.isArray(material)) material.forEach((m) => m.dispose());
          else material.dispose();
        }
      });
    }
  }

  function buildScenery(def: SectorDef) {
    clearScenery();
    scenery.add(createGround(def));
    scenery.add(createMountains(def));
    scenery.add(createRocks(def));
    scene.fog = new THREE.Fog(def.fog, 24, 120);
    skyUniforms.topColor.value.set(def.sky);
    skyUniforms.bottomColor.value.set(def.horizon);
    hemi.color.set(def.sky);
  }

  buildScenery(config.sector);

  /* ---------------------------------------------------------------- */
  /* Depot                                                             */
  /* ---------------------------------------------------------------- */

  const depotY = heightAt(DEPOT_X, DEPOT_Z);
  const depot = new THREE.Group();
  depot.position.set(DEPOT_X, depotY, DEPOT_Z);

  const padMaterial = new THREE.MeshStandardMaterial({
    color: "#39312c",
    roughness: 0.55,
    metalness: 0.6,
  });
  const pad = new THREE.Mesh(
    new THREE.CylinderGeometry(4.4, 4.6, 0.3, 40),
    padMaterial,
  );
  pad.position.y = 0.15;
  depot.add(pad);

  const glowMaterial = new THREE.MeshBasicMaterial({
    color: "#7df3ff",
    transparent: true,
    opacity: 0.9,
  });
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(3.7, 0.09, 8, 64),
    glowMaterial,
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.34;
  depot.add(ring);

  const crateMaterial = new THREE.MeshStandardMaterial({
    color: "#5b4a3c",
    roughness: 0.7,
    metalness: 0.3,
  });
  for (let i = 0; i < 3; i++) {
    const crate = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 1.1, 1.2),
      crateMaterial,
    );
    crate.position.set(-1.8 + i * 1.3, 0.85 + (i === 1 ? 1.05 : 0), -1.2);
    crate.rotation.y = i * 0.35;
    depot.add(crate);
  }

  const beamMaterial = new THREE.MeshBasicMaterial({
    color: "#7df3ff",
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.16, 7, 10, 1, true),
    beamMaterial,
  );
  beam.position.set(2.2, 3.6, -1.2);
  depot.add(beam);

  const beacon = new THREE.PointLight("#7df3ff", 55, 24, 1.6);
  beacon.position.set(2.2, 2.4, -1.2);
  depot.add(beacon);

  const labelCanvas = document.createElement("canvas");
  labelCanvas.width = 256;
  labelCanvas.height = 80;
  const labelCtx = labelCanvas.getContext("2d");
  if (labelCtx) {
    labelCtx.fillStyle = "rgba(6, 20, 24, 0.72)";
    labelCtx.roundRect(4, 10, 248, 60, 16);
    labelCtx.fill();
    labelCtx.fillStyle = "#a7f3ff";
    labelCtx.font = "bold 34px system-ui, sans-serif";
    labelCtx.textAlign = "center";
    labelCtx.textBaseline = "middle";
    labelCtx.fillText("DEPOT", 128, 41);
  }
  const labelTexture = new THREE.CanvasTexture(labelCanvas);
  labelTexture.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: labelTexture,
      transparent: true,
      depthWrite: false,
    }),
  );
  label.scale.set(6, 1.9, 1);
  label.position.set(0, 7.2, 0);
  depot.add(label);

  scene.add(depot);

  /* ---------------------------------------------------------------- */
  /* Drone depot                                                       */
  /* ---------------------------------------------------------------- */

  const dronePadY = heightAt(DRONE_PAD_X, DRONE_PAD_Z);
  const droneDepot = new THREE.Group();
  droneDepot.name = "drone-depot";
  droneDepot.position.set(DRONE_PAD_X, dronePadY, DRONE_PAD_Z);
  droneDepot.scale.setScalar(0.001);
  droneDepot.visible = false;

  const dronePad = new THREE.Mesh(
    new THREE.CylinderGeometry(3.1, 3.35, 0.28, 36),
    new THREE.MeshStandardMaterial({
      color: "#2f2838",
      roughness: 0.5,
      metalness: 0.65,
    }),
  );
  dronePad.position.y = 0.14;
  droneDepot.add(dronePad);

  const droneRingMaterial = new THREE.MeshBasicMaterial({
    color: "#c084fc",
    transparent: true,
    opacity: 0.85,
  });
  const droneRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.5, 0.075, 8, 56),
    droneRingMaterial,
  );
  droneRing.rotation.x = -Math.PI / 2;
  droneRing.position.y = 0.3;
  droneDepot.add(droneRing);

  const droneStrutMaterial = new THREE.MeshStandardMaterial({
    color: "#4c3a5c",
    roughness: 0.55,
    metalness: 0.55,
  });
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const strut = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.11, 1.9, 8),
      droneStrutMaterial,
    );
    strut.position.set(Math.cos(angle) * 2.1, 0.95, Math.sin(angle) * 2.1);
    droneDepot.add(strut);
    const lamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 10, 10),
      new THREE.MeshBasicMaterial({ color: "#e9d5ff" }),
    );
    lamp.position.set(Math.cos(angle) * 2.1, 1.95, Math.sin(angle) * 2.1);
    droneDepot.add(lamp);
  }

  const droneBeamMaterial = new THREE.MeshBasicMaterial({
    color: "#c084fc",
    transparent: true,
    opacity: 0.22,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const droneBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.16, 6, 10, 1, true),
    droneBeamMaterial,
  );
  droneBeam.position.y = 3.1;
  droneDepot.add(droneBeam);

  const droneBeacon = new THREE.PointLight("#c084fc", 30, 20, 1.8);
  droneBeacon.position.set(0, 2.2, 0);
  droneDepot.add(droneBeacon);

  const droneLabelCanvas = document.createElement("canvas");
  droneLabelCanvas.width = 512;
  droneLabelCanvas.height = 160;
  const droneLabelCtx = droneLabelCanvas.getContext("2d");
  if (droneLabelCtx) {
    droneLabelCtx.fillStyle = "rgba(20, 8, 26, 0.75)";
    droneLabelCtx.roundRect(6, 10, 500, 140, 24);
    droneLabelCtx.fill();
    droneLabelCtx.textAlign = "center";
    droneLabelCtx.fillStyle = "#e9d5ff";
    droneLabelCtx.font = "bold 46px system-ui, sans-serif";
    droneLabelCtx.textBaseline = "middle";
    droneLabelCtx.fillText("DRONE DEPOT", 256, 62);
    droneLabelCtx.fillStyle = "#c4b5fd";
    droneLabelCtx.font = "500 26px system-ui, sans-serif";
    droneLabelCtx.fillText("capsules auto-sell on landing", 256, 112);
  }
  const droneLabelTexture = new THREE.CanvasTexture(droneLabelCanvas);
  droneLabelTexture.colorSpace = THREE.SRGBColorSpace;
  const droneLabel = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: droneLabelTexture,
      transparent: true,
      depthWrite: false,
    }),
  );
  droneLabel.scale.set(9, 2.8, 1);
  droneLabel.position.set(0, 6.2, 0);
  droneDepot.add(droneLabel);

  scene.add(droneDepot);

  let padPulse = 0;

  /* ---------------------------------------------------------------- */
  /* Orbital cargo station + player rocket                             */
  /* ---------------------------------------------------------------- */

  function buildRocket(height: number, accent: string, withFlame = false): THREE.Group {
    const rocket = new THREE.Group();
    const hull = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4, 0.5, height, 16),
      new THREE.MeshStandardMaterial({
        color: "#e7e5e4",
        roughness: 0.35,
        metalness: 0.55,
      }),
    );
    hull.position.y = height / 2 + 0.28;
    rocket.add(hull);

    const nose = new THREE.Mesh(
      new THREE.ConeGeometry(0.4, 0.95, 16),
      new THREE.MeshStandardMaterial({
        color: accent,
        emissive: accent,
        emissiveIntensity: 0.25,
        roughness: 0.35,
        metalness: 0.5,
      }),
    );
    nose.position.y = height + 0.75;
    rocket.add(nose);

    const porthole = new THREE.Mesh(
      new THREE.SphereGeometry(0.17, 12, 10),
      new THREE.MeshBasicMaterial({ color: "#67e8f9" }),
    );
    porthole.position.set(0, height * 0.68, 0.4);
    rocket.add(porthole);

    const finMaterial = new THREE.MeshStandardMaterial({
      color: accent,
      roughness: 0.5,
      metalness: 0.45,
    });
    for (let i = 0; i < 3; i++) {
      const angle = (i / 3) * Math.PI * 2;
      const fin = new THREE.Mesh(
        new THREE.BoxGeometry(0.09, 0.8, 0.68),
        finMaterial,
      );
      fin.position.set(Math.cos(angle) * 0.46, 0.5, Math.sin(angle) * 0.46);
      fin.rotation.y = -angle;
      rocket.add(fin);
    }

    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.26, 0.8, 12),
      new THREE.MeshBasicMaterial({
        color: "#fbbf24",
        transparent: true,
        opacity: 0.85,
      }),
    );
    flame.position.y = -0.18;
    flame.rotation.x = Math.PI;
    flame.visible = withFlame;
    rocket.add(flame);

    return rocket;
  }

  function buildStationVisual(
    index: number,
    x: number,
    z: number,
  ): StationVisual {
    const group = new THREE.Group();
    group.name = `orbital-station-${index + 1}`;
    group.position.set(x, heightAt(x, z), z);

    const metal = new THREE.MeshStandardMaterial({
      color: "#2f3a45",
      roughness: 0.5,
      metalness: 0.7,
    });
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(3.4, 3.8, 0.32, 40),
      metal,
    );
    pad.position.y = 0.16;
    group.add(pad);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(2.9, 0.08, 8, 56),
      new THREE.MeshBasicMaterial({
        color: "#5eead4",
        transparent: true,
        opacity: 0.85,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.36;
    group.add(ring);

    const tower = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.9, 3.6, 12),
      metal,
    );
    tower.position.y = 1.95;
    group.add(tower);

    const dish = new THREE.Mesh(
      new THREE.SphereGeometry(0.9, 18, 12),
      new THREE.MeshStandardMaterial({
        color: "#99f6e4",
        roughness: 0.3,
        metalness: 0.6,
      }),
    );
    dish.scale.set(1, 0.28, 1);
    dish.position.y = 3.9;
    dish.rotation.x = -0.35;
    group.add(dish);

    const hopper = new THREE.Mesh(
      new THREE.CylinderGeometry(0.78, 0.92, 2.2, 18),
      new THREE.MeshStandardMaterial({
        color: "#134e4a",
        emissive: "#14b8a6",
        emissiveIntensity: 0.2,
        roughness: 0.4,
        metalness: 0.6,
        transparent: true,
        opacity: 0.82,
      }),
    );
    hopper.position.set(1.7, 1.3, 0.4);
    group.add(hopper);

    const fillMaterial = new THREE.MeshBasicMaterial({
      color: "#5eead4",
      transparent: true,
      opacity: 0.9,
    });
    const fill = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 2.4, 0.14),
      fillMaterial,
    );
    fill.position.set(1.7, 0.3, 1.26);
    fill.scale.y = 0.001;
    group.add(fill);

    const beacon = new THREE.PointLight("#5eead4", 32, 20, 1.7);
    beacon.position.set(1.7, 2.6, 0.4);
    group.add(beacon);

    const labelCanvas = document.createElement("canvas");
    labelCanvas.width = 640;
    labelCanvas.height = 160;
    const labelCtx = labelCanvas.getContext("2d");
    if (labelCtx) {
      const title =
        STATION_LAYOUT.length > 1
          ? `CARGO STATION #${index + 1}`
          : "ORBITAL CARGO STATION";
      labelCtx.fillStyle = "rgba(4, 22, 24, 0.78)";
      labelCtx.roundRect(6, 10, 628, 140, 24);
      labelCtx.fill();
      labelCtx.textAlign = "center";
      labelCtx.fillStyle = "#ccfbf1";
      labelCtx.font = "bold 42px system-ui, sans-serif";
      labelCtx.textBaseline = "middle";
      labelCtx.fillText(title, 320, 54);
      labelCtx.fillStyle = "#5eead4";
      labelCtx.font = "500 24px system-ui, sans-serif";
      labelCtx.fillText("robot vacuums dock here", 320, 102);
      labelCtx.fillStyle = "#99f6e4";
      labelCtx.font = "500 18px system-ui, sans-serif";
      labelCtx.fillText("full hopper → rocket to Earth", 320, 132);
    }
    const labelTexture = new THREE.CanvasTexture(labelCanvas);
    labelTexture.colorSpace = THREE.SRGBColorSpace;
    const label = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: labelTexture,
        transparent: true,
        depthWrite: false,
      }),
    );
    label.scale.set(11, 2.75, 1);
    label.position.set(0, 7.1, 0);
    group.add(label);

    const rocket = buildRocket(2.6, "#5eead4", true);
    rocket.scale.setScalar(0.85);
    rocket.position.set(3.7, 0, 2.6);
    group.add(rocket);

    const rocketPad = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 1.55, 0.18, 24),
      new THREE.MeshStandardMaterial({
        color: "#1f2937",
        roughness: 0.5,
        metalness: 0.7,
      }),
    );
    rocketPad.position.set(3.7, 0.09, 2.6);
    group.add(rocketPad);

    scene.add(group);
    group.visible = false;

    return {
      group,
      ring,
      fill,
      fillMaterial,
      beacon,
      rocket,
      x,
      z,
      dust: 0,
      capacity: config.stationCapacity,
      flight: null,
    };
  }

  const stations: StationVisual[] = STATION_LAYOUT.map((position, index) =>
    buildStationVisual(index, position.x, position.z),
  );

  const playerRocketY = heightAt(ROCKET_X, ROCKET_Z);
  const playerRocket = new THREE.Group();
  playerRocket.name = "player-rocket";
  playerRocket.position.set(ROCKET_X, playerRocketY, ROCKET_Z);
  playerRocket.add(buildRocket(3.6, "#fb923c"));

  const playerRocketPad = new THREE.Mesh(
    new THREE.CylinderGeometry(2.2, 2.45, 0.24, 32),
    new THREE.MeshStandardMaterial({
      color: "#3a3330",
      roughness: 0.55,
      metalness: 0.65,
    }),
  );
  playerRocketPad.position.y = 0.12;
  playerRocket.add(playerRocketPad);

  const playerRocketRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.85, 0.06, 8, 40),
    new THREE.MeshBasicMaterial({ color: "#fb923c" }),
  );
  playerRocketRing.rotation.x = -Math.PI / 2;
  playerRocketRing.position.y = 0.28;
  playerRocket.add(playerRocketRing);

  const playerRocketLabelCanvas = document.createElement("canvas");
  playerRocketLabelCanvas.width = 512;
  playerRocketLabelCanvas.height = 128;
  const playerRocketLabelCtx = playerRocketLabelCanvas.getContext("2d");
  if (playerRocketLabelCtx) {
    playerRocketLabelCtx.fillStyle = "rgba(28, 12, 6, 0.78)";
    playerRocketLabelCtx.roundRect(6, 8, 500, 112, 22);
    playerRocketLabelCtx.fill();
    playerRocketLabelCtx.textAlign = "center";
    playerRocketLabelCtx.fillStyle = "#fed7aa";
    playerRocketLabelCtx.font = "bold 40px system-ui, sans-serif";
    playerRocketLabelCtx.textBaseline = "middle";
    playerRocketLabelCtx.fillText("MARS–EARTH HAULER", 256, 46);
    playerRocketLabelCtx.fillStyle = "#fdba74";
    playerRocketLabelCtx.font = "500 23px system-ui, sans-serif";
    playerRocketLabelCtx.fillText("walk up + press R to board", 256, 88);
  }
  const playerRocketLabelTexture = new THREE.CanvasTexture(
    playerRocketLabelCanvas,
  );
  playerRocketLabelTexture.colorSpace = THREE.SRGBColorSpace;
  const playerRocketLabel = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: playerRocketLabelTexture,
      transparent: true,
      depthWrite: false,
    }),
  );
  playerRocketLabel.scale.set(9, 2.25, 1);
  playerRocketLabel.position.set(0, 6.4, 0);
  playerRocket.add(playerRocketLabel);

  scene.add(playerRocket);

  let rocketLaunches = 0;

  /* ---------------------------------------------------------------- */
  /* Robot vacuums                                                     */
  /* ---------------------------------------------------------------- */

  const vacuumVisuals: VacuumVisual[] = [];
  const vacuumTemplate = new THREE.Group();
  {
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.52, 0.56, 0.24, 20),
      new THREE.MeshStandardMaterial({
        color: "#1f2937",
        roughness: 0.45,
        metalness: 0.6,
      }),
    );
    base.position.y = 0.16;
    vacuumTemplate.add(base);

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 16, 12),
      new THREE.MeshStandardMaterial({
        color: "#99f6e4",
        emissive: "#2dd4bf",
        emissiveIntensity: 0.5,
        roughness: 0.3,
        metalness: 0.4,
      }),
    );
    dome.scale.set(1, 0.5, 1);
    dome.position.y = 0.3;
    vacuumTemplate.add(dome);

    const bumper = new THREE.Mesh(
      new THREE.TorusGeometry(0.55, 0.05, 6, 24),
      new THREE.MeshBasicMaterial({ color: "#5eead4" }),
    );
    bumper.rotation.x = Math.PI / 2;
    bumper.position.y = 0.12;
    vacuumTemplate.add(bumper);

    const brush = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 0.3, 0.08, 16),
      new THREE.MeshStandardMaterial({
        color: "#fbbf24",
        emissive: "#f59e0b",
        emissiveIntensity: 0.4,
        roughness: 0.5,
      }),
    );
    brush.position.set(0, 0.06, 0.38);
    brush.rotation.z = Math.PI / 2;
    vacuumTemplate.add(brush);

    const lamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.08, 8, 8),
      new THREE.MeshBasicMaterial({ color: "#ecfeff" }),
    );
    lamp.position.set(0, 0.56, 0);
    vacuumTemplate.add(lamp);
  }

  function activeStationCount() {
    if (config.vacuumCount <= 0) return 0;
    return Math.min(Math.max(1, config.stationCount), stations.length);
  }

  function stationShare() {
    const visual = activeStationCount();
    return visual > 0 ? Math.max(1, config.stationCount) / visual : 1;
  }

  function stationCapacityNow() {
    return Math.max(1, Math.round(config.stationCapacity * stationShare()));
  }

  function totalStationCapacityNow() {
    const visual = activeStationCount();
    return visual > 0 ? stationCapacityNow() * visual : 0;
  }

  function syncStations() {
    const visual = activeStationCount();
    const capacity = stationCapacityNow();
    stations.forEach((station, index) => {
      const active = index < visual;
      station.group.visible = active;
      if (!active) {
        station.dust = 0;
        station.flight = null;
        station.rocket.visible = true;
        station.rocket.position.set(3.7, 0, 2.6);
        station.rocket.rotation.set(0, 0, 0);
        return;
      }
      station.capacity = capacity;
      station.dust = Math.min(station.dust, capacity);
    });
  }

  function syncVacuums() {
    const stationTotal = activeStationCount();
    const visualCount = stationTotal > 0 ? Math.min(config.vacuumCount, 10) : 0;
    const share = visualCount > 0 ? config.vacuumCount / visualCount : 1;
    const capacity = Math.max(
      VACUUM_CAPACITY,
      Math.round(VACUUM_CAPACITY * share),
    );

    while (vacuumVisuals.length > visualCount) {
      const vacuum = vacuumVisuals.pop();
      if (!vacuum) break;
      scene.remove(vacuum.group);
    }

    vacuumVisuals.forEach((vacuum, index) => {
      vacuum.capacity = capacity;
      vacuum.station = index % Math.max(1, stationTotal);
    });

    for (let i = vacuumVisuals.length; i < visualCount; i++) {
      const stationIndex = i % Math.max(1, stationTotal);
      const station = stations[stationIndex] ?? stations[0];
      const group = vacuumTemplate.clone();
      const angle = (i / Math.max(1, visualCount)) * Math.PI * 2;
      const x = station.x + Math.cos(angle) * 3.2;
      const z = station.z + Math.sin(angle) * 3.2;
      group.position.set(x, heightAt(x, z) + 0.02, z);
      scene.add(group);
      vacuumVisuals.push({
        group,
        brush: group.children[3] as THREE.Mesh,
        target: -1,
        phase: Math.random() * 10,
        cargo: 0,
        capacity,
        station: stationIndex,
        mode: "seek",
      });
    }
  }

  /* ---------------------------------------------------------------- */
  /* Capsules                                                          */
  /* ---------------------------------------------------------------- */

  const capsuleMaterial = new THREE.MeshStandardMaterial({
    color: "#ddd6fe",
    emissive: "#8b5cf6",
    emissiveIntensity: 1.3,
    roughness: 0.3,
    metalness: 0.5,
  });
  const capsuleBandMaterial = new THREE.MeshBasicMaterial({
    color: "#f5f3ff",
  });

  function buildCapsule(): THREE.Group {
    const capsule = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 12, 10),
      capsuleMaterial,
    );
    body.scale.set(1, 1.5, 1);
    capsule.add(body);
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(0.29, 0.028, 6, 20),
      capsuleBandMaterial,
    );
    band.rotation.x = Math.PI / 2;
    capsule.add(band);
    return capsule;
  }

  const creditPopups: CreditPopup[] = [];

  function spawnCreditPopup(
    value: number,
    x = DRONE_PAD_X,
    y = dronePadY + 2.4,
    z = DRONE_PAD_Z,
    color = "#f3e8ff",
    glow = "#a855f7",
  ) {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 58px system-ui, sans-serif";
    ctx.shadowColor = glow;
    ctx.shadowBlur = 20;
    ctx.fillStyle = color;
    ctx.fillText(`+$${value.toLocaleString("en-US")}`, 128, 64);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
      }),
    );
    sprite.scale.set(4, 2, 1);
    sprite.position.set(x, y, z);
    scene.add(sprite);
    creditPopups.push({ sprite, life: 1.6 });
  }

  /* ---------------------------------------------------------------- */
  /* Dust                                                              */
  /* ---------------------------------------------------------------- */

  const patches: Patch[] = [];
  let initialDust = 0;
  let remainingDust = 0;
  let clearedPending = false;
  let refillTimer: number | null = null;

  const dustGeometry = new THREE.CircleGeometry(1, 20);
  dustGeometry.rotateX(-Math.PI / 2);
  const dustMaterial = new THREE.MeshStandardMaterial({
    map: createDustTexture(),
    transparent: true,
    depthWrite: false,
    roughness: 1,
    metalness: 0,
    color: "#ffffff",
  });
  const dustMesh = new THREE.InstancedMesh(
    dustGeometry,
    dustMaterial,
    PATCH_MAX,
  );
  dustMesh.name = "dust";
  dustMesh.renderOrder = 2;
  dustMesh.frustumCulled = false;
  scene.add(dustMesh);

  const dustColors = {
    normal: new THREE.Color("#e0a271"),
    rich: new THREE.Color("#ffd493"),
  };

  function updatePatchMatrix(index: number) {
    const patch = patches[index];
    if (!patch) return;
    const fraction = patch.base > 0 ? patch.dust / patch.base : 0;
    const scale =
      fraction < 0.015 ? 0 : patch.radius * (0.3 + 0.7 * Math.min(1, fraction));
    dummy.position.set(
      patch.x,
      heightAt(patch.x, patch.z) + 0.045 + index * 0.0004,
      patch.z,
    );
    dummy.rotation.set(0, patch.rot, 0);
    dummy.scale.set(scale, 1, scale);
    dummy.updateMatrix();
    dustMesh.setMatrixAt(index, dummy.matrix);
  }

  function spawnDust(def: SectorDef) {
    if (refillTimer !== null) {
      window.clearTimeout(refillTimer);
      refillTimer = null;
    }
    clearedPending = false;
    patches.length = 0;

    const count = Math.min(PATCH_MAX, def.patchCount);
    const weights: number[] = [];
    let totalWeight = 0;
    for (let i = 0; i < count; i++) {
      const rich = Math.random() < 0.12;
      const weight = rich ? 2.1 : 0.75 + Math.random() * 0.5;
      weights.push(weight);
      totalWeight += weight;
    }

    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const distance = Math.sqrt(Math.random()) * (WORLD_RADIUS - 6) + 3;
      const x = Math.cos(angle) * distance;
      const z = Math.sin(angle) * distance;
      const rich = weights[i] > 1.5;
      const base = (def.dustUnits * weights[i]) / totalWeight;
      patches.push({
        x,
        z,
        base,
        dust: base,
        rich,
        radius: (rich ? 1.75 : 1.15) + Math.random() * 1.05,
        rot: Math.random() * Math.PI * 2,
      });
    }

    initialDust = def.dustUnits;
    remainingDust = def.dustUnits;
    dustMesh.count = count;
    dustMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < count; i++) {
      updatePatchMatrix(i);
      const color = dustColors.normal
        .clone()
        .lerp(new THREE.Color("#b5673c"), Math.random() * 0.5);
      if (patches[i].rich) color.lerp(dustColors.rich, 0.8);
      dustMesh.setColorAt(i, color);
    }
    if (dustMesh.instanceColor) dustMesh.instanceColor.needsUpdate = true;
    dustMesh.instanceMatrix.needsUpdate = true;
  }

  spawnDust(config.sector);

  /* ---------------------------------------------------------------- */
  /* Particles                                                         */
  /* ---------------------------------------------------------------- */

  const particlePositions = new Float32Array(PARTICLE_COUNT * 3);
  const particleVelocity = new Float32Array(PARTICLE_COUNT * 3);
  const particleLife = new Float32Array(PARTICLE_COUNT);
  particlePositions.fill(-999);
  const particleGeometry = new THREE.BufferGeometry();
  particleGeometry.setAttribute(
    "position",
    new THREE.BufferAttribute(particlePositions, 3),
  );
  const particleMaterial = new THREE.PointsMaterial({
    color: "#ffd7a8",
    size: 0.22,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const particles = new THREE.Points(particleGeometry, particleMaterial);
  particles.frustumCulled = false;
  scene.add(particles);

  function spawnParticles(x: number, y: number, z: number, amount: number) {
    for (let n = 0; n < amount; n++) {
      let slot = -1;
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        if (particleLife[i] <= 0) {
          slot = i;
          break;
        }
      }
      if (slot < 0) return;
      const i3 = slot * 3;
      const spread = 0.7;
      particlePositions[i3] = x + (Math.random() - 0.5) * spread;
      particlePositions[i3 + 1] = y + Math.random() * 0.3;
      particlePositions[i3 + 2] = z + (Math.random() - 0.5) * spread;
      particleVelocity[i3] = (Math.random() - 0.5) * 1.6;
      particleVelocity[i3 + 1] = 1.2 + Math.random() * 2.2;
      particleVelocity[i3 + 2] = (Math.random() - 0.5) * 1.6;
      particleLife[slot] = 0.5 + Math.random() * 0.6;
    }
    particleGeometry.attributes.position.needsUpdate = true;
  }

  /* ---------------------------------------------------------------- */
  /* Tool and sweep ring                                               */
  /* ---------------------------------------------------------------- */

  const toolBase = new THREE.Vector3(0.46, -0.5, -0.86);
  let toolGroup = buildToolMesh(config.toolIndex);
  toolGroup.position.copy(toolBase);
  toolGroup.rotation.set(0.06, -0.28, 0.06);
  camera.add(toolGroup);

  const ringMaterial = new THREE.MeshBasicMaterial({
    color: "#ffc186",
    transparent: true,
    opacity: 0.3,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const sweepRing = new THREE.Mesh(
    new THREE.RingGeometry(0.86, 1, 64),
    ringMaterial,
  );
  sweepRing.rotation.x = -Math.PI / 2;
  sweepRing.visible = false;
  sweepRing.renderOrder = 3;
  scene.add(sweepRing);

  /* ---------------------------------------------------------------- */
  /* Drones                                                            */
  /* ---------------------------------------------------------------- */

  const droneVisuals: DroneVisual[] = [];
  const droneTemplate = new THREE.Group();
  {
    const body = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.22, 0),
      new THREE.MeshStandardMaterial({
        color: "#d8f7ff",
        emissive: "#54e6ff",
        emissiveIntensity: 1.4,
        roughness: 0.3,
        metalness: 0.6,
      }),
    );
    droneTemplate.add(body);
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.34, 0.035, 8, 24),
      new THREE.MeshBasicMaterial({ color: "#7df3ff" }),
    );
    halo.rotation.x = Math.PI / 2;
    droneTemplate.add(halo);
  }

  function syncDrones() {
    const visualCount = Math.min(config.droneCount, 8);
    const share = visualCount > 0 ? config.droneCount / visualCount : 1;
    const capacity = Math.max(DRONE_CAPSULE, Math.round(DRONE_CAPSULE * share));

    while (droneVisuals.length > visualCount) {
      const drone = droneVisuals.pop();
      if (!drone) break;
      if (drone.flight) scene.remove(drone.flight.capsule);
      scene.remove(drone.group);
    }

    for (const drone of droneVisuals) drone.capacity = capacity;

    for (let i = droneVisuals.length; i < visualCount; i++) {
      const group = droneTemplate.clone();
      group.position.set(
        Math.cos(i * 1.7) * 9,
        heightAt(9, 9) + 3 + i * 0.25,
        Math.sin(i * 1.7) * 9,
      );
      scene.add(group);
      const capsule = buildCapsule();
      capsule.position.set(0, -0.42, 0);
      capsule.visible = false;
      group.add(capsule);
      droneVisuals.push({
        group,
        capsule,
        target: -1,
        phase: Math.random() * 10,
        cargo: 0,
        capacity,
        flight: null,
      });
    }
  }

  /* ---------------------------------------------------------------- */
  /* Cargo relay                                                       */
  /* ---------------------------------------------------------------- */

  const relayGroup = new THREE.Group();
  relayGroup.name = "cargo-relay";
  relayGroup.visible = false;
  {
    const body = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.4, 0),
      new THREE.MeshStandardMaterial({
        color: "#d8f7ff",
        emissive: "#22d3ee",
        emissiveIntensity: 1.2,
        roughness: 0.3,
        metalness: 0.6,
      }),
    );
    relayGroup.add(body);
    const crate = new THREE.Mesh(
      new THREE.BoxGeometry(0.52, 0.4, 0.52),
      new THREE.MeshStandardMaterial({
        color: "#b45309",
        roughness: 0.6,
        metalness: 0.25,
      }),
    );
    crate.position.y = -0.54;
    relayGroup.add(crate);
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.58, 0.045, 8, 28),
      new THREE.MeshBasicMaterial({ color: "#67e8f9" }),
    );
    halo.rotation.x = Math.PI / 2;
    relayGroup.add(halo);
  }
  scene.add(relayGroup);

  let relayFlight: RelayFlight | null = null;
  let depotPulse = 0;

  /* ---------------------------------------------------------------- */
  /* Player state and input                                            */
  /* ---------------------------------------------------------------- */

  const player = {
    x: 0,
    z: 9,
    yaw: 0,
    pitch: -0.1,
    vx: 0,
    vz: 0,
    bob: 0,
    speed: 0,
  };
  let carried = 0;
  let capacity = config.capacity;
  let inputEnabled = true;
  let dragging = false;
  let sweeping = false;
  let toolSwing = 0;
  const mouseSway = { x: 0, y: 0 };
  const lastPointer = { x: 0, y: 0 };
  let particleTimer = 0;
  const keys = new Set<string>();

  function resetPlayer() {
    player.x = 0;
    player.z = 9;
    player.yaw = 0;
    player.pitch = -0.12;
    player.vx = 0;
    player.vz = 0;
  }

  function look(dx: number, dy: number, sensitivity: number) {
    player.yaw -= dx * sensitivity;
    player.pitch -= dy * sensitivity;
    player.pitch = THREE.MathUtils.clamp(player.pitch, -1.35, 1.15);
    mouseSway.x = THREE.MathUtils.clamp(mouseSway.x + dx * 0.0015, -1, 1);
    mouseSway.y = THREE.MathUtils.clamp(mouseSway.y + dy * 0.0015, -1, 1);
  }

  function onPointerDown(event: PointerEvent) {
    if (!inputEnabled || event.button !== 0) return;
    dragging = true;
    lastPointer.x = event.clientX;
    lastPointer.y = event.clientY;
    renderer.domElement.setPointerCapture?.(event.pointerId);
    renderer.domElement.style.cursor = "grabbing";
  }

  function onPointerMove(event: PointerEvent) {
    if (!dragging) return;
    const dx = event.clientX - lastPointer.x;
    const dy = event.clientY - lastPointer.y;
    lastPointer.x = event.clientX;
    lastPointer.y = event.clientY;
    look(dx, dy, 0.0045);
  }

  function onPointerUp(event: PointerEvent) {
    dragging = false;
    renderer.domElement.style.cursor = "grab";
    if (renderer.domElement.hasPointerCapture?.(event.pointerId)) {
      renderer.domElement.releasePointerCapture(event.pointerId);
    }
  }

  function onKeyDown(event: KeyboardEvent) {
    const target = event.target as HTMLElement | null;
    if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
    if (!inputEnabled) return;
    if (event.code === "Space" || event.code.startsWith("Arrow")) {
      event.preventDefault();
    }
    keys.add(event.code);
  }

  function onKeyUp(event: KeyboardEvent) {
    keys.delete(event.code);
  }

  function onBlur() {
    keys.clear();
    dragging = false;
    renderer.domElement.style.cursor = "grab";
  }

  renderer.domElement.addEventListener("pointerdown", onPointerDown);
  renderer.domElement.addEventListener("pointermove", onPointerMove);
  renderer.domElement.addEventListener("pointerup", onPointerUp);
  renderer.domElement.addEventListener("pointercancel", onPointerUp);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);

  function setInputEnabled(enabled: boolean) {
    inputEnabled = enabled;
    if (!enabled) {
      keys.clear();
      dragging = false;
      mouseSway.x = 0;
      mouseSway.y = 0;
      renderer.domElement.style.cursor = "grab";
    }
  }

  /* ---------------------------------------------------------------- */
  /* Aiming and sweeping                                               */
  /* ---------------------------------------------------------------- */

  function computeAimPoint() {
    camera.getWorldDirection(forward);
    const startX = camera.position.x;
    const startZ = camera.position.z;
    let px = startX;
    let pz = startZ;
    let py = camera.position.y;
    let found = false;

    if (forward.y < -0.02) {
      for (let step = 0; step < 26; step++) {
        px += forward.x * 0.45;
        pz += forward.z * 0.45;
        py += forward.y * 0.45;
        if (py <= heightAt(px, pz) + 0.2) {
          found = true;
          break;
        }
        if (Math.hypot(px - startX, pz - startZ) > 9) break;
      }
    }

    if (!found) {
      const horizontal = new THREE.Vector2(forward.x, forward.z);
      if (horizontal.lengthSq() < 0.0001) horizontal.set(0, -1);
      horizontal.normalize().multiplyScalar(5);
      px = startX + horizontal.x;
      pz = startZ + horizontal.y;
      py = heightAt(px, pz) + 0.1;
    }

    aimPoint.set(px, heightAt(px, pz) + 0.08, pz);
    return aimPoint;
  }

  function removeFromPatches(center: THREE.Vector3, radius: number, budget: number) {
    let removed = 0;
    const affected: Patch[] = [];
    for (const patch of patches) {
      if (patch.dust <= 0.01) continue;
      const dx = patch.x - center.x;
      const dz = patch.z - center.z;
      if (dx * dx + dz * dz <= radius * radius) affected.push(patch);
    }
    if (affected.length === 0) return 0;

    const share = Math.min(
      budget / affected.length,
      Math.max(...affected.map((patch) => patch.dust)),
    );

    for (let i = 0; i < affected.length; i++) {
      const patch = affected[i];
      const take = Math.min(patch.dust, share, budget - removed);
      if (take <= 0) continue;
      patch.dust -= take;
      removed += take;
      const index = patches.indexOf(patch);
      updatePatchMatrix(index);
    }
    if (removed > 0) {
      remainingDust = Math.max(0, remainingDust - removed);
      dustMesh.instanceMatrix.needsUpdate = true;
    }
    return removed;
  }

  function checkCleared() {
    if (clearedPending || initialDust <= 0) return;
    if (remainingDust <= Math.max(1.5, initialDust * 0.012)) {
      clearedPending = true;
      options.onCleared();
      const sector = config.sector;
      refillTimer = window.setTimeout(() => {
        spawnDust(sector);
      }, 2800);
    }
  }

  function launchCapsule(drone: DroneVisual) {
    const capsule = drone.capsule;
    drone.group.getWorldPosition(scratch);
    const from = scratch.clone();
    const to = new THREE.Vector3(DRONE_PAD_X, dronePadY + 0.55, DRONE_PAD_Z);
    const distance = Math.hypot(to.x - from.x, to.z - from.z);
    const control = from.clone().lerp(to, 0.5);
    control.y = Math.max(from.y, to.y) + 5 + distance * 0.18;

    drone.group.remove(capsule);
    scene.add(capsule);
    capsule.position.copy(from);
    capsule.visible = true;
    capsule.scale.setScalar(1);

    drone.flight = {
      capsule,
      from,
      control,
      to,
      t: 0,
      duration: THREE.MathUtils.clamp(distance / 8 + 1.2, 1.9, 4.2),
      dust: drone.cargo,
    };
    drone.cargo = 0;
  }

  function updateCapsules(dt: number) {
    for (const drone of droneVisuals) {
      const flight = drone.flight;
      if (!flight) {
        const load = drone.cargo / Math.max(1, drone.capacity);
        drone.capsule.visible = drone.cargo > 0.05;
        drone.capsule.scale.setScalar(0.55 + Math.min(1, load) * 0.45);
        continue;
      }

      flight.t = Math.min(1, flight.t + dt / flight.duration);
      const t = flight.t;
      const inv = 1 - t;
      const capsule = flight.capsule;
      capsule.position.set(
        inv * inv * flight.from.x +
          2 * inv * t * flight.control.x +
          t * t * flight.to.x,
        inv * inv * flight.from.y +
          2 * inv * t * flight.control.y +
          t * t * flight.to.y,
        inv * inv * flight.from.z +
          2 * inv * t * flight.control.z +
          t * t * flight.to.z,
      );
      capsule.rotation.y += dt * 3.4;
      capsule.rotation.z += dt * 2.1;

      if (t >= 1) {
        scene.remove(capsule);
        capsule.visible = false;
        capsule.rotation.set(0, 0, 0);
        capsule.scale.setScalar(0.55);
        drone.group.add(capsule);
        capsule.position.set(0, -0.42, 0);

        padPulse = 1;
        const value = Math.round(
          flight.dust * config.price * config.capsuleValue,
        );
        if (value >= 1) spawnCreditPopup(value);
        options.onDroneDelivery(flight.dust);
        drone.flight = null;
      }
    }
  }

  function updateDroneDepot(dt: number, time: number) {
    const wanted = config.droneCount > 0;
    if (wanted) droneDepot.visible = true;
    if (droneDepot.visible) {
      const nextScale = THREE.MathUtils.damp(
        droneDepot.scale.x,
        wanted ? 1 : 0,
        5,
        dt,
      );
      droneDepot.scale.setScalar(Math.max(0.001, nextScale));
      if (!wanted && nextScale < 0.01) droneDepot.visible = false;
    }

    padPulse = Math.max(0, padPulse - dt * 1.1);
    droneRing.rotation.z += dt * (0.5 + padPulse * 2.4);
    droneRing.scale.setScalar(1 + padPulse * 0.16);
    droneRingMaterial.opacity =
      0.55 + Math.sin(time * 2.6) * 0.2 + padPulse * 0.25;
    droneBeacon.intensity = 18 + Math.sin(time * 3.1) * 6 + padPulse * 40;
    droneBeamMaterial.opacity =
      0.16 + Math.sin(time * 1.9) * 0.05 + padPulse * 0.16;
  }

  function updateCreditPopups(dt: number) {
    for (let i = creditPopups.length - 1; i >= 0; i--) {
      const popup = creditPopups[i];
      popup.life -= dt;
      popup.sprite.position.y += dt * 0.9;
      const material = popup.sprite.material as THREE.SpriteMaterial;
      material.opacity = Math.min(1, popup.life / 0.7);
      if (popup.life <= 0) {
        scene.remove(popup.sprite);
        material.map?.dispose();
        material.dispose();
        creditPopups.splice(i, 1);
      }
    }
  }

  function launchRelay() {
    if (carried < 1) return;
    camera.getWorldDirection(forward);
    const from = camera.position
      .clone()
      .addScaledVector(forward, 1.1)
      .add(new THREE.Vector3(0, -0.75, 0));
    const to = new THREE.Vector3(DEPOT_X, depotY + 2.1, DEPOT_Z);
    const distance = Math.hypot(to.x - from.x, to.z - from.z);
    const control = from.clone().lerp(to, 0.5);
    control.y = Math.max(from.y, to.y) + 3 + distance * 0.12;

    relayGroup.position.copy(from);
    relayGroup.visible = true;
    relayFlight = {
      from,
      control,
      to,
      t: 0,
      duration: THREE.MathUtils.clamp(distance / 14 + 1, 1.2, 3.4),
      dust: carried,
    };
    carried = 0;
  }

  function updateRelay(dt: number, time: number) {
    if (!relayFlight) {
      if (config.autoHaul && carried >= Math.max(1, capacity - 0.5)) {
        launchRelay();
      }
      return;
    }

    const flight = relayFlight;
    flight.t = Math.min(1, flight.t + dt / flight.duration);
    const t = flight.t;
    const inv = 1 - t;
    relayGroup.position.set(
      inv * inv * flight.from.x +
        2 * inv * t * flight.control.x +
        t * t * flight.to.x,
      inv * inv * flight.from.y +
        2 * inv * t * flight.control.y +
        t * t * flight.to.y,
      inv * inv * flight.from.z +
        2 * inv * t * flight.control.z +
        t * t * flight.to.z,
    );
    relayGroup.rotation.y += dt * 2.6;
    relayGroup.rotation.z = Math.sin(time * 3) * 0.12;

    if (t >= 1) {
      relayGroup.visible = false;
      relayGroup.rotation.z = 0;
      depotPulse = 1;
      const value = Math.round(flight.dust * config.price);
      if (value >= 1) {
        spawnCreditPopup(
          value,
          DEPOT_X,
          depotY + 2.6,
          DEPOT_Z,
          "#cffafe",
          "#22d3ee",
        );
      }
      options.onCargoDelivery(flight.dust);
      relayFlight = null;
    }
  }

  function startStationRocket(stationIndex?: number) {
    const visual = activeStationCount();
    const indices =
      stationIndex === undefined
        ? stations.map((_, index) => index)
        : [stationIndex];
    let launched = false;
    for (const index of indices) {
      const station = stations[index];
      if (!station || index >= visual) continue;
      if (station.flight || station.dust < 0.5) continue;
      station.flight = {
        t: 0,
        duration: 5.2,
        dust: station.dust,
      };
      station.dust = 0;
      station.rocket.visible = true;
      station.rocket.position.set(3.7, 0, 2.6);
      station.rocket.rotation.set(0, 0, 0);
      station.rocket.scale.setScalar(0.85);
      launched = true;
    }
    return launched;
  }

  function updateVacuums(dt: number, time: number) {
    if (vacuumVisuals.length === 0) return;
    let removedTotal = 0;

    for (const vacuum of vacuumVisuals) {
      vacuum.phase += dt;
      vacuum.brush.rotation.x += dt * 16;
      const x = vacuum.group.position.x;
      const z = vacuum.group.position.z;

      if (vacuum.mode === "seek") {
        let target: Patch | undefined = patches[vacuum.target];
        if (!target || target.dust <= 0.05) {
          let best: Patch | null = null;
          let bestScore = Infinity;
          for (let i = 0; i < 18; i++) {
            const candidate =
              patches[Math.floor(Math.random() * patches.length)];
            if (!candidate || candidate.dust <= 0.05) continue;
            const score = Math.hypot(candidate.x - x, candidate.z - z);
            if (score < bestScore) {
              bestScore = score;
              best = candidate;
            }
          }
          vacuum.target = best ? patches.indexOf(best) : -1;
          target = best ?? undefined;
        }

        if (target) {
          const dx = target.x - x;
          const dz = target.z - z;
          const distance = Math.hypot(dx, dz);
          if (distance > 0.85) {
            const speed = 4.2 * dt;
            vacuum.group.position.x +=
              (dx / distance) * Math.min(speed, distance);
            vacuum.group.position.z +=
              (dz / distance) * Math.min(speed, distance);
          } else {
            const room = vacuum.capacity - vacuum.cargo;
            const take = Math.min(
              target.dust,
              config.vacuumRate * dt,
              room,
              Math.max(0, remainingDust),
            );
            if (take > 0) {
              target.dust -= take;
              vacuum.cargo += take;
              removedTotal += take;
              updatePatchMatrix(patches.indexOf(target));
            }
          }
          if (vacuum.cargo >= vacuum.capacity - 0.001) {
            vacuum.mode = "return";
          }
        } else {
          vacuum.mode = "return";
        }
      } else {
        const station = stations[vacuum.station] ?? stations[0];
        const dx = station.x - x;
        const dz = station.z - z;
        const distance = Math.hypot(dx, dz);
        if (distance > 2.15) {
          const speed = 4.6 * dt;
          vacuum.group.position.x +=
            (dx / distance) * Math.min(speed, distance);
          vacuum.group.position.z +=
            (dz / distance) * Math.min(speed, distance);
        } else if (vacuum.cargo > 0) {
          station.dust = Math.min(
            station.capacity,
            station.dust + vacuum.cargo,
          );
          vacuum.cargo = 0;
          spawnParticles(
            station.x,
            heightAt(station.x, station.z) + 1.2,
            station.z,
            4,
          );
        }
        if (vacuum.cargo <= 0.001) {
          vacuum.mode = "seek";
          vacuum.target = -1;
        }
      }

      vacuum.group.position.y =
        heightAt(vacuum.group.position.x, vacuum.group.position.z) +
        0.02 +
        Math.sin(time * 4 + vacuum.phase) * 0.012;
    }

    if (removedTotal > 0) {
      remainingDust = Math.max(0, remainingDust - removedTotal);
      dustMesh.instanceMatrix.needsUpdate = true;
      checkCleared();
    }
  }

  function updateStation(dt: number, time: number) {
    const visual = activeStationCount();

    for (let index = 0; index < stations.length; index++) {
      const station = stations[index];
      if (index >= visual) {
        station.group.visible = false;
        continue;
      }
      station.group.visible = true;

      if (!station.flight && station.dust >= station.capacity) {
        startStationRocket(index);
      }

      const ratio = THREE.MathUtils.clamp(
        station.dust / Math.max(1, station.capacity),
        0,
        1,
      );
      station.fill.scale.y = Math.max(0.001, ratio);
      station.fill.position.y = 0.3 + (2.4 * ratio) / 2;
      station.fillMaterial.opacity = 0.45 + ratio * 0.45;
      station.ring.rotation.z += dt * (0.3 + ratio * 0.9);
      station.ring.scale.setScalar(1 + (station.flight ? 0.08 : 0));
      station.beacon.intensity =
        20 + ratio * 34 + Math.sin(time * 3.2 + index) * 4;

      if (!station.flight) {
        station.rocket.position.y = Math.sin(time * 1.4 + index) * 0.01;
        continue;
      }

      const flight = station.flight;
      flight.t = Math.min(1, flight.t + dt / flight.duration);
      const t = flight.t;
      station.rocket.position.y = t * t * 48;
      station.rocket.rotation.y += dt * 1.6;
      station.rocket.rotation.z = Math.sin(t * Math.PI) * 0.14;

      if (t >= 1) {
        station.rocket.visible = false;
        station.rocket.position.set(3.7, 0, 2.6);
        station.rocket.rotation.set(0, 0, 0);
        station.flight = null;
        rocketLaunches += 1;
        options.onVacuumDelivery(flight.dust);
      }
    }
  }

  function updateDrones(dt: number, time: number) {
    if (droneVisuals.length === 0 || patches.length === 0) {
      updateCapsules(dt);
      return;
    }
    const share = config.droneCount / droneVisuals.length;
    let removedTotal = 0;

    for (const drone of droneVisuals) {
      drone.phase += dt;
      if (drone.flight) {
        drone.group.position.y += Math.sin(time * 2 + drone.phase) * 0.001;
        continue;
      }

      let target: Patch | undefined = patches[drone.target];
      if (!target || target.dust <= 0.02) {
        let best: Patch | null = null;
        let bestScore = Infinity;
        for (let i = 0; i < 24; i++) {
          const candidate = patches[Math.floor(Math.random() * patches.length)];
          if (!candidate || candidate.dust <= 0.05) continue;
          const score = Math.hypot(
            candidate.x - drone.group.position.x,
            candidate.z - drone.group.position.z,
          );
          if (score < bestScore) {
            bestScore = score;
            best = candidate;
          }
        }
        drone.target = best ? patches.indexOf(best) : -1;
        target = best ?? undefined;
      }

      if (target) {
        const targetY = heightAt(target.x, target.z) + 2.6;
        const dx = target.x - drone.group.position.x;
        const dz = target.z - drone.group.position.z;
        const distance = Math.hypot(dx, dz);
        const speed = 7.5 * dt;
        if (distance > 1.2) {
          drone.group.position.x += (dx / distance) * Math.min(speed, distance);
          drone.group.position.z += (dz / distance) * Math.min(speed, distance);
        }
        drone.group.position.y = THREE.MathUtils.lerp(
          drone.group.position.y,
          targetY + Math.sin(time * 2 + drone.phase) * 0.25,
          0.08,
        );
        drone.group.rotation.y += dt * 1.8;

        if (distance < 1.8) {
          const room = drone.capacity - drone.cargo;
          const take = Math.min(
            target.dust,
            share * config.droneRate * dt,
            room,
            Math.max(0, remainingDust),
          );
          if (take > 0) {
            target.dust -= take;
            drone.cargo += take;
            removedTotal += take;
            updatePatchMatrix(patches.indexOf(target));
          }
        }
      } else {
        drone.group.position.y += Math.sin(time * 2 + drone.phase) * 0.002;
      }

      if (drone.cargo >= drone.capacity - 0.001) launchCapsule(drone);
    }

    updateCapsules(dt);

    if (removedTotal > 0) {
      remainingDust = Math.max(0, remainingDust - removedTotal);
      dustMesh.instanceMatrix.needsUpdate = true;
      checkCleared();
    }
  }

  /* ---------------------------------------------------------------- */
  /* Resize                                                            */
  /* ---------------------------------------------------------------- */

  function resize() {
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  resize();

  /* ---------------------------------------------------------------- */
  /* Frame loop                                                        */
  /* ---------------------------------------------------------------- */

  let disposed = false;
  function animate() {
    if (disposed) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    const time = clock.elapsedTime;

    // Keyboard look (arrow keys) for mouse-free play.
    if (inputEnabled) {
      const turn = 2.0 * dt;
      if (keys.has("ArrowLeft")) player.yaw += turn;
      if (keys.has("ArrowRight")) player.yaw -= turn;
      if (keys.has("ArrowUp")) player.pitch += turn * 0.75;
      if (keys.has("ArrowDown")) player.pitch -= turn * 0.75;
      player.pitch = THREE.MathUtils.clamp(player.pitch, -1.35, 1.15);
    }

    // Movement.
    const canMove = inputEnabled;
    const forwardInput = canMove
      ? (keys.has("KeyW") ? 1 : 0) - (keys.has("KeyS") ? 1 : 0)
      : 0;
    const sideInput = canMove
      ? (keys.has("KeyD") ? 1 : 0) - (keys.has("KeyA") ? 1 : 0)
      : 0;
    const sprint = keys.has("ShiftLeft") || keys.has("ShiftRight");
    const maxSpeed = sprint ? 9.5 : 6.2;

    const sin = Math.sin(player.yaw);
    const cos = Math.cos(player.yaw);
    let desiredX = (-sin * forwardInput + cos * sideInput) * maxSpeed;
    let desiredZ = (-cos * forwardInput - sin * sideInput) * maxSpeed;
    if (forwardInput === 0 && sideInput === 0) {
      desiredX = 0;
      desiredZ = 0;
    }
    player.vx = THREE.MathUtils.damp(player.vx, desiredX, 8, dt);
    player.vz = THREE.MathUtils.damp(player.vz, desiredZ, 8, dt);
    player.x += player.vx * dt;
    player.z += player.vz * dt;

    const radius = Math.hypot(player.x, player.z);
    if (radius > WORLD_RADIUS) {
      player.x = (player.x / radius) * WORLD_RADIUS;
      player.z = (player.z / radius) * WORLD_RADIUS;
    }

    player.speed = Math.hypot(player.vx, player.vz);
    player.bob += dt * (2.5 + player.speed * 1.4);
    const bobAmount = Math.min(1, player.speed / 6) * 0.045;

    camera.position.set(
      player.x,
      heightAt(player.x, player.z) + EYE_HEIGHT + Math.sin(player.bob) * bobAmount,
      player.z,
    );
    camera.rotation.set(player.pitch, player.yaw, 0);

    // Sweeping.
    const cursor = computeAimPoint();
    sweeping = inputEnabled && (dragging || keys.has("Space"));
    sweepRing.visible = inputEnabled;
    sweepRing.position.copy(cursor);
    sweepRing.scale.setScalar(TOOLS[config.toolIndex].radius);
    ringMaterial.opacity = sweeping
      ? 0.55 + Math.sin(time * 14) * 0.18
      : 0.22;

    if (sweeping) {
      const budget = Math.min(
        config.power * 1.25 * dt,
        Math.max(0, capacity - carried),
      );
      if (budget > 0.001) {
        const removed = removeFromPatches(
          cursor,
          TOOLS[config.toolIndex].radius,
          budget,
        );
        carried = Math.min(capacity, carried + removed);
        if (removed > 0.01) {
          particleTimer += dt;
          if (particleTimer > 0.09) {
            particleTimer = 0;
            const sample = patches[Math.floor(Math.random() * patches.length)];
            if (sample && sample.dust > 0) {
              spawnParticles(
                sample.x,
                heightAt(sample.x, sample.z) + 0.2,
                sample.z,
                3,
              );
            }
          }
        }
      }
      toolSwing = Math.sin(time * 20) * 0.16;
      checkCleared();
    } else {
      toolSwing = THREE.MathUtils.damp(toolSwing, 0, 8, dt);
    }

    // Particles.
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      if (particleLife[i] <= 0) continue;
      particleLife[i] -= dt;
      const i3 = i * 3;
      particlePositions[i3] += particleVelocity[i3] * dt;
      particlePositions[i3 + 1] += particleVelocity[i3 + 1] * dt;
      particlePositions[i3 + 2] += particleVelocity[i3 + 2] * dt;
      particleVelocity[i3 + 1] -= 3.4 * dt;
      if (particleLife[i] <= 0) {
        particlePositions[i3 + 1] = -999;
      }
    }
    particleGeometry.attributes.position.needsUpdate = true;

    // Tool sway and bob.
    mouseSway.x = THREE.MathUtils.damp(mouseSway.x, 0, 7, dt);
    mouseSway.y = THREE.MathUtils.damp(mouseSway.y, 0, 7, dt);
    const bob = Math.sin(player.bob) * 0.02 * Math.min(1, player.speed / 6);
    toolGroup.position.set(
      toolBase.x + mouseSway.x * 0.05,
      toolBase.y + bob + toolSwing * 0.03,
      toolBase.z + toolSwing * 0.09,
    );
    toolGroup.rotation.set(
      0.06 + mouseSway.y * 0.12,
      -0.28 + mouseSway.x * 0.15,
      0.06 + toolSwing,
    );

    updateDrones(dt, time);
    updateDroneDepot(dt, time);
    updateRelay(dt, time);
    updateVacuums(dt, time);
    updateStation(dt, time);
    updateCreditPopups(dt);
    playerRocketRing.rotation.z += dt * 0.7;
    playerRocketLabel.visible = inputEnabled;
    depotPulse = Math.max(0, depotPulse - dt * 1.1);
    ring.rotation.z += dt * (0.4 + depotPulse * 2.2);
    ring.scale.setScalar(1 + depotPulse * 0.12);
    glowMaterial.opacity =
      0.55 + Math.sin(time * 2.2) * 0.12 + depotPulse * 0.3;
    beacon.intensity = 45 + Math.sin(time * 3) * 12 + depotPulse * 40;

    renderer.render(scene, camera);
  }
  renderer.setAnimationLoop(animate);

  /* ---------------------------------------------------------------- */
  /* Public API                                                        */
  /* ---------------------------------------------------------------- */

  function configure(next: WorldConfig) {
    const sectorChanged = next.sector.id !== currentSectorId;
    const toolChanged = next.toolIndex !== config.toolIndex;
    const dronesChanged = next.droneCount !== config.droneCount;
    const vacuumsChanged = next.vacuumCount !== config.vacuumCount;
    const stationsChanged = next.stationCount !== config.stationCount;

    config = { ...next };
    capacity = next.capacity;

    if (sectorChanged) {
      currentSectorId = next.sector.id;
      buildScenery(next.sector);
      spawnDust(next.sector);
      resetPlayer();
    }

    if (toolChanged) {
      camera.remove(toolGroup);
      toolGroup.traverse((object) => {
        if (object instanceof THREE.Mesh) object.geometry.dispose();
      });
      toolGroup = buildToolMesh(next.toolIndex);
      toolGroup.position.copy(toolBase);
      toolGroup.rotation.set(0.06, -0.28, 0.06);
      camera.add(toolGroup);
    }

    if (stationsChanged) syncStations();
    if (dronesChanged) syncDrones();
    if (vacuumsChanged || stationsChanged) syncVacuums();
  }

  function getStatus(): WorldStatus {
    const depotDistance = Math.hypot(player.x - DEPOT_X, player.z - DEPOT_Z);
    const rocketDistance = Math.hypot(player.x - ROCKET_X, player.z - ROCKET_Z);
    const visualStations = activeStationCount();
    const stationDustTotal = stations.reduce(
      (sum, station, index) =>
        index < visualStations ? sum + station.dust : sum,
      0,
    );
    return {
      carried,
      capacity,
      remaining: remainingDust,
      initialDust,
      coverage:
        initialDust > 0
          ? THREE.MathUtils.clamp(1 - remainingDust / initialDust, 0, 1)
          : 0,
      depotDistance,
      inRange: depotDistance <= DEPOT_RANGE,
      active: inputEnabled,
      sweeping,
      drones: config.droneCount,
      capsules: droneVisuals.reduce(
        (count, drone) => count + (drone.flight ? 1 : 0),
        0,
      ),
      relayActive: config.autoHaul,
      vacuums: config.vacuumCount,
      stations: visualStations,
      stationDust: stationDustTotal,
      stationCapacity: totalStationCapacityNow(),
      rocketLaunches,
      nearRocket: rocketDistance <= ROCKET_RANGE,
      rocketDistance,
    };
  }

  function sell() {
    const amount = Math.floor(carried);
    carried = Math.max(0, carried - amount);
    return amount;
  }

  function resetSector() {
    spawnDust(config.sector);
    resetPlayer();
    carried = 0;
    rocketLaunches = 0;
    for (const station of stations) {
      station.dust = 0;
      station.flight = null;
      station.rocket.visible = true;
      station.rocket.position.set(3.7, 0, 2.6);
      station.rocket.rotation.set(0, 0, 0);
    }
    for (const vacuum of vacuumVisuals) {
      vacuum.cargo = 0;
      vacuum.mode = "seek";
      vacuum.target = -1;
    }
    if (relayFlight) {
      relayFlight = null;
      relayGroup.visible = false;
      relayGroup.rotation.z = 0;
    }
    depotPulse = 0;
  }

  function dispose() {
    disposed = true;
    renderer.setAnimationLoop(null);
    if (refillTimer !== null) window.clearTimeout(refillTimer);
    renderer.domElement.removeEventListener("pointerdown", onPointerDown);
    renderer.domElement.removeEventListener("pointermove", onPointerMove);
    renderer.domElement.removeEventListener("pointerup", onPointerUp);
    renderer.domElement.removeEventListener("pointercancel", onPointerUp);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", onBlur);
    resizeObserver.disconnect();
    scene.traverse((object) => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Points) {
        object.geometry.dispose();
        const material = object.material;
        if (Array.isArray(material)) material.forEach((m) => m.dispose());
        else material.dispose();
      } else if (object instanceof THREE.Sprite) {
        object.material.map?.dispose();
        object.material.dispose();
      }
    });
    renderer.dispose();
    renderer.domElement.remove();
  }

  return {
    configure,
    getStatus,
    sell,
    resetSector,
    setInputEnabled,
    launchStationRocket: startStationRocket,
    dispose,
  };
}
