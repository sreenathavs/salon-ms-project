import { defineConfig } from "tsup";

// Build the design system to an ESM bundle + .d.ts tree. React stays external
// (peer dependency); the design-sync converter and host apps provide it.
export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  dts: true,
  clean: true,
  sourcemap: false,
  external: ["react", "react-dom"],
  target: "es2020",
});
