import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, notSignedIn, failed } from "../supabase";

export default defineTool({
  name: "list_projects",
  title: "List projects",
  description: "List the projects (events) the signed-in user may see, with status, stage, dates and place. No financial data.",
  inputSchema: {
    search: z.string().max(100).optional().describe("Only projects whose name contains this text."),
    include_archived: z.boolean().optional().describe("Include archived projects. Default false."),
    limit: z.number().int().min(1).max(200).optional().describe("Maximum rows. Default 50."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ search, include_archived, limit }, ctx) => {
    if (!ctx.isAuthenticated()) return notSignedIn;
    const supabase = supabaseForUser(ctx);
    let query = supabase
      .from("projects")
      .select("id, name, status, stage, start_date, end_date, city, state, region, archived_at")
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(limit ?? 50);
    if (!include_archived) query = query.is("archived_at", null);
    const term = search?.replace(/[%_\\]/g, "").trim();
    if (term) query = query.ilike("name", `%${term}%`);
    const { data, error } = await query;
    if (error) return failed(error.message);
    const projects = (data ?? []).map((p) => ({
      id: String(p.id), name: String(p.name ?? ""), status: p.status ?? null, stage: p.stage ?? null,
      start_date: p.start_date ?? null, end_date: p.end_date ?? null,
      city: p.city ?? null, state: p.state ?? null, region: p.region ?? null, archived: Boolean(p.archived_at),
    }));
    return { content: [{ type: "text", text: JSON.stringify(projects) }], structuredContent: { projects } };
  },
});
