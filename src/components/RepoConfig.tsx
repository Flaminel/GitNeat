import { ReactNode, useEffect, useState } from "react";
import { gitneat } from "../api";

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

const GITFLOW_FIELDS: { key: (typeof GITFLOW_KEYS)[number]; label: string; header?: string }[] = [
  { key: "gitflow.branch.master", label: "Main/Master", header: "Branches" },
  { key: "gitflow.branch.develop", label: "Develop" },
  { key: "gitflow.prefix.feature", label: "Feature", header: "Prefixes" },
  { key: "gitflow.prefix.release", label: "Release" },
  { key: "gitflow.prefix.hotfix", label: "Hotfix" },
  { key: "gitflow.prefix.versiontag", label: "Version Tag" },
];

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

function Row({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
  return (
    <div className="prefs-row">
      <label className="prefs-label">{label}</label>
      <div className="prefs-control">
        {children}
        {help && <div className="prefs-help">{help}</div>}
      </div>
    </div>
  );
}

export function GitflowPage({ cwd }: { cwd: string }) {
  const [saved, setSaved] = useState<GitflowConfig | null>(null);
  const [form, setForm] = useState<GitflowConfig>(GITFLOW_DEFAULTS);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    loadGitflow(cwd).then((config) => {
      if (live) {
        setSaved(config);
        setForm(config ?? GITFLOW_DEFAULTS);
        setLoaded(true);
      }
    });
    return () => {
      live = false;
    };
  }, [cwd]);
  if (!loaded) {
    return null;
  }
  const missing = (key: (typeof GITFLOW_KEYS)[number]) => key !== "gitflow.prefix.versiontag" && form[key].trim() === "";
  const changed = saved === null || GITFLOW_KEYS.some((k) => form[k] !== saved[k]);
  const disabled = GITFLOW_KEYS.some(missing) || !changed;
  const submit = async () => {
    setError("");
    try {
      await gitneat().action(cwd, "gitflowInit", { values: form });
      setSaved(form);
    } catch (e) {
      setError(String((e as Error).message ?? e));
    }
  };
  return (
    <>
      {GITFLOW_FIELDS.map((f) => (
        <div key={f.key}>
          {f.header && <h4 className="prefs-heading">{f.header}</h4>}
          <Row label={f.label}>
            <input className={`prefs-input${missing(f.key) ? " invalid" : ""}`} value={form[f.key]} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
          </Row>
        </div>
      ))}
      {saved && changed && <div className="prefs-warn">Changing these prefixes will cause any existing branches with different prefixes to be ignored by Gitflow.</div>}
      {error && <div className="prefs-warn">{error}</div>}
      <Row label="">
        <button className="primary" disabled={disabled} onClick={submit}>
          {saved ? "Update Gitflow Config" : "Initialize Gitflow"}
        </button>
      </Row>
    </>
  );
}

export function HooksPage({ cwd, skipHooks, setSkipHooks }: { cwd: string; skipHooks: boolean; setSkipHooks(v: boolean): void }) {
  const [dir, setDir] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    gitneat()
      .action(cwd, "getConfig", { keys: ["core.hooksPath"] })
      .then((got) => {
        if (live) {
          setDir(((got as Record<string, string | null>)["core.hooksPath"] ?? "") as string);
        }
      });
    return () => {
      live = false;
    };
  }, [cwd]);
  const save = (value: string) => {
    setDir(value);
    gitneat().action(cwd, "setConfig", { values: { "core.hooksPath": value } });
  };
  if (dir === null) {
    return null;
  }
  return (
    <>
      <div className="prefs-help">Git hooks are shell scripts that execute after an event such as a commit or push.</div>
      <Row label="Git Hooks directory" help="The directory that Git hooks will use for this repository and its linked worktrees.">
        <span className="field-row">
          <input className="prefs-input" value={dir} onChange={(e) => setDir(e.target.value)} onBlur={(e) => save(e.target.value)} />
          <button
            onClick={async () => {
              const picked = await gitneat().pickDirectory();
              if (picked) {
                save(picked);
              }
            }}
          >
            Browse
          </button>
        </span>
      </Row>
      <Row label="Skip git hooks by default when committing">
        <label className="prefs-check">
          <input type="checkbox" checked={skipHooks} onChange={(e) => setSkipHooks(e.target.checked)} />
        </label>
      </Row>
    </>
  );
}
