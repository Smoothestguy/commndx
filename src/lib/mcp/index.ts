import { auth, defineMcp } from "@lovable.dev/mcp-js";
import listProjectsTool from "./tools/list-projects";
import listLocationsTool from "./tools/list-locations";
import listSiteCrewTool from "./tools/list-site-crew";

// Vite inlines the stable ref; the published SUPABASE_URL may be a proxy.
const projectRef = import.meta.env['VITE_SUPABASE_PROJECT_ID'] ?? "project-ref-unset";

export default defineMcp({
  name: "commandx-personnel-management",
  title: "CommandX Personnel Management",
  version: "0.1.0",
  instructions: "Read-only tools for CommandX Personnel Management. Start with `list_projects`, then `list_locations` for a project's sites and `list_site_crew` for a site's roster. Everything is limited to what the signed-in user may see in the app; no pay, rates or contact details are returned.",
  auth: auth.oauth.issuer({
    issuer: `https://${projectRef}.supabase.co/auth/v1`,
    acceptedAudiences: "authenticated",
  }),
  tools: [listProjectsTool, listLocationsTool, listSiteCrewTool],
});
