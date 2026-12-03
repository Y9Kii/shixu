import { useState, type JSX } from "react";
import emptyMealsDark from "../assets/illustrations/empty-meals-dark.png";
import emptyMealsLight from "../assets/illustrations/empty-meals-light.png";

export type MotifName = "rice" | "leafCurve" | "grainSequence";

export interface DecorativeMotifProps {
  name: MotifName;
  className?: string;
}

const motifClasses: Record<MotifName, string> = {
  rice: "motif-rice",
  leafCurve: "motif-leaf-curve",
  grainSequence: "motif-grain-sequence",
};

export function DecorativeMotif({ name, className = "" }: DecorativeMotifProps): JSX.Element | null {
  return <span aria-hidden="true" className={`decorative-motif ${motifClasses[name]} ${className}`} />;
}

export function EmptyMealsIllustration(): JSX.Element | null {
  const [lightFailed, setLightFailed] = useState(false);
  const [darkFailed, setDarkFailed] = useState(false);

  if (lightFailed && darkFailed) return null;

  return (
    <>
      {!lightFailed && (
        <img
          className="empty-meals-illustration empty-meals-illustration-light"
          src={emptyMealsLight}
          alt=""
          aria-hidden="true"
          onError={() => setLightFailed(true)}
        />
      )}
      {!darkFailed && (
        <img
          className="empty-meals-illustration empty-meals-illustration-dark"
          src={emptyMealsDark}
          alt=""
          aria-hidden="true"
          onError={() => setDarkFailed(true)}
        />
      )}
    </>
  );
}
