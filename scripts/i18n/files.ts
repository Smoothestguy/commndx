// The worker-facing screens whose English is written in the code (not in a text map). Their Spanish lives in
// src/lib/i18n/es.json; `bun test src/lib/i18n` fails when one of these files gains a string without Spanish.
import ts from "typescript";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

export const ROOT = resolve(import.meta.dir, "../..");
const ENTRY = [
  "src/pages/PersonnelOnboarding.tsx", "src/pages/OnboardingComplete.tsx", "src/pages/EditApplication.tsx",
  "src/pages/PersonnelRegister.tsx", "src/pages/PersonnelRegistrationPortal.tsx", "src/pages/PersonnelInviteRegister.tsx", "src/pages/OpenJobs.tsx",
  "src/pages/PublicApplicationForm.tsx", "src/pages/ProfileUpdate.tsx", "src/pages/AssignmentConfirm.tsx", "src/pages/PhotoRequest.tsx", "src/pages/DocumentSign.tsx", "src/pages/legal/BiometricNotice.tsx",
  "src/pages/TimesheetSign.tsx", "src/pages/CatchupSign.tsx", "src/pages/legal/PrivacyPolicy.tsx", "src/pages/legal/TermsOfService.tsx",
  ...readdirSync(join(ROOT, "src/pages/portal")).filter((f) => f.endsWith(".tsx")).map((f) => `src/pages/portal/${f}`),
];
// Followed imports stay inside screens' own components; shared primitives, staff tools and data hooks are not screens.
const FOLLOW = /^src\/components\/(portal|personnel\/onboarding|personnel\/registration|verification|intake|form-builder|documents|apply|profile|link|legal|shared|signin)\//;
const resolveImport = (from: string, spec: string): string | null => {
  const base = spec.startsWith("@/") ? join(ROOT, "src", spec.slice(2)) : spec.startsWith(".") ? resolve(dirname(join(ROOT, from)), spec) : null;
  if (!base) return null;
  for (const c of [base + ".tsx", base + ".ts", join(base, "index.tsx")]) if (existsSync(c)) return c.slice(ROOT.length + 1);
  return null;
};
export function screenFiles(): string[] {
  const seen = new Set<string>(), queue = [...ENTRY];
  while (queue.length) {
    const f = queue.pop()!;
    if (seen.has(f) || !existsSync(join(ROOT, f))) continue;
    seen.add(f);
    const src = ts.createSourceFile(f, readFileSync(join(ROOT, f), "utf8"), ts.ScriptTarget.Latest, false, ts.ScriptKind.TSX);
    src.forEachChild((n) => {
      if (ts.isImportDeclaration(n) && ts.isStringLiteral(n.moduleSpecifier)) {
        const r = resolveImport(f, n.moduleSpecifier.text);
        if (r && FOLLOW.test(r) && r.endsWith(".tsx")) queue.push(r);
      }
    });
  }
  return [...seen].sort();
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim();
const CSSY = /^[a-z0-9:\-\[\]\/.%_#!()&>*,=' ]+$/;
/** Text a person reads: has a real word, is not a class list, key, path or code. */
export function looksLikeText(s: string): boolean {
  if (s.length < 2 || s.length > 600 || !/[A-Za-z]{2}/.test(s)) return false;
  if (/^(https?:|\/|@\/|\.\/|#|data:)/.test(s) || /[{}<>]|=>|\$\{/.test(s)) return false;
  if (!s.includes(" ")) return /^[A-Z][a-z]{2,}[.!?:…]?$/.test(s) || /^[A-Z][a-z]+[A-Za-z]*…$/.test(s);
  if (CSSY.test(s)) return false;
  if (/^[a-z_]+( [a-z_]+)*$/.test(s) && !/[.!?]$/.test(s)) return false;
  return /[A-Z]/.test(s) || /[.!?]$/.test(s);
}
const JSX_ATTRS = new Set(["placeholder", "title", "aria-label", "alt", "label", "description", "helperText", "helpText", "emptyMessage", "subtitle", "tooltip", "text", "message", "hint"]);

/** Text that comes from shared building blocks rather than a screen file. */
export const EXTRA = ["Close toast", "Close", "Loading...", "Loading", "Toggle menu", "Go back", "Pick a date", "Select...", "No results found.", "Search...", "Previous", "Next", "Notifications", "Open menu", "Dismiss"];

export interface Extracted { exact: Set<string>; patterns: Set<string> }
/** Every English string the screens can show: text between tags, labels, toasts, errors. `{0}` marks a value. */
export function extract(files = screenFiles()): Extracted {
  const exact = new Set<string>(EXTRA), patterns = new Set<string>();
  for (const f of files) {
    const src = ts.createSourceFile(f, readFileSync(join(ROOT, f), "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (n: ts.Node) => {
      if (ts.isImportDeclaration(n) || ts.isTypeNode(n)) return;
      if (ts.isJsxText(n)) {
        // JSX joins the lines of one text run with single spaces.
        const t = norm(n.text.split("\n").map((l) => l.trim()).filter(Boolean).join(" "));
        if (t.length > 1 && /[A-Za-z]{2}/.test(t)) exact.add(t);
      } else if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
        const p = n.parent;
        const attr = ts.isJsxAttribute(p) ? p.name.getText() : null;
        if (attr === "className" || attr === "data-testid" || attr === "id" || attr === "name" || attr === "type" || attr === "variant" || attr === "href" || attr === "to" || attr === "autoComplete") return;
        if (ts.isCallExpression(p) && /^(cn|clsx|cva|rpc|from|select|eq|invoke|getItem|setItem|removeItem|navigate|includes|startsWith|endsWith|replace|split|join|test|match|log|error|warn|order|in|is|neq|gt|lt)$/.test(p.expression.getText().split(".").pop() ?? "")) return;
        if (ts.isPropertyAssignment(p) && p.name === n) return;
        if ((ts.isBinaryExpression(p) && /^(===|!==|==|!=)$/.test(p.operatorToken.getText())) || ts.isCaseClause(p)) return;
        const t = norm(n.text);
        if (attr && JSX_ATTRS.has(attr) ? /[A-Za-z]{2}/.test(t) && t.length > 1 : looksLikeText(t)) exact.add(t);
      } else if (ts.isTemplateExpression(n)) {
        let i = 0, out = n.head.text;
        for (const span of n.templateSpans) out += `{${i++}}` + span.literal.text;
        const t = norm(out);
        const words = t.replace(/\{\d+\}/g, " ").match(/[A-Za-z]{2,}/g) ?? [];
        const fixed = t.replace(/\{\d+\}/g, "");
        // Class lists ("text-xs {0}") and paths are not text.
        if (words.length >= 2 && /[A-Z]/.test(fixed) && !/[a-z]-[a-z]|className|Bearer|\/|_|:/.test(fixed) && looksLikeText(t.replace(/\{\d+\}/g, "X"))) patterns.add(t);
      }
      n.forEachChild(visit);
    };
    visit(src);
  }
  return { exact, patterns };
}
