/** Presentation only: callers own precision, coverage and calculation. */
export function NumericValue({ value, unit, prominent = false }: {
  value: string | null;
  unit: string;
  prominent?: boolean;
}) {
  return <span className={`sx-numeric${prominent ? " sx-numeric-prominent" : ""}`}>
    <strong>{value ?? "待补"}</strong>
    {value !== null && unit && <> <span className="sx-unit">{unit}</span></>}
  </span>;
}
