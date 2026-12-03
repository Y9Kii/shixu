import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/geist";
import "../../styles/tokens.css";
import "../../styles/app.css";
import { DesignSystemShowcase } from "./DesignSystemShowcase";

// This independent preview must never spend model credits or transmit a draft.
window.fetch = async () => { throw new Error("设计展示不连接网络服务，请使用手动编辑。"); };
createRoot(document.getElementById("root")!).render(<StrictMode><DesignSystemShowcase /></StrictMode>);
