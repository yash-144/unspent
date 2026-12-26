import base from "../vite.config.js";
export default {
  ...base,
  root: "recovery",
  base: "./",
  build: { ...base.build, outDir: "../dist-recovery", emptyOutDir: true },
};
