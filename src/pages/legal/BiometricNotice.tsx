import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { SEO } from "@/components/SEO";
import { ApplyLanguageToggle } from "@/components/apply/ApplyLanguageToggle";
import { APPLY_LANG_KEY, initialApplyLang } from "@/lib/applyFlow";
import { COMPANY_PHONE, type ApplyLang } from "@/lib/applyPage";

// Public notice linked from the identity-photo consent on the apply page. It restates the consent terms and
// how to ask for deletion. Legal note (comment only): written with Texas CUBI and Illinois BIPA in mind
// (written notice, purpose, retention limit, no sale); the page itself makes no compliance claim.
const FALLBACK_EMAIL = "careers@fairfieldrg.com";

const TEXT = {
  en: {
    title: "Biometric privacy notice", updated: "Last updated: December 2026", company: "Fairfield Response Group",
    sections: [
      ["What we collect", "With your consent, we collect and store an image of your face (a biometric identifier). You give this consent separately when you add your identity photo to an application or worker profile."],
      ["Why we use it", "To verify your identity for hiring, job-site check-in and timekeeping — for example, confirming that the person clocking in is you."],
      ["Who can see it", "Authorized Fairfield staff who manage hiring and job sites. We do not sell, lease or trade it. We share it only with service providers who store or process it for these purposes, or when the law requires it."],
      ["How long we keep it", "We delete it within one year after your last work with Fairfield, or sooner if you ask. Photos of people with no work for 12 months are flagged for review."],
      ["Your choices", "Giving the photo is your choice. If a job requires the identity photo, you need to consent to apply for that job; other jobs may let you apply without it. You can withdraw your consent and ask us to delete your photo at any time."],
    ],
    deleteTitle: "How to request deletion", deleteText: "Call or email us and tell us your full name and mobile number. We will delete the photo and confirm.", call: "Call", email: "Email",
  },
  es: {
    title: "Aviso de privacidad biométrica", updated: "Última actualización: diciembre de 2026", company: "Fairfield Response Group",
    sections: [
      ["Qué recopilamos", "Con tu consentimiento, recopilamos y guardamos una imagen de tu cara (un identificador biométrico). Das este consentimiento por separado cuando agregas tu foto de identidad a una solicitud o a tu perfil de trabajador."],
      ["Para qué la usamos", "Para verificar tu identidad en la contratación, el registro en el sitio de trabajo y el control de horas — por ejemplo, confirmar que quien marca entrada eres tú."],
      ["Quién puede verla", "El personal autorizado de Fairfield que administra la contratación y los sitios de trabajo. No la vendemos, arrendamos ni intercambiamos. Solo la compartimos con proveedores de servicios que la guardan o procesan para estos fines, o cuando la ley lo exige."],
      ["Cuánto tiempo la guardamos", "La eliminamos dentro de un año después de tu último trabajo con Fairfield, o antes si lo pides. Las fotos de personas sin trabajo durante 12 meses se marcan para revisión."],
      ["Tus opciones", "Dar la foto es tu decisión. Si un trabajo requiere la foto de identidad, necesitas dar el consentimiento para aplicar a ese trabajo; otros trabajos pueden permitir aplicar sin ella. Puedes retirar tu consentimiento y pedirnos que eliminemos tu foto en cualquier momento."],
    ],
    deleteTitle: "Cómo pedir la eliminación", deleteText: "Llámanos o escríbenos e indica tu nombre completo y tu número de celular. Eliminaremos la foto y te lo confirmaremos.", call: "Llamar", email: "Correo",
  },
} as const;

export default function BiometricNotice() {
  const [lang, setLang] = useState<ApplyLang>(() => { try { return initialApplyLang(localStorage.getItem(APPLY_LANG_KEY), navigator.language); } catch { return "en"; } });
  const t = TEXT[lang];
  // Phone and email come from company settings; the published numbers are used until those are filled in.
  const contact = useQuery({ queryKey: ["public-company-contact"], staleTime: 3600_000, queryFn: async () => {
    const { data, error } = await supabase.rpc("public_company_contact" as any);
    if (error) throw error;
    const row = (Array.isArray(data) ? data[0] : data) as { phone?: string | null; email?: string | null } | null;
    return { phone: row?.phone || null, email: row?.email || null };
  } });
  const phone = contact.data?.phone || COMPANY_PHONE, email = contact.data?.email || FALLBACK_EMAIL;
  return (
    <>
      <SEO title={t.title} description="How Fairfield Response Group collects, uses, keeps and deletes identity photos." />
      <main lang={lang} className="min-h-screen bg-background px-4 py-10 sm:px-6">
        <div className="mx-auto max-w-2xl space-y-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-muted-foreground">{t.company}</p>
              <h1 className="text-3xl font-bold text-foreground">{t.title}</h1>
              <p className="mt-1 text-sm text-muted-foreground">{t.updated}</p>
            </div>
            <ApplyLanguageToggle lang={lang} onChange={(l) => { setLang(l); try { localStorage.setItem(APPLY_LANG_KEY, l); } catch { /* storage unavailable */ } }} />
          </div>
          {t.sections.map(([h, p]) => (
            <section key={h} className="space-y-1.5">
              <h2 className="text-lg font-semibold text-foreground">{h}</h2>
              <p className="leading-relaxed text-muted-foreground">{p}</p>
            </section>
          ))}
          <section className="space-y-2 rounded-lg border p-4" data-testid="biometric-delete-request">
            <h2 className="text-lg font-semibold text-foreground">{t.deleteTitle}</h2>
            <p className="leading-relaxed text-muted-foreground">{t.deleteText}</p>
            <p className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
              <span>{t.call}: <a className="font-medium underline underline-offset-2" href={`tel:+1${phone.replace(/\D/g, "").slice(-10)}`}>{phone}</a></span>
              <span>{t.email}: <a className="font-medium underline underline-offset-2" href={`mailto:${email}`}>{email}</a></span>
            </p>
          </section>
        </div>
      </main>
    </>
  );
}
