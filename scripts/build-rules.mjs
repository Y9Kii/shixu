import {buildIndex} from "./build-food-index.mjs";
import {build} from "vite";
await build({
  configFile:false, publicDir:false,
  build: {
    target:"es2023", minify:false, outDir:"backend/generated",
    lib:{entry:"backend/rules.mjs",name:"Shixu",formats:["iife"],fileName:()=>"rules.js"},
  },
});
buildIndex();
