import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { CLOSE_MILES, DEFAULT_INVITE, INVITE_CODE_RE, LINK_PLACEHOLDER_CODE, cityState, distanceText, gsmFold, inviteSource, newInviteCode, payText, positionText, renderInvite, shortLink, smsSegments, unknownTags } from "./inviteMessage";
import { insertField, maskedPhone, sameFields, toFriendly, toTags } from "./inviteEditor";

describe("invite message", () => {
  it("fills every merge field for one person", () => {
    const text = renderInvite("Hi {{first_name}}, {{position}} on {{project}} in {{location}} at {{pay}} from {{start_date}}: {{link}}", {
      first_name: "Ana", position: "General Labor", project: "West Palm", location: "West Palm Beach, FL", pay: "$20/hr", start_date: "Dec 12", link: "https://x/apply/t?inv=abc",
    });
    expect(text).toBe("Hi Ana, General Labor on West Palm in West Palm Beach, FL at $20/hr from Dec 12: https://x/apply/t?inv=abc");
  });
  it("adds the personal link when the message forgot it", () => {
    expect(renderInvite("Hi {{first_name}}", { first_name: "Ana", link: "https://x/l" })).toBe("Hi Ana\nhttps://x/l");
  });
  it("an empty field leaves no double spaces or stray space before punctuation", () => {
    expect(renderInvite("Work for {{project}} , {{pay}} . Go", { project: "", pay: "" })).toBe("Work for. Go");
  });
  it("flags fields that are not real merge fields", () => {
    expect(unknownTags("Hi {{first_name}} {{salary}} {{link}}")).toEqual(["salary"]);
    expect(unknownTags(DEFAULT_INVITE.en)).toEqual([]);
    expect(unknownTags(DEFAULT_INVITE.es)).toEqual([]);
  });
  it("counts text segments the way carriers bill", () => {
    expect(smsSegments("a".repeat(160))).toEqual({ chars: 160, segments: 1, unicode: false });
    expect(smsSegments("a".repeat(161)).segments).toBe(2);
    expect(smsSegments("Hola, ¿cómo estás?").unicode).toBe(true);
    expect(smsSegments("ó".repeat(71)).segments).toBe(2);
    expect(smsSegments("").segments).toBe(0);
  });
  it("tags the source by who was invited", () => {
    expect(inviteSource("applicant", false)).toBe("nearby");
    expect(inviteSource("worker", true)).toBe("recall");
    expect(inviteSource("worker", false)).toBe("past_workers");
  });
  it("shows pay only when there is one", () => {
    expect(payText(20)).toBe("$20/hr"); expect(payText(18.5)).toBe("$18.50/hr"); expect(payText(null)).toBe("");
  });
  it("the sender and the preview use the same file", () => {
    const body = (p) => readFileSync(p, "utf8").split("\n").slice(1).join("\n");
    expect(body("src/lib/inviteMessage.ts")).toBe(body("supabase/functions/_shared/inviteMessage.ts"));
  });
});

describe("default invite text", () => {
  const link = shortLink("https://fairfieldrg.com", LINK_PLACEHOLDER_CODE);
  const base = { first_name: "Maria", location: "West Palm Beach, FL", position: "General Labor", pay: "$20/hr", link };
  it("English, close: one text with the name, city, position, pay, distance and short link", () => {
    const text = renderInvite(DEFAULT_INVITE.en, { ...base, distance: distanceText(8.2, true, "en") });
    expect(text).toBe("Hi Maria, new Fairfield work in West Palm Beach, FL: General Labor, $20/hr. 8 mi from you. Tap to apply: fairfieldrg.com/i/XXXXXXXX Reply STOP to opt out");
    expect(smsSegments(text)).toEqual({ chars: 153, segments: 1, unicode: false });
  });
  it("English, far or unknown distance: the distance sentence is left out", () => {
    const text = renderInvite(DEFAULT_INVITE.en, { ...base, distance: distanceText(140, true, "en") });
    expect(text).toBe("Hi Maria, new Fairfield work in West Palm Beach, FL: General Labor, $20/hr. Tap to apply: fairfieldrg.com/i/XXXXXXXX Reply STOP to opt out");
    expect(smsSegments(text).segments).toBe(1);
  });
  it("Spanish: natural wording that still fits one plain text", () => {
    const close = renderInvite(DEFAULT_INVITE.es, { ...base, distance: distanceText(8, true, "es") });
    expect(close).toBe("Hola Maria, Fairfield tiene trabajo en West Palm Beach, FL: General Labor, $20/hr. A 8 mi de ti. Aplica: fairfieldrg.com/i/XXXXXXXX Responde STOP para salir");
    expect(smsSegments(close)).toEqual({ chars: 156, segments: 1, unicode: false });
    expect(smsSegments(DEFAULT_INVITE.es).unicode).toBe(false);
    expect(smsSegments(DEFAULT_INVITE.en).unicode).toBe(false);
  });
  it("no public pay: no dangling comma", () => {
    expect(renderInvite(DEFAULT_INVITE.en, { ...base, pay: "", distance: "" })).toContain("FL: General Labor. Tap to apply:");
  });
  it("no known city: the sentence still reads", () => {
    expect(renderInvite(DEFAULT_INVITE.en, { ...base, location: "", distance: "" })).toContain("new Fairfield work: General Labor, $20/hr.");
    expect(renderInvite(DEFAULT_INVITE.es, { ...base, location: "", distance: "" })).toContain("Fairfield tiene trabajo: General Labor, $20/hr.");
  });
  it("a name with an accent phones count as special is written plainly so the text stays one segment", () => {
    const text = renderInvite(DEFAULT_INVITE.es, { ...base, first_name: "María José", distance: "" });
    expect(text.startsWith("Hola Maria José,")).toBe(true);
    expect(smsSegments(text)).toMatchObject({ segments: 1, unicode: false });
    expect(gsmFold("Peña — “hola”…")).toBe('Peña - "hola"...');
  });
  it("counts two texts when the message really is too long", () => {
    const text = renderInvite(DEFAULT_INVITE.en, { ...base, position: "Large Earth Moving/ Industrial Operators (Dozer, Backhoe,Skid Steer)", distance: "" });
    expect(smsSegments(text).segments).toBe(2);
  });
});

