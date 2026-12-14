export const REGISTERED_LANGUAGE_IDS = [
  ["javascript", "JavaScript"],
  ["typescript", "TypeScript"],
  ["php", "PHP"],
  ["python", "Python"],
  ["rust", "Rust"],
  ["sql", "SQL"],
  ["bash", "Bash"],
  ["json", "JSON"],
  ["css", "CSS"],
  ["xml", "HTML / XML"],
  ["c", "C"],
  ["cpp", "C++"],
  ["java", "Java"],
  ["go", "Go"],
  ["markdown", "Markdown"],
] as const;

export type CodeLanguageId = (typeof REGISTERED_LANGUAGE_IDS)[number][0];

export const CODE_LANGUAGE_OPTIONS: Array<{ id: string; label: string }> = [
  { id: "", label: "Plain text" },
  ...REGISTERED_LANGUAGE_IDS.map(([id, label]) => ({ id, label })),
];

const LANGUAGE_ALIASES: Record<string, CodeLanguageId> = {
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  javascript: "javascript",
  ts: "typescript",
  tsx: "typescript",
  mts: "typescript",
  typescript: "typescript",
  php: "php",
  py: "python",
  python: "python",
  python3: "python",
  rs: "rust",
  rust: "rust",
  sql: "sql",
  sqlite: "sql",
  postgres: "sql",
  mysql: "sql",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  bash: "bash",
  pwsh: "bash",
  json: "json",
  css: "css",
  scss: "css",
  html: "xml",
  htm: "xml",
  xml: "xml",
  svg: "xml",
  c: "c",
  cpp: "cpp",
  "c++": "cpp",
  cxx: "cpp",
  cc: "cpp",
  java: "java",
  go: "go",
  golang: "go",
  md: "markdown",
  markdown: "markdown",
};

export function normalizeCodeLanguage(raw: string): CodeLanguageId | "" {
  return LANGUAGE_ALIASES[raw.trim().toLowerCase()] ?? "";
}
