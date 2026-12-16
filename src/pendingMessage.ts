import { useSyncExternalStore } from "react";

export interface Pending {
  summary: string;
  description: string;
}

const EMPTY: Pending = { summary: "", description: "" };
let template: Pending = EMPTY;
const store = new Map<string, Pending>();
const gitTemplates = new Map<string, Pending>();
const listeners = new Set<() => void>();

let strip = false;

export function setStripComments(value: boolean): void {
  strip = value;
}

export function joinMessage(summary: string, description: string): string {
  const text = description.trim() ? `${summary.trim()}\n\n${description.trim()}` : summary.trim();
  return strip
    ? text
        .split("\n")
        .filter((line) => !line.startsWith("#"))
        .join("\n")
        .trim()
    : text;
}

export const getPending = (cwd: string): Pending => store.get(cwd) ?? (template !== EMPTY ? template : gitTemplates.get(cwd) ?? EMPTY);

export function setGitTemplate(cwd: string, text: string | null): void {
  const [summary = "", ...rest] = (text ?? "").replace(/\n+$/, "").split("\n");
  const description = rest.join("\n").replace(/^\n/, "");
  if (summary || description) {
    gitTemplates.set(cwd, { summary, description });
  } else {
    gitTemplates.delete(cwd);
  }
  listeners.forEach((l) => l());
}

export function setTemplate(value: Pending | null): void {
  template = value && (value.summary || value.description) ? value : EMPTY;
  listeners.forEach((l) => l());
}

export function setPending(cwd: string, value: Partial<Pending>): void {
  store.set(cwd, { ...getPending(cwd), ...value });
  listeners.forEach((l) => l());
}

export function resetPending(cwd: string): void {
  store.delete(cwd);
  listeners.forEach((l) => l());
}

export function pendingText(cwd: string): string {
  const { summary, description } = getPending(cwd);
  return joinMessage(summary, description);
}

export function usePending(cwd: string): Pending {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => getPending(cwd),
  );
}
