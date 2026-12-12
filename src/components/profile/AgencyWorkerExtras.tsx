import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveWorkerExtras, uploadWorkerCert, uploadWorkerId, type ExtrasPatch, type ProfileAuth, type WorkerExtras } from "@/lib/profileUpdateApi";

const LANGS = ["English", "Spanish", "Portuguese", "Haitian Creole", "Other"] as const;
const TEXT = {
  en: { emergency: "Emergency contact", name: "Full name", relation: "Relationship (optional)", phone: "Phone", save: "Save", saved: "Saved", onFile: "On file",
    languages: "Languages you speak", langName: { English: "English", Spanish: "Spanish", Portuguese: "Portuguese", "Haitian Creole": "Haitian Creole", Other: "Other" } as Record<string, string>,
    certs: "Certifications", certName: "Certification", certOrg: "Issued by (optional)", certExp: "Expires (optional)", add: "Add", none: "None added yet.", remove: "Remove",
    id: "Government ID", idHelp: "A photo of your driver's license, state ID or passport. Only Fairfield Response Group staff can open it.", idChoose: "Choose a photo or PDF", idReplace: "Replace the ID",
    fileAdd: "Add a copy (optional)", fileReplace: "Replace the copy", fileOn: "copy on file",
    idBig: "That file is larger than 8 MB.", failed: "Could not save. Try again.", expires: (d: string) => `expires ${d}` },
  es: { emergency: "Contacto de emergencia", name: "Nombre completo", relation: "Parentesco (opcional)", phone: "Teléfono", save: "Guardar", saved: "Guardado", onFile: "Registrado",
    languages: "Idiomas que hablas", langName: { English: "Inglés", Spanish: "Español", Portuguese: "Portugués", "Haitian Creole": "Criollo haitiano", Other: "Otro" } as Record<string, string>,
    certs: "Certificaciones", certName: "Certificación", certOrg: "Emitida por (opcional)", certExp: "Vence (opcional)", add: "Agregar", none: "Aún no hay ninguna.", remove: "Quitar",
    id: "Identificación oficial", idHelp: "Una foto de tu licencia de conducir, identificación estatal o pasaporte. Solo el personal de Fairfield Response Group puede abrirla.", idChoose: "Elige una foto o PDF", idReplace: "Reemplazar la identificación",
    fileAdd: "Agregar una copia (opcional)", fileReplace: "Reemplazar la copia", fileOn: "copia registrada",
    idBig: "Ese archivo pesa más de 8 MB.", failed: "No se pudo guardar. Inténtalo de nuevo.", expires: (d: string) => `vence ${d}` },
};

