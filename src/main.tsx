import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/geist";
import { FitnessApp } from "./app/FitnessApp";
import { createLocalRepository } from "./features/nutrition/data/localRepository";
import { createLocalBackup } from "./features/nutrition/data/localBackup";
import { useTodayInShanghai } from "./app/useToday";
import "./styles/tokens.css";
import "./styles/app.css";

const storage = {
  getItem: (key) => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
} satisfies import("./features/nutrition/data/MealRepository").KeyValueStorage;
const repository = createLocalRepository(storage);
const backup = createLocalBackup(storage);
function App() {
  const today = useTodayInShanghai();
  return <FitnessApp repository={repository} backup={backup} today={today} homeDesign={import.meta.env.VITE_DIET_HOME === "legacy" ? "legacy" : "converged"}
    coreDesign={import.meta.env.VITE_CORE_DESIGN === "legacy" ? "legacy" : "editorial"} />;
}
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
