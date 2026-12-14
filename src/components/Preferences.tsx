import { ReactNode, useState } from "react";
import { ExternalEditor } from "../api";
import { AUTO_FETCH_MAX, CommitDefaults, MAX_COMMITS_MIN, RepoPrefs, Settings, SubmoduleAutoUpdate, TERMINAL_FONT_SIZE, TERMINAL_LINE_HEIGHT, TerminalCursor } from "../RepoView";

const NO_EDITOR = "<None>";
const CUSTOM_EDITOR = "<Custom>";
const CURSORS: TerminalCursor[] = ["block", "underline", "bar"];
const AUTO_UPDATE_LABELS: Record<SubmoduleAutoUpdate, string> = { default: "Use global setting", enabled: "Enabled", disabled: "Disabled" };

export type PrefsPage = "general" | "tools" | "ui" | "editor" | "terminal" | "commit";

const PAGES: { id: PrefsPage; label: string }[] = [
  { id: "general", label: "General" },
  { id: "tools", label: "External Tools" },
  { id: "ui", label: "UI Customization" },
  { id: "editor", label: "Editor" },
  { id: "terminal", label: "In-App Terminal" },
];

interface Props {
  start: PrefsPage;
  settings: Settings;
  setSettings(patch: Partial<Settings>): void;
  editors: ExternalEditor[];
  repoName: string | null;
  repoPrefs: RepoPrefs | null;
  setRepoPrefs(prefs: Partial<RepoPrefs>): void;
  onExit(): void;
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

function Check({ label, checked, onChange, help, text }: { label: string; checked: boolean; onChange(v: boolean): void; help?: string; text?: string }) {
  return (
    <Row label={label} help={help}>
      <label className="prefs-check">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        {text && <span>{text}</span>}
      </label>
    </Row>
  );
}

function NumberRow({ label, help, value, valid, onCommit }: { label: string; help?: string; value: number; valid(n: number): boolean; onCommit(n: number): void }) {
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? String(value);
  const n = Number(shown.trim());
  const bad = shown.trim() === "" || !valid(n);
  return (
    <Row label={label} help={help}>
      <input
        className={`prefs-input${bad ? " invalid" : ""}`}
        value={shown}
        onChange={(e) => {
          setText(e.target.value);
          const next = Number(e.target.value.trim());
          if (e.target.value.trim() !== "" && valid(next)) {
            onCommit(next);
          }
        }}
        onBlur={() => setText(null)}
      />
    </Row>
  );
}

export function Preferences(props: Props) {
  const { settings: s, setSettings: set, repoPrefs } = props;
  const [page, setPage] = useState<PrefsPage>(props.start);
  const editorLabel = s.externalEditor === "custom" ? CUSTOM_EDITOR : props.editors.find((e) => e.id === s.externalEditor)?.label ?? NO_EDITOR;
  const commit: CommitDefaults = repoPrefs?.commitDefaults ?? { push: false, skipHooks: false };
  const auto = repoPrefs?.autoUpdateSubmodules ?? "default";
  const body: Record<PrefsPage, ReactNode> = {
    general: (
      <>
        <NumberRow
          label="Auto-Fetch Interval"
          help="In minutes, between 0 and 60 (0 disables auto-fetch). Fetches all visible remotes."
          value={s.autoFetch}
          valid={(n) => Number.isInteger(n) && n >= 0 && n <= AUTO_FETCH_MAX}
          onCommit={(n) => set({ autoFetch: n })}
        />
        <Check label="Auto-Prune" checked={s.autoPrune} onChange={(v) => set({ autoPrune: v })} />
        <Check label="Keep submodules up to date" text="Automatically update all submodules after performing a Git action" checked={s.autoUpdateSubmodules} onChange={(v) => set({ autoUpdateSubmodules: v })} />
        <Row label="Default Branch Name" help="Sets the default branch name when initializing new repositories.">
          <input className="prefs-input" placeholder="main" value={s.defaultBranch} onChange={(e) => set({ defaultBranch: e.target.value.trim() === "main" ? "" : e.target.value })} />
        </Row>
        <NumberRow
          label="Initial Commits in Graph"
          help={`Minimum ${MAX_COMMITS_MIN}. If commit lazy loading is enabled, GitNeat loads additional commits if you reach the earliest commit in the graph. Increasing this value may adversely affect performance.`}
          value={s.maxCommits}
          valid={(n) => Number.isInteger(n) && n >= MAX_COMMITS_MIN}
          onCommit={(n) => set({ maxCommits: n })}
        />
        <Check label="Lazy Load Commits in Graph" checked={s.lazyLoad} onChange={(v) => set({ lazyLoad: v })} />
        <Check label="Remember tabs" checked={s.rememberTabs} onChange={(v) => set({ rememberTabs: v })} />
      </>
    ),
    tools: (
      <>
        <h4 className="prefs-heading">Editor</h4>
        <Row label="External Editor">
          <select
            className="prefs-input"
            value={editorLabel}
            onChange={(e) => {
              const label = e.target.value;
              set({ externalEditor: label === CUSTOM_EDITOR ? "custom" : props.editors.find((x) => x.label === label)?.id ?? "" });
            }}
          >
            {[NO_EDITOR, ...props.editors.map((e) => e.label), CUSTOM_EDITOR].map((label) => (
              <option key={label}>{label}</option>
            ))}
          </select>
        </Row>
        {s.externalEditor === "custom" && (
          <Row label="Editor Executable" help={`Path to the editor executable. Used when External Editor is ${CUSTOM_EDITOR}.`}>
            <input className="prefs-input" value={s.externalEditorPath} onChange={(e) => set({ externalEditorPath: e.target.value })} />
          </Row>
        )}
      </>
    ),
    ui: (
      <>
        <Check label="Show toolbar icon labels" checked={s.toolbarLabels} onChange={(v) => set({ toolbarLabels: v })} />
      </>
    ),
    editor: (
      <>
        <Check label="Syntax Highlighting" checked={s.syntaxHighlighting} onChange={(v) => set({ syntaxHighlighting: v })} />
      </>
    ),
    terminal: (
      <>
        <Check label="Use In-App Terminal" text="Open Repo in Terminal shows the terminal panel instead of an external terminal." checked={s.inAppTerminal} onChange={(v) => set({ inAppTerminal: v })} />
        <Row label="Font" help="Changes to this setting will only apply to new tabs or after restarting GitNeat">
          <input className="prefs-input" placeholder="Default" value={s.terminalFont} onChange={(e) => set({ terminalFont: e.target.value })} />
        </Row>
        <NumberRow
          label="Font Size"
          help={`From ${TERMINAL_FONT_SIZE.min} to ${TERMINAL_FONT_SIZE.max}.`}
          value={s.terminalFontSize}
          valid={(n) => Number.isInteger(n) && n >= TERMINAL_FONT_SIZE.min && n <= TERMINAL_FONT_SIZE.max}
          onCommit={(n) => set({ terminalFontSize: n })}
        />
        <NumberRow
          label="Line Height"
          help={`From ${TERMINAL_LINE_HEIGHT.min} to ${TERMINAL_LINE_HEIGHT.max}.`}
          value={s.terminalLineHeight}
          valid={(n) => n >= TERMINAL_LINE_HEIGHT.min && n <= TERMINAL_LINE_HEIGHT.max}
          onCommit={(n) => set({ terminalLineHeight: n })}
        />
        <Row label="Cursor Style">
          <select className="prefs-input" value={s.terminalCursor} onChange={(e) => set({ terminalCursor: e.target.value as TerminalCursor })}>
            {CURSORS.map((c) => (
              <option key={c} value={c}>
                {c.replace(/^./, (x) => x.toUpperCase())}
              </option>
            ))}
          </select>
        </Row>
      </>
    ),
    commit: (
      <>
        <Check label="Push after each commit" checked={commit.push} onChange={(v) => props.setRepoPrefs({ commitDefaults: { ...commit, push: v } })} />
        <Check label="Skip git hooks by default when committing" checked={commit.skipHooks} onChange={(v) => props.setRepoPrefs({ commitDefaults: { ...commit, skipHooks: v } })} />
        <h4 className="prefs-heading">Submodules</h4>
        <Row label="Keep submodules up to date">
          <select className="prefs-input" value={auto} onChange={(e) => props.setRepoPrefs({ autoUpdateSubmodules: e.target.value as SubmoduleAutoUpdate })}>
            {(Object.keys(AUTO_UPDATE_LABELS) as SubmoduleAutoUpdate[]).map((k) => (
              <option key={k} value={k}>
                {AUTO_UPDATE_LABELS[k]}
              </option>
            ))}
          </select>
        </Row>
      </>
    ),
  };
  const title = page === "commit" ? "Commit" : PAGES.find((p) => p.id === page)?.label;
  return (
    <div className="prefs">
      <nav className="prefs-nav">
        <button className="prefs-exit" onClick={props.onExit}>
          <span>{"←"}</span> Exit Preferences
        </button>
        <div className="prefs-section">Preferences</div>
        {PAGES.map((p) => (
          <button key={p.id} className={`prefs-item${page === p.id ? " active" : ""}`} onClick={() => setPage(p.id)}>
            {p.label}
          </button>
        ))}
        {props.repoName && repoPrefs && (
          <>
            <div className="prefs-section repo">Repo-Specific Preferences</div>
            <div className="prefs-repo">Repo: {props.repoName}</div>
            <button className={`prefs-item${page === "commit" ? " active" : ""}`} onClick={() => setPage("commit")}>
              Commit
            </button>
          </>
        )}
      </nav>
      <div className="prefs-main">
        <h3 className="prefs-title">{title}</h3>
        {body[page]}
      </div>
    </div>
  );
}
