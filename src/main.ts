import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d";
import "./style.css";

const statusEl = document.getElementById("status") as HTMLDivElement;

// --- Physics world (Rapier) -----------------------------------------------
// The non-compat @dimforge/rapier3d build loads its WASM module at import
// time (handled by vite-plugin-wasm), so there is no init() to await here.
// A World owns every rigid body and collider and steps the simulation.
const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });

// Static ground: a fixed rigid body with a 20x20 cuboid collider.
const groundBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
world.createCollider(RAPIER.ColliderDesc.cuboid(10, 0.1, 10), groundBody);

// Dynamic cube: falls under gravity, spins, and bounces on the ground.
// Note: restitution (bounciness) lives on the *collider*, not the body.
const cubeBody = world.createRigidBody(
  RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(0, 4, 0)
    .setLinvel(0.5, 0, 0)
    .setAngvel({ x: 2, y: 3, z: 1 }),
);
world.createCollider(
  RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.5)
    .setRestitution(0.5)
    .setFriction(0.8),
  cubeBody,
);

// Prove the physics engine is live before we touch graphics at all.
world.timestep = 1 / 60;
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
scene.fog = new THREE.Fog(0x050510, 12, 30);

const camera = new THREE.PerspectiveCamera(
  60,
  window.innerWidth / window.innerHeight,
  0.1,
  100,
);
camera.position.set(4, 3, 6);
camera.lookAt(0, 0.5, 0);

// --- Lights ---------------------------------------------------------------
scene.add(new THREE.AmbientLight(0x223344, 1.5));
const key = new THREE.DirectionalLight(0xffffff, 2);
key.position.set(5, 8, 4);
scene.add(key);

const groundMesh = new THREE.Mesh(
  new THREE.BoxGeometry(20, 0.2, 20),
  new THREE.MeshStandardMaterial({ color: 0x101020, roughness: 0.9 }),
);
groundMesh.position.y = -0.1;
scene.add(groundMesh);

const cubeMesh = new THREE.Mesh(
  new THREE.BoxGeometry(1, 1, 1),
  new THREE.MeshStandardMaterial({
    color: 0xffcc00,
    emissive: 0xff8800,
    emissiveIntensity: 0.4,
    roughness: 0.3,
    metalness: 0.1,
  }),
);
scene.add(cubeMesh);

statusEl.textContent = "Neon Taxi — physics cube (Rapier + Three.js)";

// --- Main loop ------------------------------------------------------------
// Fixed timestep: physics wants consistent dt for stable simulation.
// We step the world at ~60 Hz and copy body transforms onto the meshes.
let last = performance.now();
let accumulator = 0;
const fixedDt = 1 / 60;

function frame(now: number) {
  accumulator += Math.min((now - last) / 1000, 0.25); // clamp long tab-outs
  last = now;
  while (accumulator >= fixedDt) {
    world.step();
    accumulator -= fixedDt;
  }

  const t = cubeBody.translation();
  const r = cubeBody.rotation();
  cubeMesh.position.set(t.x, t.y, t.z);
  cubeMesh.quaternion.set(r.x, r.y, r.z, r.w);

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});