import { useId } from "react";
import { stepWeight } from "../../domain/weights.js";
import type { Messages } from "../messages.js";

// undefined represents incomplete or invalid input, while null is inheritance.
export function parseWeight(input: string): number | null | undefined {
  const text = input.trim();
  if (!text) return null;
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) return undefined;
  const number = Number(text);
  return Number.isFinite(number) ? number : undefined;
}

interface WeightFieldProps {
  label: string;
  value: string;
  inherited: number | undefined;
  onChange: (value: string) => void;
  messages: Messages;
}

const steps = [-0.1, -0.05, 0.05, 0.1] as const;

export function WeightField({
  label,
  value,
  inherited,
  onChange,
  messages: m,
}: WeightFieldProps) {
  const id = useId();
  const parsed = parseWeight(value);
  const effective = parsed === null ? inherited : parsed;
  const invalid = parsed === undefined;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
      <label className="label shrink-0" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="field w-24! tabular-nums"
        type="text"
        inputMode="decimal"
        value={value}
        aria-invalid={invalid}
        placeholder={inherited?.toString() ?? ""}
        onChange={(event) => onChange(event.target.value)}
      />
      <div className="flex items-center gap-1">
        {steps.map((step) => (
          <button
            key={step}
            type="button"
            className="btn min-h-7! px-2! py-1! text-xs tabular-nums"
            disabled={effective === undefined}
            aria-label={`${step < 0 ? m.cardDecrease : m.cardIncrease} ${label} ${m.cardStepBy} ${Math.abs(step).toFixed(2)}`}
            onClick={() => {
              if (effective === undefined) return;
              const next = stepWeight(effective, step);
              if (Number.isFinite(next)) onChange(String(next));
            }}
          >
            {step < 0 ? "−" : "+"}
            {Math.abs(step).toFixed(2)}
          </button>
        ))}
        <button
          type="button"
          className="btn min-h-7! px-2! py-1! text-xs"
          disabled={value === ""}
          aria-label={`${m.cardReset} ${label}`}
          onClick={() => onChange("")}
        >
          {m.cardReset}
        </button>
      </div>
      <span className="text-xs text-muted-foreground">
        {parsed === null
          ? m.cardInheritedWeight
          : invalid
            ? ""
            : m.cardExplicitWeight}
      </span>
      {invalid && (
        <span className="basis-full text-xs text-destructive">
          {m.cardInvalidWeight}
        </span>
      )}
    </div>
  );
}
