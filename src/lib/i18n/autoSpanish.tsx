// Spanish for worker-facing screens whose English is written in the code (onboarding, worker portal, legal pages,
// edit application, registration, sign pages). The Spanish for every such string is stored in es.json (built by
// scripts/i18n/translate.ts; i18n.test.js fails when a screen gains a string without Spanish). While Spanish is
// selected, this replaces the text on the page in place and puts it back when English is chosen. Only whole,
// known strings are replaced, so names and other typed data are never touched. es.json loads only for Spanish.
import { useEffect } from "react";
import { usePublicLang } from "@/lib/publicLang";

export interface SpanishDictionary { exact: Record<string, string>; patterns: Record<string, string> }
type Compiled = { exact: Record<string, string>; patterns: { re: RegExp; es: string }[] };
const ATTRS = ["placeholder", "title", "aria-label", "alt"] as const;
const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "CODE", "PRE", "NOSCRIPT"]);

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function compile(d: SpanishDictionary): Compiled {
  return {
    exact: d.exact,
    patterns: Object.entries(d.patterns).map(([en, es]) => ({ re: new RegExp("^" + en.split(/\{\d+\}/).map(esc).join("(.+?)") + "$"), es })),
  };
}
/** Spanish for one English string, or null when it is not a known whole string. Surrounding spaces are kept. */
export function toSpanish(d: Compiled, raw: string): string | null {
  const key = raw.replace(/\s+/g, " ").trim();
  if (key.length < 2) return null;
  let es: string | undefined = Object.prototype.hasOwnProperty.call(d.exact, key) ? d.exact[key] : undefined;
  if (es === undefined) {
    for (const p of d.patterns) {
      const m = p.re.exec(key);
      if (m) { es = p.es.replace(/\{(\d+)\}/g, (_, i) => m[Number(i) + 1] ?? ""); break; }
    }
  }
  if (es === undefined || es === key) return null;
  return (raw.match(/^\s*/)?.[0] ?? "") + es + (raw.match(/\s*$/)?.[0] ?? "");
}

let dictionary: Promise<Compiled> | null = null;
const load = () => (dictionary ??= import("./es.json").then((m) => compile((m.default ?? m) as SpanishDictionary)));

/** Starts replacing text under `root`; returns a function that stops and restores the English. */
export function startSpanish(d: Compiled, root: HTMLElement): () => void {
  const texts = new Map<Text, { en: string; es: string }>();
  const attrs = new Map<Element, Record<string, { en: string; es: string }>>();
  const skip = (el: Element | null) => !el || SKIP.has(el.tagName) || !!el.closest("[data-no-translate],[contenteditable='true']");
  const text = (n: Text) => {
    const now = n.nodeValue ?? "", known = texts.get(n);
    if (known && now === known.es) return;
    if (skip(n.parentElement)) return;
    const es = toSpanish(d, now);
    if (es === null) { if (known) texts.delete(n); return; }
    texts.set(n, { en: now, es });
    n.nodeValue = es;
  };
  const element = (el: Element) => {
    if (skip(el)) return;
    for (const a of ATTRS) {
      const now = el.getAttribute(a);
      if (!now) continue;
      const known = attrs.get(el)?.[a];
      if (known && now === known.es) continue;
      const es = toSpanish(d, now);
      if (es === null) continue;
      attrs.set(el, { ...(attrs.get(el) ?? {}), [a]: { en: now, es } });
      el.setAttribute(a, es);
    }
  };
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) { text(node as Text); return; }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    element(node as Element);
    const w = document.createTreeWalker(node, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.nodeType === Node.TEXT_NODE) text(n as Text); else element(n as Element); }
  };
  walk(root);
  const observer = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === "characterData") text(m.target as Text);
      else if (m.type === "attributes") element(m.target as Element);
      else m.addedNodes.forEach(walk);
    }
  });
  observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS] });
  return () => {
    observer.disconnect();
    texts.forEach((v, n) => { if (n.isConnected && n.nodeValue === v.es) n.nodeValue = v.en; });
    attrs.forEach((v, el) => { for (const [a, x] of Object.entries(v)) if (el.getAttribute(a) === x.es) el.setAttribute(a, x.en); });
  };
}

/** Mount on a worker-facing screen: follows the language switch for the whole page, dialogs and toasts included. */
export function AutoSpanish() {
  const { lang } = usePublicLang();
  useEffect(() => {
    if (lang !== "es") return;
    let stop: (() => void) | null = null, cancelled = false;
    load().then((d) => { if (!cancelled) stop = startSpanish(d, document.body); }).catch(() => { /* the page stays in English */ });
    return () => { cancelled = true; stop?.(); };
  }, [lang]);
  return null;
}
