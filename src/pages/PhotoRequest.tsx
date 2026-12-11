import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { ForceDarkTheme } from "@/components/ForceDarkTheme";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Camera, CheckCircle2, Loader2, AlertCircle } from "lucide-react";
import { uploadPrivateFile } from '@/utils/privateUpload';
import { LangSwitcher, usePublicLang } from "@/lib/publicLang";

type State = "loading" | "invalid" | "ready" | "uploading" | "done";

// Public page behind a texted photo-request link. The link can be forwarded, so the page never names the
// person it was sent to; it only takes a photo for the application the link belongs to.
export default function PhotoRequest() {
  const { token } = useParams<{ token: string }>();
  const { lang, tr } = usePublicLang();
  const [state, setState] = useState<State>("loading");
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    (async () => {
      if (!token) return setState("invalid");
      const { data, error } = await (supabase as any).rpc("get_photo_request_info", { _token: token });
      const row = Array.isArray(data) ? data[0] : data;
      if (error || !row) return setState("invalid");
      setState("ready");
    })();
  }, [token]);

  const onFile = async (file?: File) => {
    if (!file || !token) return;
    if (!file.type.startsWith("image/")) return setError(tr("Please choose an image.", "Elige una imagen."));
    if (file.size > 15 * 1024 * 1024) return setError(tr("Image too large (max 15 MB).", "La imagen es muy grande (máximo 15 MB)."));
    setError(null);
    setState("uploading");
    try {
      const uploaded = await uploadPrivateFile('application-files','profile-photos',file);
      const { data: ok, error: rpcErr } = await (supabase as any).rpc("set_photo_by_token", { _token: token, _photo_url: uploaded.reference });
      if (rpcErr || !ok) throw rpcErr ?? new Error("Link expired");
      setState("done");
    } catch (e) {
      console.error(e);
      setError(tr("Upload failed. Please try again.", "No se pudo subir. Inténtalo de nuevo."));
      setState("ready");
    }
  };

  return (
    <main lang={lang} className="min-h-screen bg-background text-foreground flex items-center justify-center p-4">
      <ForceDarkTheme />
      <LangSwitcher />
      <Card className="w-full max-w-md">
        <CardContent className="p-6 text-center space-y-4">
          <p className="text-xs uppercase tracking-widest text-muted-foreground">Fairfield Response Group</p>
          {state === "loading" && <Loader2 className="h-8 w-8 animate-spin mx-auto" aria-label={tr("Loading", "Cargando")} />}
          {state === "invalid" && (
            <>
              <AlertCircle aria-hidden className="h-10 w-10 mx-auto text-destructive" />
              <h1 className="text-xl font-semibold">{tr("This link has expired", "Este enlace venció")}</h1>
              <p className="text-sm text-muted-foreground">{tr("Please contact Fairfield for a new link.", "Contacta a Fairfield para recibir uno nuevo.")}</p>
            </>
          )}
          {(state === "ready" || state === "uploading") && (
            <>
              <h1 className="text-xl font-semibold" data-testid="photo-title">{tr("Add a photo for your Fairfield badge", "Sube una foto para tu credencial de Fairfield")}</h1>
              <p className="text-xs text-muted-foreground">{tr("Face the camera, good light, no sunglasses.", "Mira a la cámara, con buena luz y sin lentes de sol.")}</p>
              <input ref={inputRef} type="file" accept="image/*" capture="user" className="hidden"
                onChange={(e) => onFile(e.target.files?.[0])} />
              <Button size="lg" className="w-full h-14" disabled={state === "uploading"} onClick={() => inputRef.current?.click()}>
                {state === "uploading" ? <Loader2 className="h-5 w-5 mr-2 animate-spin" /> : <Camera aria-hidden className="h-5 w-5 mr-2" />}
                {state === "uploading" ? tr("Uploading…", "Subiendo…") : tr("Take or choose a photo", "Tomar o elegir una foto")}
              </Button>
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            </>
          )}
          {state === "done" && (
            <>
              <CheckCircle2 aria-hidden className="h-12 w-12 mx-auto text-primary" />
              <h1 className="text-xl font-semibold">{tr("Thank you. Photo received.", "Gracias. Recibimos tu foto.")}</h1>
            </>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
