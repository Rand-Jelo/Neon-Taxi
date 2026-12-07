/**
 * Unified player input: keyboard + gamepad, merged into three values.
 *
 *   throttle: -1 (full reverse/brake) .. +1 (full throttle)
 *   steer:    -1 (left) .. +1 (right)
 *   handbrake: boolean (step 6 will use it for drifting)
 *
 * Keyboard is event-driven (we track which keys are down). Gamepads must be
 * *polled* every frame — the Gamepad API has no events for axis movement, so
 * `update()` re-reads `navigator.getGamepads()` each frame.
 */

/** Standard gamepad mapping indices we care about. */
const PAD = {
  AXIS_LEFT_X: 0,
  AXIS_LEFT_Y: 1,
  AXIS_RIGHT_TRIGGER: 7,
  AXIS_LEFT_TRIGGER: 6,
  BTN_HANDBRAKE: 0, // A / cross
} as const;

/** Ignore tiny stick drift. */
const STICK_DEADZONE = 0.12;

function applyDeadzone(v: number): number {
  return Math.abs(v) < STICK_DEADZONE ? 0 : v;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export class Input {
  throttle = 0;
  steer = 0;
  handbrake = false;
  /** Name of the connected gamepad, for the HUD. */
  gamepadName: string | null = null;

  private keys = new Set<string>();

  private onKeyDown = (e: KeyboardEvent) => {
    // Stop the page from scrolling on arrows/space.
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
      e.preventDefault();
    }
    this.keys.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onBlur = () => {
    // Never keep "holding" keys after the window loses focus.
    this.keys.clear();
  };

  attach(): void {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    window.addEventListener("gamepadconnected", (e) => {
      this.gamepadName = e.gamepad.id;
    });
    window.addEventListener("gamepaddisconnected", () => {
      this.gamepadName = null;
    });
  }

  detach(): void {
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
  }

  /** Call once per frame, before the physics step. */
  update(): void {
    // --- Keyboard ---------------------------------------------------------
    const up = this.keys.has("KeyW") || this.keys.has("ArrowUp");
    const down = this.keys.has("KeyS") || this.keys.has("ArrowDown");
    const left = this.keys.has("KeyA") || this.keys.has("ArrowLeft");
    const right = this.keys.has("KeyD") || this.keys.has("ArrowRight");
    const kbThrottle = (up ? 1 : 0) - (down ? 1 : 0);
    const kbSteer = (right ? 1 : 0) - (left ? 1 : 0);
    const kbHandbrake = this.keys.has("Space");

    // --- Gamepad ----------------------------------------------------------
    let padThrottle = 0;
    let padSteer = 0;
    let padHandbrake = false;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let pad = null;
    for (const p of pads) {
      if (p && p.connected) {
        pad = p;
        break;
      }
    }
    if (pad) {
      this.gamepadName = pad.id;
      // Triggers are 0..1 axes; right = throttle, left = brake/reverse.
      const rt = pad.axes[PAD.AXIS_RIGHT_TRIGGER] ?? 0;
      const lt = pad.axes[PAD.AXIS_LEFT_TRIGGER] ?? 0;
      const stickY = applyDeadzone(pad.axes[PAD.AXIS_LEFT_Y] ?? 0);
      const stickX = applyDeadzone(pad.axes[PAD.AXIS_LEFT_X] ?? 0);
      padThrottle = clamp(rt - lt - stickY, -1, 1); // stick up = throttle
      padSteer = clamp(stickX, -1, 1);
      padHandbrake = pad.buttons[PAD.BTN_HANDBRAKE]?.pressed ?? false;
    } else if (this.gamepadName && !pad) {
      this.gamepadName = null;
    }

    // --- Merge: gamepad wins when it reports any input --------------------
    const padActive = padThrottle !== 0 || padSteer !== 0 || padHandbrake;
    this.throttle = padActive ? padThrottle : kbThrottle;
    this.steer = padActive ? padSteer : kbSteer;
    this.handbrake = padActive ? padHandbrake : kbHandbrake;
  }
}