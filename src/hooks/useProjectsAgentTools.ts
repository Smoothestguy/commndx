import { useRef } from "react";
import { useWebMCP } from "use-webmcp-tool";

type Row = { id: string; name: string; status?: string | null; stage?: string | null };

/** Browser-assistant tools for the Projects list: read what is shown, and type into the search box. */
export function useProjectsAgentTools(visible: Row[], loading: boolean, setSearch: (value: string) => void) {
  const state = useRef({ visible, loading, setSearch });
  state.current = { visible, loading, setSearch };

  useWebMCP({
    name: "list_visible_projects",
    description: "Read the projects currently shown in the Projects list (after the active tab, search and filters). Returns id, name, status and stage.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    async execute() {
      const { visible, loading } = state.current;
      if (loading) return "Projects are still loading; try again.";
      if (!visible.length) return "No projects match the current view.";
      return visible.slice(0, 100).map((p) => `${p.id} · ${p.name} · ${p.status ?? "-"} · ${p.stage ?? "-"}`).join("\n")
        + (visible.length > 100 ? `\n…and ${visible.length - 100} more` : "");
    },
  });

  useWebMCP({
    name: "search_projects",
    description: "Set the Projects list search box, filtering by project or customer name. Pass an empty string to clear it. Changes only the view.",
    inputSchema: {
      type: "object",
      properties: { text: { type: "string", description: "Search text, up to 100 characters. Empty clears the search." } },
      required: ["text"],
      additionalProperties: false,
    },
    async execute(args: { text?: unknown }) {
      const text = args?.text;
      if (typeof text !== "string" || text.length > 100) throw new Error("text must be a string of at most 100 characters.");
      state.current.setSearch(text);
      return text ? `Search set to "${text}".` : "Search cleared.";
    },
  });
}
