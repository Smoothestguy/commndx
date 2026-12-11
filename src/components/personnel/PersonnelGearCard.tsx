import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const PPE_LABEL: Record<string, string> = { hard_hat: "Hard hat", vest: "Vest", gloves: "Gloves", safety_glasses: "Safety glasses", steel_toes: "Steel toes" };

type Gear = { shirt_size?: string | null; pants_waist?: string | null; pants_length?: string | null; boot_size?: string | null; own_ppe?: string[] | null; gear_updated_at?: string | null };

/** Sizes and own safety gear the worker gave on the assignment confirmation page; saved once, reused on every assignment. */
export function PersonnelGearCard({ personnel }: { personnel: Gear }) {
  const ppe = (personnel.own_ppe ?? []).map((x) => PPE_LABEL[x] ?? x);
  const pants = personnel.pants_waist || personnel.pants_length ? `${personnel.pants_waist ?? "?"} × ${personnel.pants_length ?? "?"}` : null;
  const none = !personnel.shirt_size && !pants && !personnel.boot_size && !ppe.length;
  const item = (label: string, value: string | null | undefined) => (
    <div><dt className="text-xs text-muted-foreground">{label}</dt><dd className="font-medium">{value || "—"}</dd></div>
  );
  return (
    <Card data-testid="personnel-gear">
      <CardHeader className="pb-2"><CardTitle className="text-base">Sizes & gear</CardTitle></CardHeader>
      <CardContent>
        {none ? <p className="text-sm text-muted-foreground">Not provided yet. Workers give their sizes in onboarding, in their own profile, or from the confirmation link in their assignment text.</p> : (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
            {item("Shirt", personnel.shirt_size)}
            {item("Pants (waist × length)", pants)}
            {item("Boots", personnel.boot_size)}
            {item("Own safety gear", ppe.join(", "))}
          </dl>
        )}
        {personnel.gear_updated_at && <p className="mt-2 text-xs text-muted-foreground">Updated {new Date(personnel.gear_updated_at).toLocaleDateString("en-US")}</p>}
      </CardContent>
    </Card>
  );
}
