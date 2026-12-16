import { gitneat } from "./api";

export const GITFLOW_KEYS = [
  "gitflow.branch.master",
  "gitflow.branch.develop",
  "gitflow.prefix.feature",
  "gitflow.prefix.release",
  "gitflow.prefix.hotfix",
  "gitflow.prefix.versiontag",
] as const;

export type GitflowConfig = Record<(typeof GITFLOW_KEYS)[number], string>;

export const GITFLOW_DEFAULTS: GitflowConfig = {
  "gitflow.branch.master": "main",
  "gitflow.branch.develop": "develop",
  "gitflow.prefix.feature": "feature/",
  "gitflow.prefix.release": "release/",
  "gitflow.prefix.hotfix": "hotfix/",
  "gitflow.prefix.versiontag": "",
};

export async function loadGitflow(cwd: string): Promise<GitflowConfig | null> {
  const got = (await gitneat().action(cwd, "getConfig", { keys: [...GITFLOW_KEYS] })) as Record<string, string | null>;
  const initialized = GITFLOW_KEYS.filter((k) => k !== "gitflow.prefix.versiontag").every((k) => got[k]);
  if (!initialized) {
    return null;
  }
  const config = { ...GITFLOW_DEFAULTS };
  for (const key of GITFLOW_KEYS) {
    config[key] = got[key] ?? "";
  }
  return config;
}
