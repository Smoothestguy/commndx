import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Shirt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { ChipGroup } from "@/components/apply/ChipGroup";
import type { ApplyLang } from "@/lib/applyPage";
import { PROFILE_TEXT } from "@/lib/profileGaps";
import { saveProfileGaps } from "@/lib/profileUpdateApi";
import { BOOT_SIZES, SHIRT_SIZES } from "../../../supabase/functions/_shared/assignmentConfirm";

/** The signed-in worker's own shirt and boot size; saves to their own record only. */
export function MySizesCard({ shirt, boot, lang }: { shirt: string | null | undefined; boot: string | null | undefined; lang: ApplyLang }) {
  const t = PROFILE_TEXT[lang];
  const qc = useQueryClient();
  const [value, setValue] = useState({ shirt: shirt ?? "", boot: boot ?? "" });
  const [done, setDone] = useState(false);
  const dirty = value.shirt !== (shirt ?? "") || value.boot !== (boot ?? "");
  const save = useMutation({
    mutationFn: () => saveProfileGaps({}, { shirt_size: value.shirt || undefined, boot_size: value.boot || undefined }),
    onSuccess: (r) => {
      setDone(!r.errors?.length);
      qc.invalidateQueries({ queryKey: ["current-personnel"] });
      qc.invalidateQueries({ queryKey: ["profile-gaps"] });
    },
  });
  return (
    <Card data-testid="my-sizes">
      <CardHeader><CardTitle className="flex items-center gap-2"><Shirt className="h-5 w-5" />{t.sizesTitle}</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <ChipGroup compact label={t.shirt} value={value.shirt} onChange={(v) => { setValue({ ...value, shirt: v }); setDone(false); }} options={SHIRT_SIZES.map((s) => ({ value: s, label: s }))} />
        <div className="space-y-1.5">
          <Label htmlFor="my-boot" className="text-sm font-medium">{t.boot}</Label>
          <select id="my-boot" className="h-11 w-full max-w-40 rounded-md border border-input bg-background px-3 text-base" value={value.boot} onChange={(e) => { setValue({ ...value, boot: e.target.value }); setDone(false); }}>
            <option value="">{t.bootPick}</option>
            {BOOT_SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <p className="text-xs text-muted-foreground">{t.bootHelp}</p>
        </div>
        {save.isError && <p role="alert" className="text-sm font-medium text-destructive">{t.errSave}</p>}
        {done && !dirty && <p role="status" className="text-sm font-medium text-emerald-600">{t.saved}</p>}
        <Button type="button" className="h-11" disabled={!dirty || !value.shirt || !value.boot || save.isPending} onClick={() => save.mutate()}>
          {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{save.isPending ? t.saving : t.save}
        </Button>
      </CardContent>
    </Card>
  );
}
