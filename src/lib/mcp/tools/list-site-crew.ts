import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, notSignedIn, failed } from "../supabase";

export default defineTool({
  name: "list_site_crew",
  title: "List site crew",
  description: "List the people currently on one site's roster with position, shift (day/night/not set) and report date. Names are returned only to office staff; no phone numbers, pay or personal details.",
  inputSchema: { location_id: z.string().uuid().describe("Site id from list_locations.") },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ location_id }, ctx) => {
    if (!ctx.isAuthenticated()) return notSignedIn;
    const supabase = supabaseForUser(ctx);
    const { data, error } = await supabase
      .from("location_assignments")
      .select("personnel_id, role_label, status, shift_choice, report_date")
      .eq("location_id", location_id)
      .in("status", ["active", "pending"])
      .limit(500);
    if (error) return failed(error.message);
    const ids = [...new Set((data ?? []).map((r) => String(r.personnel_id)))];
    const names = new Map<string, string>();
    if (ids.length) {
      // Office-staff-only people list; other callers simply get no names.
      const people = await supabase.from("personnel_directory").select("id, first_name, last_name").in("id", ids);
      if (people.error) return failed(people.error.message);
      for (const p of people.data ?? []) names.set(String(p.id), `${p.first_name ?? ""} ${p.last_name ?? ""}`.trim());
    }
    const crew = (data ?? []).map((r) => ({
      name: names.get(String(r.personnel_id)) ?? null, position: r.role_label ?? null,
      shift: r.shift_choice ?? null, report_date: r.report_date ?? null, pending_onboarding: r.status === "pending",
    }));
    const count = (s: string | null) => crew.filter((c) => c.shift === s).length;
    const summary = { total: crew.length, day: count("day"), night: count("night"), shift_not_set: count(null) };
    return { content: [{ type: "text", text: JSON.stringify({ summary, crew }) }], structuredContent: { summary, crew } };
  },
});
