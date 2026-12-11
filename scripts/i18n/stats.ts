import { extract, screenFiles } from "./files";
const files = screenFiles(); const { exact, patterns } = extract(files);
console.log(files.length, "files;", exact.size, "strings;", patterns.size, "patterns;", [...exact].reduce((n, s) => n + s.length, 0), "chars");
console.log(files.join("\n"));
console.log("--- sample"); console.log([...exact].filter((_, i) => i % 60 === 0).join("\n")); console.log([...patterns].slice(0, 15).join("\n"));
