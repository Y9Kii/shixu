import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/geist";
import { FitnessApp } from "./app/FitnessApp";
import { createLocalRepository } from "./features/nutrition/data/localRepository";
import { useTodayInShanghai } from "./app/useToday";
import "./styles/tokens.css";
import "./styles/app.css";

const repository = createLocalRepository({
  getItem: (key) => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
});
function App() {
  const today = useTodayInShanghai();
  return <FitnessApp repository={repository} today={today} homeDesign={import.meta.env.VITE_DIET_HOME === "legacy" ? "legacy" : "converged"}
    coreDesign={import.meta.env.VITE_CORE_DESIGN === "legacy" ? "legacy" : "editorial"} />;
}
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
