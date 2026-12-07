import { CONFIG } from "./config";
import type { Car } from "./car";

/**
 * Step 5: live debug panel.
 *
 * Deliberately plain DOM (no library): a fixed panel of range inputs, each
 * bound to a value in CONFIG. Two kinds of values exist:
 *   - read-per-frame values (engine/brake force): car.update() reads CONFIG
 *     every tick, so moving the slider takes effect on the next frame;
 *   - baked-into-the-controller values (suspension, grip): Rapier's vehicle
 *     controller stores its own copy per wheel, so after writing CONFIG we
 *     call car.applyWheelTuning() to push them into the live controller.
 *
 * Toggle with the backtick key (`).
 */

interface SliderSpec {
  label: string;
  min: number;
  max: number;
  step: number;
  get: () => number;
  set: (v: number) => void;
  /** true when the value lives inside the Rapier controller and needs a push. */
  wheelTuning?: boolean;
}

export function createDebugPanel(car: Car): HTMLElement {
  const c = CONFIG.car;
  const specs: SliderSpec[] = [
    {
      label: "power (N/wheel)",
      min: 1000, max: 9000, step: 100,
      get: () => c.engine.maxForce,
      set: (v) => { c.engine.maxForce = v; },
    },
    {
      label: "brake (N/wheel)",
      min: 500, max: 6000, step: 100,
      get: () => c.engine.brakeForce,
      set: (v) => { c.engine.brakeForce = v; },
    },
    {
      label: "grip (friction slip)",
      min: 0.5, max: 10, step: 0.1,
      get: () => c.grip.frictionSlip,
      set: (v) => { c.grip.frictionSlip = v; },
      wheelTuning: true,
    },
    {
      label: "side grip (stiffness)",
      min: 0.2, max: 4, step: 0.05,
      get: () => c.grip.sideFrictionStiffness,
      set: (v) => { c.grip.sideFrictionStiffness = v; },
      wheelTuning: true,
    },
    {
      label: "spring stiffness",
      min: 10, max: 120, step: 1,
      get: () => c.suspension.stiffness,
      set: (v) => { c.suspension.stiffness = v; },
      wheelTuning: true,
    },
    {
      label: "bump damping",
      min: 1, max: 15, step: 0.1,
      get: () => c.suspension.compression,
      set: (v) => { c.suspension.compression = v; },
      wheelTuning: true,
    },
    {
      label: "rebound damping",
      min: 1, max: 15, step: 0.1,
      get: () => c.suspension.relaxation,
      set: (v) => { c.suspension.relaxation = v; },
      wheelTuning: true,
    },
    {
      label: "anti-roll front",
      min: 0, max: 60000, step: 500,
      get: () => c.handling.antiRollFront,
      set: (v) => { c.handling.antiRollFront = v; },
    },
    {
      label: "anti-roll rear",
      min: 0, max: 60000, step: 500,
      get: () => c.handling.antiRollRear,
      set: (v) => { c.handling.antiRollRear = v; },
    },
    {
      label: "hb rear grip ×",
      min: 0.05, max: 1, step: 0.05,
      get: () => c.handbrake.rearGripFactor,
      set: (v) => { c.handbrake.rearGripFactor = v; },
    },
  ];

  const panel = document.createElement("div");
  panel.id = "debug";
  panel.hidden = true;

  const title = document.createElement("div");
  title.className = "debug-title";
  title.textContent = "tuning — ` to close";
  panel.appendChild(title);

  for (const s of specs) {
    const row = document.createElement("label");
    row.className = "debug-row";

    const name = document.createElement("span");
    name.className = "debug-label";
    name.textContent = s.label;

    const input = document.createElement("input");
    input.type = "range";
    input.min = String(s.min);
    input.max = String(s.max);
    input.step = String(s.step);
    input.value = String(s.get());

    const value = document.createElement("span");
    value.className = "debug-value";
    value.textContent = fmt(s.get());

    input.addEventListener("input", () => {
      const v = Number(input.value);
      s.set(v);
      if (s.wheelTuning) car.applyWheelTuning();
      value.textContent = fmt(v);
    });

    row.append(name, input, value);
    panel.appendChild(row);
  }

  document.body.appendChild(panel);
  return panel;
}

function fmt(v: number): string {
  return Number.isInteger(v) ? String(v) : v.toFixed(2);
}

/** Backtick toggles the panel; returns the detach function. */
export function bindDebugToggle(panel: HTMLElement): () => void {
  const onKey = (e: KeyboardEvent) => {
    if (e.code === "Backquote") {
      e.preventDefault();
      panel.hidden = !panel.hidden;
    }
  };
  window.addEventListener("keydown", onKey);
  return () => window.removeEventListener("keydown", onKey);
}