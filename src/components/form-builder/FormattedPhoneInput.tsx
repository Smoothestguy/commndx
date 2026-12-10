import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Phone } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatPhone, nextPhoneDigits } from "@/lib/phoneFormat";

interface FormattedPhoneInputProps {
  label?: string;
  required?: boolean;
  value?: string;
  onChange?: (value: string) => void;
  disabled?: boolean;
  helpText?: string;
  showIcon?: boolean;
  className?: string;
  /** Taller field for the first step of the public apply page. */
  large?: boolean;
  id?: string;
}

/** One phone field that formats as (555) 123-4567 while typing; emits digits only (up to 10). */
export function FormattedPhoneInput({
  label = "Phone Number",
  required,
  value = "",
  onChange,
  disabled,
  helpText,
  showIcon = true,
  className,
  large,
  id,
}: FormattedPhoneInputProps) {
  const auto = useId();
  const inputId = id ?? auto;
  return (
    <div className={cn("space-y-2", className)}>
      {label && (
        <Label htmlFor={inputId} className="text-sm font-medium">
          {label}
          {required && <span className="text-destructive ml-1">*</span>}
        </Label>
      )}
      <div className="relative">
        {showIcon && (
          <Phone aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        )}
        <Input
          id={inputId}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="(555) 123-4567"
          value={formatPhone(value)}
          onChange={(e) => onChange?.(nextPhoneDigits(value, e.target.value))}
          disabled={disabled}
          aria-required={required || undefined}
          className={cn(showIcon && "pl-9", large && "h-14 text-xl tracking-wide")}
        />
      </div>
      {helpText && <p className="text-xs text-muted-foreground">{helpText}</p>}
    </div>
  );
}
