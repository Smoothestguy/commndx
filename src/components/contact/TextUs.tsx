import { useCompanyContact } from "@/lib/companyContact";

/** The company text number as a link that opens the phone's texting app. */
export function CompanyTextLink({ body, className = "font-medium underline underline-offset-2" }: { body?: string; className?: string }) {
  const c = useCompanyContact();
  return <a className={`whitespace-nowrap ${className}`} href={c.sms(body)} data-testid="company-text-link">{c.display}</a>;
}

/** "Questions? Text us at (855) 501-5395" in one language. */
export function TextUs({ lang, className }: { lang: "en" | "es"; className?: string }) {
  return <span className={className}>{lang === "es" ? "¿Preguntas? Envíanos un mensaje al" : "Questions? Text us at"} <CompanyTextLink /></span>;
}

/** "Text JOBS to (855) 501-5395" for places where the JOBS keyword gets the person an apply link by text. */
export function TextJobs({ lang, className }: { lang: "en" | "es"; className?: string }) {
  return <span className={className}>{lang === "es" ? "Envía JOBS por mensaje al" : "Text JOBS to"} <CompanyTextLink body="JOBS" /></span>;
}
