import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d";
import { CONFIG } from "./config";
import type { Input } from "./input";

/**
 * Step 2 box car: a single dynamic rigid body driven by an *arcade* model.
 *
 * The model in one paragraph: we track a scalar `speed` along the car's
 * forward axis and a `yaw` heading. Throttle/brake move `speed` towards its
 * limits with fixed accelerations; steering turns `yaw` at a rate that scales
 * with speed (no turning while parked, less twitchy at top speed). Each frame
 * we write the resulting velocity and yaw rate straight onto the rigid body,
 * so Rapier still resolves collisions with the world — the car can bump into
 * things — but the *driving* feel is fully controlled by the numbers in
 * config.ts. Step 3 replaces this with Rapier's raycast vehicle controller.
 */
export class Car {
  readonly body: RAPIER.RigidBody;
  readonly group = new THREE.Group();

  /** Scalar speed along the car's forward axis, m/s (negative = reversing). */
  speed = 0;
  /** Heading in radians, 0 = -Z (Three.js convention: forward is -Z). */
  yaw = 0;
  /** Smoothed steering value actually applied, -1..1. */
  private appliedSteer = 0;

  constructor(world: RAPIER.World) {
    const { halfExtents, mass, spawnHeight } = CONFIG.car;

    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0, spawnHeight, 0)
        // Lock roll/pitch: the arcade model only ever yaws. Without this,
        // braking torques would tip the box over.
        .enabledRotations(false, true, false)
        .setLinearDamping(0.1)
        .setAdditionalMass(mass),
    );
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(halfExtents.x, halfExtents.y, halfExtents.z)
        .setFriction(1.0)
        .setRestitution(0.1),
      this.body,
    );

    // --- Visuals: body + cab, parented so one transform moves both --------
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
      new THREE.BoxGeometry(halfExtents.x * 2, halfExtents.y * 2, halfExtents.z * 2),
      paint,
    );
    const cabMesh = new THREE.Mesh(
      new THREE.BoxGeometry(halfExtents.x * 1.6, halfExtents.y * 1.1, halfExtents.z * 0.9),
      glass,
    );
    cabMesh.position.set(0, halfExtents.y * 1.3, -halfExtents.z * 0.15);
    this.group.add(bodyMesh, cabMesh);
  }

  /** Integrate the arcade model and write velocities onto the body. */
  update(input: Input, dt: number): void {
    const c = CONFIG.car;

    // Steering: smooth towards the input so the car never snaps sideways.
    // exp(-k*dt) smoothing is frame-rate independent.
    const steerTarget = input.steer;
    this.appliedSteer +=
      (steerTarget - this.appliedSteer) * (1 - Math.exp(-c.steerResponse * dt));

    // Longitudinal: accelerate / brake / coast towards the right limit.
    const throttle = input.throttle;
    if (throttle > 0) {
      if (this.speed < 0) this.speed += c.brakeDecel * throttle * dt; // braking while reversing
      else this.speed += c.accel * throttle * dt;
    } else if (throttle < 0) {
      if (this.speed > 0) this.speed += c.brakeDecel * throttle * dt; // braking while forwards
      else this.speed += c.accel * throttle * dt; // reversing
    } else {
      // Coast: bleed speed off towards zero.
      const drop = c.coastDecel * dt;
      this.speed = Math.abs(this.speed) <= drop ? 0 : this.speed - Math.sign(this.speed) * drop;
    }
    this.speed = THREE.MathUtils.clamp(this.speed, -c.maxReverseSpeed, c.maxSpeed);

    // Yaw: rate scales with a speed factor so the car can't spin in place,
    // and steering authority fades at high speed (feels stable).
    const speedFactor =
      Math.min(Math.abs(this.speed) / 5, 1) / (1 + Math.abs(this.speed) / c.steerSpeedFalloff);
    const yawRate = -this.appliedSteer * c.maxYawRate * speedFactor * Math.sign(this.speed || 1);
    this.yaw += yawRate * dt;

    // Forward is -Z for yaw=0; rotating by yaw around Y gives this basis.
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.body.setLinvel(
      { x: forward.x * this.speed, y: this.body.linvel().y, z: forward.z * this.speed },
      true,
    );
    this.body.setAngvel({ x: 0, y: yawRate, z: 0 }, true);
  }

  /** Copy the physics transform onto the visual group. Call after stepping. */
  syncVisuals(): void {
    const t = this.body.translation();
    const r = this.body.rotation();
    this.group.position.set(t.x, t.y, t.z);
    this.group.quaternion.set(r.x, r.y, r.z, r.w);
  }

  get speedKmh(): number {
    return Math.abs(this.speed) * 3.6;
  }
}