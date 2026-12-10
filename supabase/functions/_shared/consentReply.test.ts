import { assertEquals } from "jsr:@std/assert@1";
import { CONSENT_REQUEST_TEXT, isOptInReply, isStopReply } from "./consentReply.ts";

Deno.test("only an exact YES / SI counts as opt-in", () => {
  assertEquals(isOptInReply("YES"), true);
  assertEquals(isOptInReply(" yes. "), true);
  assertEquals(isOptInReply("Sí"), true);
  assertEquals(isOptInReply("yes I can come tomorrow"), false);
  assertEquals(isOptInReply("ok"), false);
});
Deno.test("only exact opt-out keywords count as STOP", () => {
  assertEquals(isStopReply("STOP"), true);
  assertEquals(isStopReply("Unsubscribe"), true);
  assertEquals(isStopReply("stop texting me please"), false);
  assertEquals(isStopReply("1"), false);
});
Deno.test("the opt-in request is the approved wording", () => {
  assertEquals(CONSENT_REQUEST_TEXT, "Reply YES to get job alerts from Fairfield Response Group. Msg&data rates may apply. Reply STOP to opt out.");
});
