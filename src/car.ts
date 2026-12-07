import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d";
import { CONFIG } from "./config";
import type { Input } from "./input";

/** Wheel indices, used everywhere below. */
export const WHEEL = { FL: 0, FR: 1, RL: 2, RR: 3 } as const;

/**
 * Step 3: real vehicle physics via Rapier's raycast vehicle controller
 * (a port of Bullet's btRaycastVehicle).
 *
 * How it works, in one breath: the car is a single dynamic rigid body (the
 * chassis). Each wheel is a ray cast straight down from its attachment point
 * on the chassis. When a ray hits the ground, the controller
 *   1. pushes the chassis up along a spring (stiffness + compression/
 *      relaxation damping = the suspension), and
 *   2. applies tire friction at the contact point: `frictionSlip` scales
 *      longitudinal grip (acceleration/braking traction) and
 *      `sideFrictionStiffness` scales lateral grip (how hard the tire resists
 *      sliding sideways — i.e. how "drifty" the car is).
 * Driving is three numbers per wheel: engine force (N along the wheel's
 * forward direction), brake (N opposing rotation), steering angle (rad).
 * There are no wheel rigid bodies; we render wheels from the controller's
 * reported suspension length, spin angle and steering angle.
 *
 * Loop order matters: set inputs → controller.updateVehicle(dt) (rays are
 * cast and forces applied to the chassis velocity) → world.step() integrates.
 */
export class Car {
  readonly body: RAPIER.RigidBody;
  readonly controller: RAPIER.DynamicRayCastVehicleController;
  readonly group = new THREE.Group();

  /** Smoothed steering input, -1..1. */
  private appliedSteer = 0;
  /** Last wheel angle commanded to the front wheels (rad), for rendering. */
  private appliedWheelAngle = 0;

  private wheelSpin: THREE.Mesh[] = [];
  private wheelSteer: THREE.Group[] = [];
  /** Chassis-local attachment points, kept for anti-roll force application. */
  private wheelLocal: THREE.Vector3[] = [];

