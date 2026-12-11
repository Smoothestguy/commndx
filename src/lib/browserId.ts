// A random id this browser keeps. It identifies nothing by itself; the server uses it only to count contact
// checks per device (attempt limits), next to the network address.
const KEY = "frg-browser-id";
export function browserId(): string | undefined {
  try {
    let id = localStorage.getItem(KEY) || "";
    if (!/^[A-Za-z0-9_-]{16,100}$/.test(id)) {
      const b = new Uint8Array(18); crypto.getRandomValues(b);
      id = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch { return undefined; }
}
