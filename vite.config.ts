import { defineConfig } from "vite";
import wasm from "vite-plugin-wasm";

// vite-plugin-wasm exists solely for Rapier: @dimforge/rapier3d ships a
// WebAssembly module that Vite cannot load on its own. The plugin wires up
// the `.wasm` ESM import so the physics engine is ready as soon as the
// module is imported.
export default defineConfig({
  plugins: [wasm()],
  build: {
    target: "es2022",
  },
});