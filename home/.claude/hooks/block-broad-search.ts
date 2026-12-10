import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, resolve as resolvePath } from "node:path";

// Fewer searches, fewer macOS prompts: https://github.com/anthropics/claude-code/issues/113404
const HOME = homedir();
const BROAD = new Set([
  "/",
  "/Users",
  HOME,
  ...[
    "Library",
    "Library/Application Support",
    "Library/Mobile Documents",
    "Library/CloudStorage",
    "Library/Containers",
    "Library/Group Containers",
    "Music",
    "Pictures",
    "Movies",
  ].map((dir) => `${HOME}/${dir}`),
]);

function resolve(path: string, cwd: string): string {
  const expanded = path
    .replace(/\$\{HOME\}|\$HOME\b/g, () => HOME)
    .replace(/^~(?=\/|$)/, () => HOME);
  return resolvePath(cwd, expanded);
}

type Token = { value: string; operator: boolean };

function tokenize(line: string): Token[] {
  const pattern = /([;&|<>]+)|((?:[^\s;&|<>'"\\]|\\.|'[^']*'|"(?:\\.|[^"\\])*")+)|\S/g;
  return [...line.matchAll(pattern)].map(([raw, operator, word]) => ({
    operator: operator !== undefined,
    value: word === undefined
      ? raw
      : word.replace(
          /\\(.)|'([^']*)'|"((?:\\.|[^"\\])*)"/g,
          (_, escaped, single, double) => escaped ?? single ?? double.replace(/\\(["\\$`])/g, "$1"),
        ),
  }));
}

function searchRoots(argv: string[], piped: boolean): string[] {
  const [command, ...args] = argv;
  const name = basename(command);
  const flags = args.filter((arg) => arg.startsWith("-"));
  const plain = args.filter((arg) => !arg.startsWith("-"));
  const short = flags.filter((flag) => !flag.startsWith("--")).join("");
  const orCwd = (paths: string[]) => (paths.length ? paths : ["."]);

  if (name === "find") {
    if (args.some((arg, i) => arg === "-maxdepth" && ["0", "1"].includes(args[i + 1]))) return [];
    const paths = args.filter((arg) => !["-H", "-L", "-P"].includes(arg));
    const end = paths.findIndex((arg) => /^[-(!]/.test(arg));
    return orCwd(end === -1 ? paths : paths.slice(0, end));
  }
  if (name === "du" || name === "tree") return orCwd(plain);
  if (name === "ls") return short.includes("R") ? orCwd(plain) : [];
  if (["grep", "egrep", "fgrep", "ggrep"].includes(name)) {
    if (!/[rR]/.test(short) && !flags.includes("--recursive")) return [];
  } else if (!["rg", "fd", "ugrep", "ag"].includes(name)) {
    return [];
  }
  const paths = /[ef]/.test(short) || flags.includes("--files") ? plain : plain.slice(1);
  return paths.length || piped ? paths : ["."];
}

function bashRoots(command: string, cwd: string): string[] {
  const roots: string[] = [];
  for (const line of command.replaceAll("\\\n", " ").split("\n")) {
    let argv: string[] = [];
    let piped = false;
    for (const { value, operator } of [...tokenize(line), { value: ";", operator: true }]) {
      if (!operator) {
        argv.push(value);
        continue;
      }
      while (argv.length && /^(\w+=.*|sudo|time|command|nice|then|do)$/.test(argv[0])) argv.shift();
      if (/[<>]/.test(value) && /^\d+$/.test(argv.at(-1) ?? "")) argv.pop();
      if (argv[0] === "cd") cwd = resolve(argv[1] ?? "~", cwd);
      else if (argv.length) roots.push(...searchRoots(argv, piped).map((root) => resolve(root, cwd)));
      argv = [];
      piped = value === "|";
    }
  }
  return roots;
}

const { tool_name, tool_input = {}, cwd = process.cwd() } = JSON.parse(readFileSync(0, "utf8"));

function toolRoots(): string[] {
  if (tool_name === "Bash") return bashRoots(tool_input.command ?? "", cwd);
  const pattern: string = tool_name === "Glob" ? (tool_input.pattern ?? "") : "";
  if (/^[/~]/.test(pattern)) return [resolve(pattern.split(/[*?[{]/)[0], cwd)];
  return [resolve(tool_input.path ?? ".", cwd)];
}

const hit = toolRoots().find((root) => BROAD.has(root));
if (hit) {
  console.log(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: `Searching ${hit} sets off macOS privacy prompts. Search a specific subfolder instead, such as ~/projects or ~/.claude.`,
      },
    }),
  );
}
