import { describe, expect, test } from "bun:test";
import { conversationProfileHref } from "./conversationProfile";

describe("conversation profile links", () => {
  test.each([
    ["personnel", "/personnel/person-1"],
    ["applicant", "/staffing/applicants?applicant=person-1"],
    ["customer", "/customers/person-1"],
    ["vendor", "/vendors/person-1"],
  ])("maps %s contacts to their existing record", (type, expected) => {
    expect(conversationProfileHref({ other_participant_type: type, other_participant_id: "person-1" })).toBe(expected);
  });

  test.each(["user", "unknown", "", null, undefined])("hides the link for unsupported %s contacts", (type) => {
    expect(conversationProfileHref({ other_participant_type: type, other_participant_id: "person-1" })).toBeNull();
  });

  test("hides the link without a participant id", () => {
    expect(conversationProfileHref({ other_participant_type: "personnel", other_participant_id: "  " })).toBeNull();
    expect(conversationProfileHref({ other_participant_type: "personnel" })).toBeNull();
  });

  test("encodes an id used in a path or query", () => {
    expect(conversationProfileHref({ other_participant_type: "personnel", other_participant_id: "a/b ?#" })).toBe("/personnel/a%2Fb%20%3F%23");
    expect(conversationProfileHref({ other_participant_type: "applicant", other_participant_id: "a/b ?#" })).toBe("/staffing/applicants?applicant=a%2Fb%20%3F%23");
  });
});