/** Agency workers only: emergency contact, languages, certifications and a government ID, saved through the personal profile link. */
type Section = "emergency" | "languages" | "certs" | "id";
export function AgencyWorkerExtras({ auth, lang, initial, sections, onChange, idHelp }: { auth: ProfileAuth; lang: "en" | "es"; initial: WorkerExtras;
  /** Which cards to show (the agency form splits them over two steps). */ sections?: Section[]; onChange?: (x: WorkerExtras) => void; /** Replaces the ID note on the agency form. */ idHelp?: string }) {
  const t = TEXT[lang];
  const [x, setState] = useState(initial);
  const setX = (v: WorkerExtras) => { setState(v); onChange?.(v); };
  const show = (k: Section) => !sections || sections.includes(k);
  const certFile = useMutation({ mutationFn: (v: { id: string; file: File }) => uploadWorkerCert(auth, v.id, v.file), onSuccess: (r) => { setX(r.extras); toast.success(t.saved); }, onError: (e) => fail(e) });
  const [em, setEm] = useState({ name: initial.emergency?.name ?? "", relationship: initial.emergency?.relationship ?? "", phone: initial.emergency?.phone ?? "" });
  const [cert, setCert] = useState({ name: "", organization: "", expiry_date: "" });
  const fail = (e: unknown) => toast.error((e as Error).message && (e as Error).message !== "Request failed" ? (e as Error).message : t.failed);
  const save = useMutation({ mutationFn: (patch: ExtrasPatch) => saveWorkerExtras(auth, patch), onSuccess: (r) => { setX(r.extras); toast.success(t.saved); }, onError: fail });
  const upload = useMutation({ mutationFn: (file: File) => uploadWorkerId(auth, file), onSuccess: (r) => { setX(r.extras); toast.success(t.saved); }, onError: fail });
  const done = <CheckCircle2 aria-hidden className="h-4 w-4 text-emerald-500" />;

  return (
    <div className="space-y-4" data-testid="worker-extras">
      {show("emergency") && <Card><CardContent className="space-y-3 p-5">
        <h2 className="flex items-center gap-2 text-base font-semibold">{t.emergency}{x.emergency && done}</h2>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate({ emergency: { name: em.name.trim(), relationship: em.relationship.trim() || undefined, phone: em.phone.trim() } }); }}>
          <div className="space-y-1"><Label htmlFor="ex-em-name">{t.name}</Label><Input id="ex-em-name" value={em.name} maxLength={120} required minLength={2} autoComplete="off" onChange={(e) => setEm({ ...em, name: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="ex-em-rel">{t.relation}</Label><Input id="ex-em-rel" value={em.relationship} maxLength={60} autoComplete="off" onChange={(e) => setEm({ ...em, relationship: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="ex-em-phone">{t.phone}</Label><Input id="ex-em-phone" type="tel" inputMode="tel" value={em.phone} required autoComplete="off" onChange={(e) => setEm({ ...em, phone: e.target.value })} /></div>
          <Button type="submit" className="min-h-11 w-full" disabled={save.isPending}>{t.save}</Button>
        </form>
      </CardContent></Card>}

      {show("languages") && <Card><CardContent className="space-y-3 p-5">
        <h2 className="flex items-center gap-2 text-base font-semibold">{t.languages}{x.languages.length > 0 && done}</h2>
        <div className="grid grid-cols-2 gap-2">
          {LANGS.map((l) => (
            <div key={l} className="flex min-h-11 items-center gap-2">
              <Checkbox id={`ex-lang-${l}`} checked={x.languages.includes(l)} disabled={save.isPending}
                onCheckedChange={(on) => { const languages = on ? [...x.languages, l] : x.languages.filter((v) => v !== l); const before = x; setX({ ...x, languages }); save.mutate({ languages }, { onError: () => setX(before) }); }} />
              <Label htmlFor={`ex-lang-${l}`} className="font-normal">{t.langName[l]}</Label>
            </div>
          ))}
        </div>
      </CardContent></Card>}

      {show("certs") && <Card><CardContent className="space-y-3 p-5">
        <h2 className="flex items-center gap-2 text-base font-semibold">{t.certs}{x.certifications.length > 0 && done}</h2>
        {x.certifications.length === 0 ? <p className="text-sm text-muted-foreground">{t.none}</p> : (
          <ul className="divide-y rounded-md border" data-testid="worker-certs">
            {x.certifications.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 p-2 text-sm">
                <span className="min-w-0 break-words">{c.name}{c.organization ? ` · ${c.organization}` : ""}{c.expiry_date ? ` · ${t.expires(c.expiry_date)}` : ""}{c.has_file ? ` · ${t.fileOn}` : ""}</span>
                <label className="cursor-pointer text-xs underline underline-offset-2">{c.has_file ? t.fileReplace : t.fileAdd}
                  <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp,application/pdf" disabled={certFile.isPending}
                    onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; if (f.size > 8 * 1024 * 1024) { toast.error(t.idBig); return; } certFile.mutate({ id: c.id, file: f }); }} /></label>
                <Button type="button" variant="ghost" size="icon" className="shrink-0" aria-label={`${t.remove} ${c.name}`} disabled={save.isPending} onClick={() => save.mutate({ remove_certifications: [c.id] })}><Trash2 className="h-4 w-4" /></Button>
              </li>
            ))}
          </ul>
        )}
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault();
          save.mutate({ add_certifications: [{ name: cert.name.trim(), organization: cert.organization.trim() || undefined, expiry_date: cert.expiry_date || undefined }] }, { onSuccess: () => setCert({ name: "", organization: "", expiry_date: "" }) }); }}>
          <div className="space-y-1"><Label htmlFor="ex-cert-name">{t.certName}</Label><Input id="ex-cert-name" value={cert.name} maxLength={160} required minLength={2} autoComplete="off" onChange={(e) => setCert({ ...cert, name: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="ex-cert-org">{t.certOrg}</Label><Input id="ex-cert-org" value={cert.organization} maxLength={160} autoComplete="off" onChange={(e) => setCert({ ...cert, organization: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="ex-cert-exp">{t.certExp}</Label><Input id="ex-cert-exp" type="date" value={cert.expiry_date} onChange={(e) => setCert({ ...cert, expiry_date: e.target.value })} /></div>
          <Button type="submit" variant="outline" className="min-h-11 w-full" disabled={save.isPending}>{t.add}</Button>
        </form>
      </CardContent></Card>}

      {show("id") && <Card><CardContent className="space-y-3 p-5">
        <h2 className="flex items-center gap-2 text-base font-semibold">{t.id}{x.id_on_file && done}</h2>
        <p className="text-sm text-muted-foreground">{idHelp ?? t.idHelp}</p>
        {x.id_on_file && <p className="text-sm font-medium" data-testid="worker-id-on-file">{t.onFile}</p>}
        <div className="space-y-1">
          <Label htmlFor="ex-id-file">{x.id_on_file ? t.idReplace : t.idChoose}</Label>
          <Input id="ex-id-file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" disabled={upload.isPending}
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; if (f.size > 8 * 1024 * 1024) { toast.error(t.idBig); return; } upload.mutate(f); }} />
        </div>
      </CardContent></Card>}
    </div>
  );
}
