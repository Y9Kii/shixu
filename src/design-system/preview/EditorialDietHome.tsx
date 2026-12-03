import type { DietHomePresentationProps } from "../../app/FitnessApp";
import { DecorativeMotif } from "../../shared/DecorativeMotif";
import { DietHome } from "../../features/nutrition/components/DietHome";
import "./editorialHome.css";

// Preserve the reviewed B/B+ composition only in the isolated experiment entry.
export function EditorialDietHome({ variant, ...props }: DietHomePresentationProps & { variant: "b" | "plus" }) {
  return <DietHome {...props} className={`sx-journal-${variant}`} header={<header className="sx-journal-header">
    <div className="sx-journal-date">{props.dateControl}</div>
    <h1>{variant === "plus" ? <>饮食<span>把日常，记成自己的样子。</span></> : <>{props.date === props.today ? "今天的" : "那一天的"}<br />饮食手记</>}</h1>
    {variant === "plus" && <DecorativeMotif name="rice" className="sx-journal-grain" />}
  </header>} />;
}