  constructor(world: RAPIER.World) {
    const c = CONFIG.car;

    // --- Chassis ------------------------------------------------------------
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0, c.spawnHeight, 0)
        .setAdditionalMass(c.mass)
        // A little damping keeps small numerical jitter from accumulating
        // into visible shake; real cars have this too (drag, bushings).
        .setLinearDamping(0.05)
        .setAngularDamping(0.2),
    );
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(c.halfExtents.x, c.halfExtents.y, c.halfExtents.z)
        .setFriction(0.6)
        .setRestitution(0.1),
      this.body,
    );

    // --- Vehicle controller + wheels -----------------------------------------
    this.controller = world.createVehicleController(this.body);
    const w = c.wheels;
    const positions = [
      { x: -w.trackHalf, y: w.attachY, z: -w.wheelbaseHalf }, // FL
      { x: w.trackHalf, y: w.attachY, z: -w.wheelbaseHalf }, // FR
      { x: -w.trackHalf, y: w.attachY, z: w.wheelbaseHalf }, // RL
      { x: w.trackHalf, y: w.attachY, z: w.wheelbaseHalf }, // RR
    ];
    for (const p of positions) {
      this.controller.addWheel(
        p,
        { x: 0, y: -1, z: 0 }, // suspension ray points down (chassis -Y)
        { x: 1, y: 0, z: 0 }, // axle = chassis X (wheels roll around it)
        w.suspensionRestLength,
        w.radius,
      );
    }
    this.applyWheelTuning();

    // --- Visuals --------------------------------------------------------------
    const paint = new THREE.MeshStandardMaterial({
      color: 0xffcc00,
      emissive: 0x553300,
      emissiveIntensity: 0.35,
      roughness: 0.35,
      metalness: 0.2,
    });
    const glass = new THREE.MeshStandardMaterial({
      color: 0x112233,
      roughness: 0.15,
      metalness: 0.6,
    });
    const bodyMesh = new THREE.Mesh(
      new THREE.BoxGeometry(c.halfExtents.x * 2, c.halfExtents.y * 2, c.halfExtents.z * 2),
      paint,
    );
    const cabMesh = new THREE.Mesh(
      new THREE.BoxGeometry(c.halfExtents.x * 1.6, c.halfExtents.y * 1.1, c.halfExtents.z * 0.9),
      glass,
    );
    // The model faces -Z (Three.js convention). Verified against Rapier's
    // source (ray_cast_vehicle_controller.rs): the wheel forward direction is
    // `contact_normal × axle`, which for axle +X is -Z — so positive engine
    // force drives the car towards -Z, i.e. visually forwards. No sign flip
    // needed on engine force; the flips we do need are documented below.
    cabMesh.position.set(0, c.halfExtents.y * 1.3, -c.halfExtents.z * 0.15);
    this.group.add(bodyMesh, cabMesh);

    // Wheels: an outer group handles steering yaw + suspension height,
    // an inner mesh handles rolling spin. Cylinder axis is Y by default, so
    // rotate the geometry once to make it roll around X.
    const wheelGeo = new THREE.CylinderGeometry(w.radius, w.radius, 0.28, 20);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });
    for (const p of positions) {
      const steerGroup = new THREE.Group();
      steerGroup.position.set(p.x, p.y, p.z);
      const spin = new THREE.Mesh(wheelGeo, wheelMat);
      steerGroup.add(spin);
      this.group.add(steerGroup);
      this.wheelSteer.push(steerGroup);
      this.wheelSpin.push(spin);
      this.wheelLocal.push(new THREE.Vector3(p.x, p.y, p.z));
    }
  }

  /**
   * Push suspension/grip values from CONFIG into the live controller.
   * Needed because Rapier's controller keeps its own per-wheel copy of these
   * numbers — editing CONFIG alone would change nothing until this runs.
   * (Engine/brake forces don't need this: update() reads CONFIG each frame.)
   */
  applyWheelTuning(): void {
    const c = CONFIG.car;
    for (let i = 0; i < this.controller.numWheels(); i++) {
      this.controller.setWheelSuspensionStiffness(i, c.suspension.stiffness);
      this.controller.setWheelSuspensionCompression(i, c.suspension.compression);
      this.controller.setWheelSuspensionRelaxation(i, c.suspension.relaxation);
      this.controller.setWheelMaxSuspensionForce(i, c.suspension.maxForce);
      this.controller.setWheelFrictionSlip(i, c.grip.frictionSlip);
      this.controller.setWheelSideFrictionStiffness(i, c.grip.sideFrictionStiffness);
    }
  }

  /** Translate player input into per-wheel engine/brake/steering values. */
  update(input: Input, dt: number): void {
    const c = CONFIG.car;
    const ctrl = this.controller;

    // Smooth the steering input so wheels never snap (frame-rate independent).
    this.appliedSteer +=
      (input.steer - this.appliedSteer) * (1 - Math.exp(-c.steering.response * dt));

    // Speed along the chassis forward axis (+Z); sign = direction of travel.
    const speed = this.forwardSpeed;
    const absSpeed = Math.abs(speed);

    // Steering angle shrinks with speed: full lock at standstill would
    // instantly rip the car sideways (and spin it) at 100 km/h.
    // Sign: Rapier's positive wheel angle yaws towards +X, which is LEFT when
    // facing +Z; our input uses +1 = right, hence the flip.
    this.appliedWheelAngle = -this.appliedSteer * this.steerAngleForSpeed(absSpeed);
    ctrl.setWheelSteering(WHEEL.FL, this.appliedWheelAngle);
    ctrl.setWheelSteering(WHEEL.FR, this.appliedWheelAngle);

    // Longitudinal: decide engine force vs brake per pedal position.
    const throttle = input.throttle;
    const braking = (throttle > 0 && speed < -0.5) || (throttle < 0 && speed > 0.5);
    // Placeholder top-speed taper until step 7 adds real gears: force fades
    // to zero as we approach maxSpeed, like running out of gear.
    const taper = THREE.MathUtils.clamp(1 - absSpeed / c.engine.maxSpeed, 0, 1);

    let engineForce = 0;
    let brake = 0;
    if (braking) {
      brake = c.engine.brakeForce;
    } else if (throttle > 0) {
      engineForce = c.engine.maxForce * throttle * taper; // rear-wheel drive
    } else if (throttle < 0) {
      engineForce = c.engine.maxForce * c.engine.reverseFactor * throttle * taper;
    }
    ctrl.setWheelEngineForce(WHEEL.RL, engineForce);
    ctrl.setWheelEngineForce(WHEEL.RR, engineForce);
    ctrl.setWheelBrake(WHEEL.FL, brake);
    ctrl.setWheelBrake(WHEEL.FR, brake);
    ctrl.setWheelBrake(WHEEL.RL, brake);
    ctrl.setWheelBrake(WHEEL.RR, brake);

    // Handbrake locks the rear wheels only — and (step 6) also cuts rear
    // lateral grip so the tail can step out: that combination is a drift.
    if (input.handbrake) {
      ctrl.setWheelBrake(WHEEL.RL, c.handbrake.brakeForce);
      ctrl.setWheelBrake(WHEEL.RR, c.handbrake.brakeForce);
    }
    const rearSideGrip =
      c.grip.sideFrictionStiffness * (input.handbrake ? c.handbrake.rearGripFactor : 1);
    ctrl.setWheelSideFrictionStiffness(WHEEL.RL, rearSideGrip);
    ctrl.setWheelSideFrictionStiffness(WHEEL.RR, rearSideGrip);

    // Anti-roll bars: equal-and-opposite vertical forces at the two wheels
    // of an axle, proportional to their suspension travel difference.
    this.applyAntiRoll(WHEEL.FL, WHEEL.FR, c.handling.antiRollFront);
    this.applyAntiRoll(WHEEL.RL, WHEEL.RR, c.handling.antiRollRear);

    // Rays are cast here and forces applied to the chassis velocity.
    // EXCLUDE_DYNAMIC keeps wheels from ray-casting against the chassis
    // itself and other dynamic bodies (recommended by the Rapier docs).
    ctrl.updateVehicle(dt, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC);
  }

  /**
   * Anti-roll bar for one axle. Suspension travel difference between the two
   * wheels measures how far the body has rolled; the bar answers with a pair
   * of vertical forces (up on the compressed side, down on the extended one)
   * applied at the wheel points, which is a pure roll-resisting moment.
   * Forces added here live until the next world.step(), which is what we want.
   */
  private applyAntiRoll(left: number, right: number, stiffness: number): void {
    if (stiffness <= 0) return;
    const rest = CONFIG.car.wheels.suspensionRestLength;
    const travelL = rest - (this.controller.wheelSuspensionLength(left) ?? rest);
    const travelR = rest - (this.controller.wheelSuspensionLength(right) ?? rest);
    const f = (travelL - travelR) * stiffness;
    if (f === 0) return;

    const r = this.body.rotation();
    const q = new THREE.Quaternion(r.x, r.y, r.z, r.w);
    const t = this.body.translation();
    const origin = new THREE.Vector3(t.x, t.y, t.z);
    const pl = this.wheelLocal[left].clone().applyQuaternion(q).add(origin);
    const pr = this.wheelLocal[right].clone().applyQuaternion(q).add(origin);

    this.body.addForceAtPoint({ x: 0, y: f, z: 0 }, pl, true);
    this.body.addForceAtPoint({ x: 0, y: -f, z: 0 }, pr, true);
  }

  /** Steering wheel angle (rad) the front wheels get at a given speed. */
  private steerAngleForSpeed(absSpeed: number): number {
    const s = CONFIG.car.steering;
    return s.minAngle + (s.maxAngle - s.minAngle) / (1 + absSpeed / s.falloffSpeed);
  }

  /** Copy physics transforms onto visuals; call after world.step(). */
  syncVisuals(): void {
    const t = this.body.translation();
    const r = this.body.rotation();
    this.group.position.set(t.x, t.y, t.z);
    this.group.quaternion.set(r.x, r.y, r.z, r.w);

    const w = CONFIG.car.wheels;
    for (let i = 0; i < 4; i++) {
      // Suspension length = current spring length; the wheel centre sits
      // that far below its attachment point (rest length when unloaded).
      const len = this.controller.wheelSuspensionLength(i) ?? w.suspensionRestLength;
      this.wheelSteer[i].position.y = w.attachY - len;
      // wheelRotation() grows while rolling towards the wheel forward (-Z);
      // rolling towards -Z is a NEGATIVE rotation about our +X axle, hence -.
      this.wheelSpin[i].rotation.x = -(this.controller.wheelRotation(i) ?? 0);
    }
    // Front wheels yaw with the steering angle we commanded.
    this.wheelSteer[WHEEL.FL].rotation.y = this.appliedWheelAngle;
    this.wheelSteer[WHEEL.FR].rotation.y = this.appliedWheelAngle;
  }

  /** Signed speed along the car's forward axis (-Z model forward), m/s.
   *  Computed ourselves: Rapier's currentVehicleSpeed() is an unsigned
   *  magnitude (linvel().length()), which can't tell forward from reverse. */
  get forwardSpeed(): number {
    const v = this.body.linvel();
    const r = this.body.rotation();
    const q = new THREE.Quaternion(r.x, r.y, r.z, r.w);
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    return v.x * f.x + v.y * f.y + v.z * f.z;
  }

  get speedKmh(): number {
    return Math.abs(this.forwardSpeed) * 3.6;
  }
}