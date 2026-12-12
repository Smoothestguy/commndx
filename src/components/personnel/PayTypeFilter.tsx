import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** Filter by pay type: everyone, "FF payroll", or one agency ("Agency: {name}"). Options come from `payTypesAmong`. */
export function PayTypeFilter({ value, onChange, options, className }: { value: string; onChange: (v: string) => void; options: string[]; className?: string }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label="Pay type" data-testid="pay-type-filter" className={className ?? "h-9 w-full sm:w-52"}><SelectValue placeholder="All pay types" /></SelectTrigger>
      <SelectContent>
        <SelectItem value="all">All pay types</SelectItem>
        {options.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