describe("what each person's text says", () => {
  it("distance only when close, on a job with its own map point, rounded", () => {
    expect(CLOSE_MILES).toBe(25);
    expect(distanceText(8.4, true, "en")).toBe("8 mi from you.");
    expect(distanceText(25, true, "en")).toBe("25 mi from you.");
    expect(distanceText(25.1, true, "en")).toBe("");
    expect(distanceText(0.2, true, "es")).toBe("A 1 mi de ti.");
    expect(distanceText(null, true, "en")).toBe("");
    expect(distanceText(8, false, "en")).toBe("");
  });
  it("position falls back to 'several positions', never the posting title", () => {
    expect(positionText("Forklift Operator", "en")).toBe("Forklift Operator");
    expect(positionText(null, "en")).toBe("several positions");
    expect(positionText("  ", "es")).toBe("varios puestos");
  });
  it("location is the city and state only, never the street or ZIP", () => {
    expect(cityState("West Palm Beach Florida")).toBe("West Palm Beach, FL");
    expect(cityState("Vero Beach, FL, 32967")).toBe("Vero Beach, FL");
    expect(cityState("900 Lobo Ln, Little Elm, TX, 75068")).toBe("Little Elm, TX");
    expect(cityState("3000 Wiregrass Ranch Blvd Wesley Chapel, FL  33543 United States")).toBe("Wesley Chapel, FL");
    expect(cityState("Ocala FL")).toBe("Ocala, FL");
    expect(cityState("sanford florida")).toBe("Sanford, FL");
    expect(cityState("South Louisiana, Louisiana, LA")).toBe("South Louisiana, LA");
    expect(cityState("Santa Fe, New Mexico")).toBe("Santa Fe, NM");
    expect(cityState("WA")).toBe("Washington");
    expect(cityState("FL,TX,LA, FL")).toBe("Florida");
    // No state in the address: the project's city and state, and never a guess from a street line.
    expect(cityState("2555 vista parkway west palm", "Florida", null)).toBe("Florida");
    expect(cityState("Ochopee", "Ochopee", "FL")).toBe("Ochopee, FL");
    expect(cityState(null, "Pensacola", "FL")).toBe("Pensacola, FL");
    expect(cityState("", null, null)).toBe("");
  });
  it("personal link codes are 8 unambiguous characters and never repeat in practice", () => {
    const codes = new Set(Array.from({ length: 2000 }, () => newInviteCode()));
    expect(codes.size).toBe(2000);
    for (const c of codes) { expect(INVITE_CODE_RE.test(c)).toBe(true); expect(/[0O1lI]/.test(c)).toBe(false); }
    expect(shortLink("https://fairfieldrg.com/", "Ab3dE5gH")).toBe("fairfieldrg.com/i/Ab3dE5gH");
  });
});

describe("plain-language message editor", () => {
  it("shows words in brackets and stores merge tags", () => {
    const friendly = toFriendly(DEFAULT_INVITE.en);
    expect(friendly).toContain("[First name]"); expect(friendly).not.toContain("{{");
    expect(toTags(friendly)).toBe(DEFAULT_INVITE.en);
    expect(toTags("Hi [first NAME], see [Link] [not a field]")).toBe("Hi {{first_name}}, see {{link}} [not a field]");
  });
  it("inserts a field at the caret with a space before it", () => {
    expect(insertField("Hi there", "first_name", 2, 2)).toEqual({ text: "Hi [First name] there", caret: 15 });
    expect(insertField("Apply:", "link", null, null).text).toBe("Apply: [Link]");
  });
  it("rejects a translation that lost a field", () => {
    expect(sameFields("Hola {{first_name}} {{link}}", "Hi {{link}} {{first_name}}")).toBe(true);
    expect(sameFields("Hola {{first_name}}", "Hi {{first_name}} {{link}}")).toBe(false);
  });
  it("masks phone numbers to the last four", () => {
    expect(maskedPhone("2513")).toBe("•••-•••-2513");
  });
});
