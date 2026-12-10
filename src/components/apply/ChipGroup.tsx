import { cn } from "@/lib/utils";

interface Props {
  label: string;
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  /** Narrow chips (1–7 days) sit on one row. */
  compact?: boolean;
  id?: string;
}

/** One-tap choice: big touch targets, one selected at a time; tapping the selected chip clears it. */
export function ChipGroup({ label, options, value, onChange, disabled, compact, id }: Props) {
  return (
    <div role="radiogroup" aria-label={label} id={id} className="space-y-2">
      <p className="text-sm font-medium leading-snug">{label}</p>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={disabled}
              onClick={() => onChange(on ? "" : o.value)}
              className={cn(
                "min-h-11 rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-60",
                compact && "min-w-11 px-0",
                on ? "border-primary bg-primary text-black" : "border-input bg-background/60 text-foreground hover:bg-accent",
              )}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
