import { describe, expect, it } from "bun:test";
import { needsMarkRead } from "./conversationRead";

describe("opening a thread (speed pass 2)", () => {
  const mine = { read_at: null, sender_id: "me" };
  const theirsRead = { read_at: "2026-12-14T10:00:00Z", sender_id: "x" };
  const theirsUnread = { read_at: null, sender_id: "x" };
  it("an already-read thread writes nothing", () => {
    expect(needsMarkRead(0, [mine, theirsRead], "me")).toBe(false);
    expect(needsMarkRead(undefined, [], "me")).toBe(false);
  });
  it("marks read when my unread count is above zero or someone else's message is unread", () => {
    expect(needsMarkRead(2, [theirsRead], "me")).toBe(true);
    expect(needsMarkRead(0, [theirsUnread], "me")).toBe(true);
  });
});

import { markReadInList, participantLabel, totalUnread } from "./conversationRead";
import { countByStatus } from "./personnelCounts";

describe("conversation list kept up to date without reloading (speed pass 2)", () => {
  const list = [{ id: "a", unread_count: 3 }, { id: "b", unread_count: 0 }, { id: "c", unread_count: 2 }];
  it("opening a thread zeroes only that thread's unread count and the total follows", () => {
    const next = markReadInList(list, "a");
    expect(next.map((c) => c.unread_count)).toEqual([0, 0, 2]);
    expect(totalUnread(list)).toBe(5);
    expect(totalUnread(next)).toBe(2);
  });
  it("returns the same list when nothing was unread, so nothing re-renders", () => {
    expect(markReadInList(list, "b")).toBe(list);
    expect(markReadInList(undefined, "a")).toBe(undefined);
  });
  it("names fall back exactly as before", () => {
    expect(participantLabel("personnel", "Ana Ruiz", false)).toBe("Ana Ruiz");
    expect(participantLabel("personnel", null, false)).toBe("Unknown");
    expect(participantLabel("user", "", false)).toBe("Unknown User");
    expect(participantLabel("user", null, false)).toBe("Unknown");
    expect(participantLabel("user", null, true)).toBe("Unknown User");
    expect(participantLabel("customer", "", true)).toBe("Unknown");
  });
});

describe("People header totals from one request", () => {
  it("counts each status", () => {
    expect(countByStatus([{ status: "active" }, { status: "active" }, { status: "inactive" }, { status: "do_not_hire" }, { status: null }]))
      .toEqual({ total: 5, active: 2, inactive: 1, doNotHire: 1 });
  });
});
