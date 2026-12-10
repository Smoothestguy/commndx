import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { DEFAULT_INVITE, inviteSource, payText, renderInvite, smsSegments, unknownTags } from "./inviteMessage";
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
    expect(renderInvite("Work for {{project}} , {{pay}} . Go", { project: "", pay: "" })).toBe("Work for,. Go");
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
