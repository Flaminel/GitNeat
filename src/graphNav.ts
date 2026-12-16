import type { Commit } from "./repo";

export function topologicalStep(commits: Pick<Commit, "sha" | "parents">[], sha: string | null, toParent: boolean) {
  const i = commits.findIndex((c) => c.sha === sha);
  if (i < 0) {
    return undefined;
  }
  if (toParent) {
    return commits.find((c) => c.sha === commits[i].parents[0]);
  }
  return commits.find((c) => c.parents[0] === sha) ?? commits.find((c) => c.parents.includes(sha as string));
}
