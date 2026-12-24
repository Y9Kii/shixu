import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/geist";
import { FitnessApp } from "./app/FitnessApp";
import { createApiRepositories } from "./features/nutrition/data/apiRepository";
import { todayInShanghai } from "./app/dates";
import { useTodayInShanghai } from "./app/useToday";
import "./styles/tokens.css";
import "./styles/app.css";

const repositories = createApiRepositories(() => todayInShanghai(new Date()));
function App() {
  const today = useTodayInShanghai();
  return <FitnessApp {...repositories} today={today} homeDesign={import.meta.env.VITE_DIET_HOME === "legacy" ? "legacy" : "converged"}
    coreDesign={import.meta.env.VITE_CORE_DESIGN === "legacy" ? "legacy" : "editorial"} />;
}
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
