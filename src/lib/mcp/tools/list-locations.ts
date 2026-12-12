import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, notSignedIn, failed } from "../supabase";

export default defineTool({
  name: "list_locations",
  title: "List project locations",
  description: "List the sites of one project the signed-in user may see: name, number, status, city/state, dates, shift times and timezone. No street address, contacts or rates.",
  inputSchema: {
    project_id: z.string().uuid().describe("Project id from list_projects."),
    include_closed: z.boolean().optional().describe("Include closed sites. Default false."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ project_id, include_closed }, ctx) => {
    if (!ctx.isAuthenticated()) return notSignedIn;
    const supabase = supabaseForUser(ctx);
    let query = supabase
      .from("project_locations")
      .select("id, name, project_number, status, city, state, mobe_date, demobe_date, day_shift_start, day_shift_end, night_shift_start, night_shift_end, timezone")
      .eq("project_id", project_id)
      .order("sort_order", { ascending: true })
      .limit(200);
    if (!include_closed) query = query.neq("status", "closed");
    const { data, error } = await query;
    if (error) return failed(error.message);
    const locations = (data ?? []).map((l) => ({
      id: String(l.id), name: String(l.name ?? ""), project_number: l.project_number ?? null, status: l.status ?? null,
      city: l.city ?? null, state: l.state ?? null, start_date: l.mobe_date ?? null, end_date: l.demobe_date ?? null,
      day_shift_start: l.day_shift_start ?? null, day_shift_end: l.day_shift_end ?? null,
      night_shift_start: l.night_shift_start ?? null, night_shift_end: l.night_shift_end ?? null, timezone: l.timezone ?? null,
    }));
    return { content: [{ type: "text", text: JSON.stringify(locations) }], structuredContent: { locations } };
  },
});
