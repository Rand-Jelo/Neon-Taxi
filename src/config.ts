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
    halfExtents: { x: 0.9, y: 0.45, z: 2.1 },
    /** Spawn height of the body centre above the ground. */
    spawnHeight: 0.9,

    // --- Raycast vehicle (step 3) -----------------------------------------
    // The car is ONE rigid body (the chassis). Each wheel is a ray cast
    // downwards from its attachment point; where the ray hits the ground,
    // a spring (suspension) pushes the chassis up and tire friction pushes
    // it sideways/forwards. No wheel rigid bodies exist — we render them
    // from the controller's reported state.
    wheels: {
      /** m, wheel radius. */
      radius: 0.36,
      /** m, half the track width (sideways offset of each wheel). */
      trackHalf: 0.82,
      /** m, half the wheelbase (for/aft offset of each wheel). */
      wheelbaseHalf: 1.45,
      /** m, chassis-local Y of the suspension attachment points. */
      attachY: -0.1,
      /** m, spring length with no load; ray length = restLength + radius. */
      suspensionRestLength: 0.35,
    },
    suspension: {
      /** Spring rate: force per metre of compression. Higher = stiffer. */
      stiffness: 45,
      /** Damping while the spring compresses (bump). */
      compression: 5.5,
      /** Damping while the spring extends (rebound). */
      relaxation: 6.5,
      /** N, per-wheel cap so landings can't launch the car. */
      maxForce: 90000,
    },
    grip: {
      /** Traction multiplier for engine/brake forces. Too high = flip-prone.
       *  Capacity per wheel ≈ (wheel load) × frictionSlip, so this must sit
       *  comfortably above engine.maxForce or the wheels judder at the limit. */
      frictionSlip: 4.0,
      /** Lateral grip. Lower = drifty (step 6 lives here). */
      sideFrictionStiffness: 1.8,
    },
    engine: {
      /** N per driven wheel at standstill (rear-wheel drive). */
      maxForce: 4200,
      /** m/s where the (placeholder, pre-gears) force taper reaches zero. */
      maxSpeed: 42,
      /** N per wheel when braking. */
      brakeForce: 2600,
      /** Reverse gear force = maxForce * reverseFactor. */
      reverseFactor: 0.45,
    },
    steering: {
      /** rad of wheel angle at standstill (~34°). */
      maxAngle: 0.6,
      /** rad of wheel angle at high speed (~7°). */
      minAngle: 0.12,
      /** m/s; the speed at which the angle has fallen halfway to minAngle. */
      falloffSpeed: 16,
      /** 0..1 — exponential smoothing of the steering input per second. */
      response: 9,
    },
    handbrake: {
      /** N applied to the rear wheels only. */
      brakeForce: 3200,
      /** While held, rear side grip is multiplied by this — the drift tool:
       *  the rear tires lose lateral bite and the tail steps out. */
      rearGripFactor: 0.35,
    },

    // --- Handling (step 6) ---------------------------------------------------
    handling: {
      /** Anti-roll bars: N of force per metre of left/right suspension
       *  travel difference on an axle. They resist BODY ROLL without
       *  removing load transfer (the outside wheel still loads up in a
       *  corner — that's the grip you feel moving around the car).
       *  Stiffer front = more understeer; stiffer rear = more oversteer. */
      antiRollFront: 20000,
      antiRollRear: 16000,
    },
  },

  camera: {
    /** metres behind the car at standstill. */
    distance: 9,
    /** extra metres of pull-back at top speed. */
    distanceSpeedGain: 3.5,
    /** metres above the car at standstill. */
    height: 3.6,
    /** extra height at top speed. */
    heightSpeedGain: 0.9,
    /** 0..1 — exponential smoothing factor per second for position. */
    positionSmooth: 4,
    /** 0..1 — exponential smoothing factor per second for look-at. */
    lookSmooth: 8,
    /** degrees, field of view at standstill. */
    baseFov: 62,
    /** degrees added at top speed — wider cone = stronger sense of speed. */
    fovSpeedGain: 16,
    /** exponential smoothing per second for the FOV change. */
    fovSmooth: 3.5,
    /** metres of look-ahead ahead of the car per m/s of speed. */
    lookAheadPerSpeed: 0.35,
  },
};

// NOTE: deliberately NOT `as const` — the step-5 debug panel writes these
// values at runtime, so the whole tree must stay mutable.
export type Config = typeof CONFIG;