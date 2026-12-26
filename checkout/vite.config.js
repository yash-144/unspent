import base from "../vite.config.js";
export default {
  ...base,
  root: "checkout",
  base: "./",
  build: { ...base.build, outDir: "../dist-checkout", emptyOutDir: true },
};
