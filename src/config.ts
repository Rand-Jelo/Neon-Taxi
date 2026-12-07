/**
 * Every tuning value in the game lives in this one file.
 * Later steps (debug panel, handling tuning) will edit these live, so keep
 * the names stable and the comments honest about units.
 */
export const CONFIG = {
  world: {
    /** m/s², straight down. */
    gravity: -9.81,
    /** Half-extents of the ground cuboid, in metres (ground is 2*half wide). */
    groundHalfSize: 100,
  },

  car: {
    /** kg. Mass matters from step 3 on (forces = mass * acceleration). */
    mass: 1200,
    /** Body half-extents (width/2, height/2, length/2) in metres. */
    halfExtents: { x: 0.9, y: 0.5, z: 2.1 },
    /** Spawn height of the body centre above the ground. */
    spawnHeight: 0.7,

    // --- Arcade driving model (step 2) -----------------------------------
    // These are replaced by real vehicle physics in step 3, but the input
    // shaping (ramps, smoothing) stays useful.
    /** m/s forwards. */
    maxSpeed: 30,
    /** m/s backwards. */
    maxReverseSpeed: 10,
    /** m/s² when pressing throttle. */
    accel: 14,
    /** m/s² when pressing brake against current motion. */
    brakeDecel: 26,
    /** m/s² when coasting (no input). */
    coastDecel: 6,
    /** rad/s yaw rate at full steer and full speed factor. */
    maxYawRate: 1.9,
    /** 0..1 — how quickly steering reaches its target (exponential smoothing). */
    steerResponse: 10,
    /** 0..1 — steering authority falls off with speed: factor = 1/(1+v/k). */
    steerSpeedFalloff: 14,
  },

  camera: {
    /** metres behind the car. */
    distance: 9,
    /** metres above the car. */
    height: 3.6,
    /** 0..1 — exponential smoothing factor per second for position. */
    positionSmooth: 4,
    /** 0..1 — exponential smoothing factor per second for look-at. */
    lookSmooth: 8,
  },
} as const;

export type Config = typeof CONFIG;