import { useId } from "react";
import { useChoicePanel } from "./ChoicePanel";
export interface SelectOption {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
}
export function SelectField({
  label,
  value,
  options,
  onChange,
  id,
  disabled = false,
  className = "",
}: {
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  id?: string;
  disabled?: boolean;
  className?: string;
}) {
  const generatedId = useId();
  const choice = useChoicePanel(disabled);
  const selected = options.find((option) => option.value === value);
  function move(key: string) {
    const enabled = Array.from(
      choice.panel.current?.querySelectorAll<HTMLButtonElement>(
        '[role="option"]:not(:disabled)',
      ) ?? [],
    );
    const current = enabled.indexOf(
      document.activeElement as HTMLButtonElement,
    );
    const next =
      key === "Home"
        ? 0
        : key === "End"
          ? enabled.length - 1
          : (current + (key === "ArrowDown" ? 1 : -1) + enabled.length) %
            enabled.length;
    enabled[next]?.focus({ preventScroll: true });
    enabled[next]?.scrollIntoView?.({ block: "nearest" });
  }
  return (
    <>
      <button
        type="button"
        id={id ?? generatedId}
        ref={choice.trigger}
        className={`select-trigger ${className}`}
        role="combobox"
        aria-label={label}
        aria-expanded={choice.open}
        aria-controls={`${choice.id}-listbox`}
        aria-haspopup="listbox"
        disabled={disabled}
        onClick={() => (choice.open ? choice.close() : choice.show())}
        onKeyDown={(event) => {
          if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
            event.preventDefault();
            choice.show(
              event.key === "End"
                ? "last"
                : event.key === "Home"
                  ? "first"
                  : "selected",
            );
          }
        }}
      >
        <span>{selected?.label ?? "请选择"}</span>
        <span aria-hidden="true" className="select-chevron" />
      </button>
      {choice.surface(
        <div
          role="listbox"
          id={`${choice.id}-listbox`}
          aria-label={label}
          className="choice-options"
          onKeyDown={(event) => {
            if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
              event.preventDefault();
              move(event.key);
            }
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              (document.activeElement as HTMLButtonElement)?.click();
            }
          }}
        >
          {options.map((option) => (
            <button
              type="button"
              role="option"
              key={option.value}
              data-value={option.value}
              aria-selected={value === option.value}
              disabled={option.disabled}
              tabIndex={-1}
              onClick={() => {
                onChange(option.value);
                choice.close();
              }}
            >
              <span>
                {option.label}
                {option.description && <small>{option.description}</small>}
              </span>
              <span aria-hidden="true">
                {value === option.value ? "✓" : ""}
              </span>
            </button>
          ))}
        </div>,
        label,
      )}
    </>
  );
}
