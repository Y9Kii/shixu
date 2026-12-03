import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/geist";
import "../../styles/tokens.css";
import "../../styles/app.css";
import { RepresentativePreview } from "./RepresentativePreview";
import { createPreviewRepositories, type PreviewScene } from "./previewRepositories";

const params = new URLSearchParams(location.search);
const variant = params.get("variant") === "a" ? "a" : params.get("variant") === "plus" ? "plus" : "b";
const page = params.get("page") === "training" ? "training" : "diet";
const scenes: PreviewScene[] = ["regular", "empty", "long", "partial", "unknown", "mixed", "four", "decimal", "wide"];
const scene = scenes.includes(params.get("scene") as PreviewScene) ? params.get("scene") as PreviewScene : "regular";
const dark = params.get("theme") === "dark";
document.documentElement.style.fontSize = params.get("font") === "large" ? "32px" : "16px";
// All product components, including appearance preferences, use this tab's memory.
const appearance = new Map<string, string>([["shixu.theme.v1", dark ? "dark" : "light"]]);
Object.defineProperty(window, "localStorage", { configurable: true, value: {
  getItem: (key: string) => appearance.get(key) ?? null,
  setItem: (key: string, value: string) => { appearance.set(key, value); },
  removeItem: (key: string) => { appearance.delete(key); },
  clear: () => appearance.clear(),
  key: (index: number) => [...appearance.keys()][index] ?? null,
  get length() { return appearance.size; },
} });
window.fetch = async () => { throw new Error("独立设计实验不连接网络服务，请使用手动记录。"); };
if (!location.hash) location.hash = page === "training" ? "training" : "today";
void createPreviewRepositories(scene).then(repositories => {
  createRoot(document.getElementById("root")!).render(<StrictMode>
    <RepresentativePreview repositories={repositories} variant={variant} page={page} scene={scene} dark={dark} showControls={params.get("view") !== "product"} />
  </StrictMode>);
});
