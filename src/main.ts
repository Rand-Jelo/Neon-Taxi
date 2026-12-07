import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d";
import "./style.css";
import { CONFIG } from "./config";
import { Input } from "./input";
import { Car } from "./car";
import { createDebugPanel, bindDebugToggle } from "./debugPanel";

const statusEl = document.getElementById("status") as HTMLDivElement;
const hudEl = document.getElementById("hud") as HTMLDivElement;

// --- Physics world (Rapier) -----------------------------------------------
// The non-compat @dimforge/rapier3d build loads its WASM module at import
// time (handled by vite-plugin-wasm), so there is no init() to await here.
const world = new RAPIER.World({ x: 0, y: CONFIG.world.gravity, z: 0 });

// Flat plane: one fixed body + big cuboid collider.
const groundBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
world.createCollider(
  RAPIER.ColliderDesc.cuboid(CONFIG.world.groundHalfSize, 0.1, CONFIG.world.groundHalfSize),
  groundBody,
);

const car = new Car(world);

// --- Input ------------------------------------------------------------------
const input = new Input();
input.attach();

// Boot probe: one full input → vehicle → physics cycle before any graphics,
// so a broken physics path reports itself even where WebGL is missing.
world.timestep = 1 / 60;
car.update(input, 1 / 60);
world.step();
statusEl.textContent = `Rapier ${RAPIER.version()} ready — starting renderer…`;

// --- Renderer / scene / camera -------------------------------------------
let renderer: THREE.WebGLRenderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
} catch {
  statusEl.textContent = "Rapier ready, but WebGL is not available in this browser.";
  throw new Error("WebGL unavailable");
}
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
document.getElementById("app")!.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050510);
scene.fog = new THREE.Fog(0x050510, 40, 220);

const camera = new THREE.PerspectiveCamera(
  60,
  window.innerWidth / window.innerHeight,
  0.1,
  500,
);

// --- Lights ---------------------------------------------------------------
scene.add(new THREE.AmbientLight(0x223344, 1.5));
const key = new THREE.DirectionalLight(0xffffff, 2);
key.position.set(30, 60, 20);
scene.add(key);

// --- Ground visual --------------------------------------------------------
const groundMesh = new THREE.Mesh(
  new THREE.BoxGeometry(
    CONFIG.world.groundHalfSize * 2,
    0.2,
    CONFIG.world.groundHalfSize * 2,
  ),
  new THREE.MeshStandardMaterial({ color: 0x0c0c18, roughness: 0.95 }),
);
groundMesh.position.y = -0.1;
scene.add(groundMesh);

// Grid lines give a sense of speed on an otherwise featureless plane.
const grid = new THREE.GridHelper(
  CONFIG.world.groundHalfSize * 2,
  CONFIG.world.groundHalfSize, // one cell per 2 m
  0x224466,
  0x14203a,
);
grid.position.y = 0.02;
scene.add(grid);

// --- Prop cubes to bump into ------------------------------------------------
const props: { body: RAPIER.RigidBody; mesh: THREE.Mesh }[] = [];
const propGeo = new THREE.BoxGeometry(1, 1, 1);
const propMat = new THREE.MeshStandardMaterial({
  color: 0x33ddff,
  emissive: 0x0a4455,
  emissiveIntensity: 0.6,
  roughness: 0.4,
});
for (let i = 0; i < 8; i++) {
  const angle = (i / 8) * Math.PI * 2;
  const radius = 18 + (i % 3) * 7;
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(Math.cos(angle) * radius, 0.6, Math.sin(angle) * radius)
      .setAdditionalMass(40),
  );
  world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.5), body);
  const mesh = new THREE.Mesh(propGeo, propMat);
  scene.add(mesh);
  props.push({ body, mesh });
}

scene.add(car.group);

// --- Debug panel (backtick to toggle) -----------------------------------------
bindDebugToggle(createDebugPanel(car));

// --- Chase camera state ------------------------------------------------------
// The camera lerps towards a point behind the car; keeping its own state
// (instead of snapping) is what makes it feel smooth. Step 4 refines this.
const camPos = new THREE.Vector3(0, CONFIG.camera.height, CONFIG.camera.distance);
const camLook = new THREE.Vector3();
let smoothedFov = CONFIG.camera.baseFov;

statusEl.textContent = "Neon Taxi — box car (WASD / arrows / gamepad, ` = tuning)";

// --- Main loop ------------------------------------------------------------
// Fixed timestep: physics wants consistent dt for stable simulation.
let last = performance.now();
let accumulator = 0;
const fixedDt = 1 / 60;

function frame(now: number) {
  const realDt = Math.min((now - last) / 1000, 0.25); // clamp long tab-outs
  last = now;

  input.update();

  accumulator += realDt;
  while (accumulator >= fixedDt) {
    car.update(input, fixedDt);
    world.step();
    accumulator -= fixedDt;
  }

  car.syncVisuals();
  for (const p of props) {
    const t = p.body.translation();
    const r = p.body.rotation();
    p.mesh.position.set(t.x, t.y, t.z);
    p.mesh.quaternion.set(r.x, r.y, r.z, r.w);
  }

  updateChaseCamera(realDt);

  hudEl.textContent = `${car.speedKmh.toFixed(0).padStart(3, " ")} km/h${
    input.gamepadName ? `  ·  🎮 ${input.gamepadName.slice(0, 24)}` : ""
  }`;

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

function updateChaseCamera(dt: number): void {
  const c = CONFIG.camera;
  const carPos = car.group.position;

  // 0..1 ratio of top speed; drives every speed-dependent camera effect.
  const speed = Math.abs(car.forwardSpeed);
  const t = Math.min(speed / CONFIG.car.engine.maxSpeed, 1);

  // Heading from the chassis quaternion: the car model faces -Z (Three.js
  // convention), flattened to XZ so body roll/pitch can't dive the camera.
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(car.group.quaternion);
  fwd.y = 0;
  if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1);
  fwd.normalize();

  // Look-at point: a bit AHEAD of the car, proportional to speed, so at
  // velocity the frame shows where you're going, not where you were.
  const lookTarget = carPos
    .clone()
    .addScaledVector(fwd, c.lookAheadPerSpeed * speed)
    .add(new THREE.Vector3(0, 0.6, 0));

  // Desired rig spot: behind and above, both stretching with speed so the
  // car stays framed while the world rushes past.
  const desired = carPos
    .clone()
    .addScaledVector(fwd, -(c.distance + c.distanceSpeedGain * t))
    .add(new THREE.Vector3(0, c.height + c.heightSpeedGain * t, 0));

  // Frame-rate independent exponential smoothing on both points.
  camPos.lerp(desired, 1 - Math.exp(-c.positionSmooth * dt));
  camera.position.copy(camPos);

  camLook.lerp(lookTarget, 1 - Math.exp(-c.lookSmooth * dt));
  camera.lookAt(camLook);

  // Speed-based FOV: widening the view cone stretches the periphery, which
  // reads as speed (the classic racing-game trick). Smoothed so it eases in
  // instead of popping, and the projection matrix only updates when moving.
  const targetFov = c.baseFov + c.fovSpeedGain * t;
  smoothedFov += (targetFov - smoothedFov) * (1 - Math.exp(-c.fovSmooth * dt));
  if (Math.abs(camera.fov - smoothedFov) > 0.01) {
    camera.fov = smoothedFov;
    camera.updateProjectionMatrix();
  }
}

requestAnimationFrame(frame);

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});