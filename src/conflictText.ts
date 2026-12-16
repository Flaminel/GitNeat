import { isConflicted, StatusEntry } from "./repo";

export function wipBannerText(status: StatusEntry[]): { text: string; button: string } {
  const conflicts = status.filter(isConflicted).length;
  const n = conflicts > 0 ? conflicts : status.length;
  const noun = conflicts > 0 ? "conflict" : "change";
  return {
    text: `${n} file ${noun}${n === 1 ? "" : "s"} in working directory`,
    button: conflicts > 0 ? (n === 1 ? "View Conflict" : "View Conflicts") : "View Changes",
  };
}

export function graphConflictText(status: StatusEntry[], branch: string): string | null {
  const n = status.filter(isConflicted).length;
  if (n === 0) {
    return null;
  }
  return n === 1
    ? `A file conflict was found when attempting to merge into ${branch}`
    : `${n} file conflicts were found when attempting to merge into ${branch}`;
}
