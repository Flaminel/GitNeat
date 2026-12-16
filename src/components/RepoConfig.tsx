import { ReactNode, useEffect, useState } from "react";
import { gitneat } from "../api";
import { useUi } from "../ui";
import { GITFLOW_DEFAULTS, GITFLOW_KEYS, GitflowConfig, loadGitflow } from "../gitflow";

const GITFLOW_FIELDS: { key: (typeof GITFLOW_KEYS)[number]; label: string; header?: string }[] = [
  { key: "gitflow.branch.master", label: "Main/Master", header: "Branches" },
  { key: "gitflow.branch.develop", label: "Develop" },
  { key: "gitflow.prefix.feature", label: "Feature", header: "Prefixes" },
  { key: "gitflow.prefix.release", label: "Release" },
  { key: "gitflow.prefix.hotfix", label: "Hotfix" },
  { key: "gitflow.prefix.versiontag", label: "Version Tag" },
];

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
  const ui = useUi();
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
      ui.toast("Gitflow has been initialized", "success");
    } catch (e) {
      setError(String((e as Error).message ?? e));
      ui.toast(String((e as Error).message ?? e), "error", "Failed initializing Gitflow");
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

const SIGNING_KEYS = ["gpg.format", "gpg.program", "user.signingkey", "commit.gpgsign", "tag.gpgsign"];

export function SigningPage({ cwd }: { cwd: string }) {
  const [values, setValues] = useState<Record<string, string | null> | null>(null);
  useEffect(() => {
    let live = true;
    gitneat()
      .action(cwd, "getConfig", { keys: SIGNING_KEYS })
      .then((got) => live && setValues(got as Record<string, string | null>));
    return () => {
      live = false;
    };
  }, [cwd]);
  if (!values) {
    return null;
  }
  const write = (key: string, value: string) => {
    setValues({ ...values, [key]: value });
    gitneat().action(cwd, "setConfig", { values: { [key]: value } });
  };
  const text = (key: string) => values[key] ?? "";
  const format = text("gpg.format") === "ssh" ? "ssh" : "openpgp";
  const input = (key: string) => <input className="prefs-input" value={text(key)} onChange={(e) => setValues({ ...values, [key]: e.target.value })} onBlur={(e) => write(key, e.target.value)} />;
  return (
    <>
      <Row label="GPG Format">
        <label className="prefs-check">
          <input type="radio" checked={format === "openpgp"} onChange={() => write("gpg.format", "openpgp")} />
          <span>OPENPGP</span>
        </label>
        <label className="prefs-check">
          <input type="radio" checked={format === "ssh"} onChange={() => write("gpg.format", "ssh")} />
          <span>SSH</span>
        </label>
      </Row>
      <Row label="GPG Program" help='This is usually "gpg" or "gpg2" depending on the version you are using. You can also browse for the path directly.'>
        <span className="field-row">
          {input("gpg.program")}
          <button
            onClick={async () => {
              const picked = await gitneat().pickFile();
              if (picked) {
                write("gpg.program", picked);
              }
            }}
          >
            Browse
          </button>
        </span>
      </Row>
      <Row label="Signing Key">{input("user.signingkey")}</Row>
      <Row label="Sign Commits by Default">
        <label className="prefs-check">
          <input type="checkbox" checked={text("commit.gpgsign") === "true"} onChange={(e) => write("commit.gpgsign", e.target.checked ? "true" : "")} />
        </label>
      </Row>
      <Row label="Sign Tags by Default">
        <label className="prefs-check">
          <input type="checkbox" checked={text("tag.gpgsign") === "true"} onChange={(e) => write("tag.gpgsign", e.target.checked ? "true" : "")} />
        </label>
      </Row>
    </>
  );
}

export function LfsPage({ cwd, repoName }: { cwd: string; repoName: string }) {
  const [ready, setReady] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    gitneat()
      .action(cwd, "getConfig", { keys: ["filter.lfs.clean"] })
      .then((got) => live && setReady(Boolean((got as Record<string, string | null>)["filter.lfs.clean"])));
    return () => {
      live = false;
    };
  }, [cwd]);
  if (ready === null) {
    return null;
  }
  return (
    <>
      <h4 className="prefs-heading">Initialize LFS</h4>
      <div className="prefs-help">{ready ? `LFS has been initialized on ${repoName}` : `LFS has not been initialized on ${repoName}`}</div>
      {error && <div className="prefs-warn">{error}</div>}
      {!ready && (
        <button
          className="primary"
          onClick={async () => {
            setError("");
            try {
              await gitneat().action(cwd, "lfsInit", {});
              setReady(true);
            } catch (e) {
              setError(String((e as Error).message ?? e));
            }
          }}
        >
          Initialize LFS on This Repo
        </button>
      )}
    </>
  );
}
