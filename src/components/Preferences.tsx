import { DATE_LOCALES } from "../dateLocales";

const localeSample = (code: string): string => {
  try {
    return new Intl.DateTimeFormat(code, { dateStyle: "long" }).format(new Date());
  } catch {
    return "";
  }
};
import { ReactNode, useEffect, useState } from "react";
import { ExternalEditor, gitneat } from "../api";
import { useStored } from "../ui";
import { GitflowPage, HooksPage, LfsPage, SigningPage } from "./RepoConfig";
import { AUTO_FETCH_MAX, CommitDefaults, MAX_COMMITS_MIN, RepoPrefs, Settings, SubmoduleAutoUpdate, TERMINAL_FONT_SIZE, TERMINAL_LINE_HEIGHT, TerminalCursor } from "../RepoView";

const NO_EDITOR = "<None>";
const CUSTOM_EDITOR = "<Custom>";
const CURSORS: TerminalCursor[] = ["block", "underline", "bar"];
const AUTO_UPDATE_LABELS: Record<SubmoduleAutoUpdate, string> = { default: "Use global setting", enabled: "Enabled", disabled: "Disabled" };

export type PrefsPage = "general" | "tools" | "ui" | "editor" | "terminal" | "commit" | "encoding" | "gitflow" | "hooks" | "signing" | "lfs";

const PAGE_ICONS: Record<PrefsPage, ReactNode> = {
  general: <path d="M8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z M8 1.5v2 M8 12.5v2 M1.5 8h2 M12.5 8h2 M3.4 3.4l1.4 1.4 M11.2 11.2l1.4 1.4 M3.4 12.6l1.4-1.4 M11.2 4.8l1.4-1.4" />,
  tools: <path d="M2.5 13.5l6-6 M10 2.5a3 3 0 0 0 0 4.5l.5.5a3 3 0 0 0 3-3l-1.5 1.5-1.5-.5-.5-1.5 1.5-1.5a3 3 0 0 0-1.5-.5z M3 3l3 3 M13 13l-2-2" />,
  ui: <path d="M13.5 2.5c-3 1-6 4-7 7l1.5 1.5c3-1 6-4 5.5-8.5z M6 10c-2 0-2.5 2-3.5 3.5 2 0 4-.5 4-2.5z" />,
  editor: <path d="M5.5 4.5l-3.5 3.5 3.5 3.5 M10.5 4.5l3.5 3.5-3.5 3.5 M9 3l-2 10" />,
  terminal: <path d="M2.5 4.5l4 3.5-4 3.5 M8 12h5.5" />,
  commit: <path d="M3.5 2.5h6l3 3v8h-9z M6 8.5h4 M6 11h4" />,
  encoding: <path d="M3 3h10 M8 3v10 M5.5 13h5" />,
  gitflow: <path d="M2.5 5.5h9 M9 3l2.5 2.5L9 8 M13.5 10.5h-9 M7 8l-2.5 2.5L7 13" />,
  hooks: <path d="M5 3.5c-2 1-2 4 0 5s2 4 0 5 M11 3.5c2 1 2 4 0 5s-2 4 0 5" />,
  signing: <path d="M3 13.5h4 M9.5 3l3.5 3.5-6 6L3 13.5l.5-4z" />,
  lfs: <path d="M3.5 2.5h6l3 3v8h-9z M9 2.5v3.5h3.5" />,
};

const PAGES: { id: PrefsPage; label: string }[] = [
  { id: "general", label: "General" },
  { id: "tools", label: "External Tools" },
  { id: "ui", label: "UI Customization" },
  { id: "signing", label: "Commit Signing" },
  { id: "editor", label: "Editor" },
  { id: "terminal", label: "In-App Terminal" },
];

interface Props {
  start: PrefsPage;
  settings: Settings;
  setSettings(patch: Partial<Settings>): void;
  editors: ExternalEditor[];
  repoName: string | null;
  repoPath: string | null;
  repoPrefs: RepoPrefs | null;
  setRepoPrefs(prefs: Partial<RepoPrefs>): void;
  onExit(): void;
}

function Warning({ text }: { text: string }) {
  return (
    <div className="prefs-warn">
      <svg viewBox="0 0 16 16" width="12" height="12" fill="currentColor">
        <path d="M8 1.5 15 14H1z M7.2 6h1.6v4H7.2z M7.2 11h1.6v1.6H7.2z" fillRule="evenodd" />
      </svg>
      {text}
    </div>
  );
}

function Row({ label, help, warn, children }: { label: string; help?: string; warn?: string; children: ReactNode }) {
  return (
    <div className="prefs-row">
      <label className="prefs-label">{label}</label>
      <div className="prefs-control">
        {children}
        {help && <div className="prefs-help">{help}</div>}
        {warn && <Warning text={warn} />}
      </div>
    </div>
  );
}

function Check({ label, checked, onChange, help, warn, text }: { label: string; checked: boolean; onChange(v: boolean): void; help?: string; warn?: string; text?: string }) {
  return (
    <Row label={label} help={help} warn={warn}>
      <label className="prefs-check">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        {text && <span>{text}</span>}
      </label>
    </Row>
  );
}

function NumberRow({ label, help, warn, value, valid, onCommit }: { label: string; help?: string; warn?: string; value: number; valid(n: number): boolean; onCommit(n: number): void }) {
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? String(value);
  const n = Number(shown.trim());
  const bad = shown.trim() === "" || !valid(n);
  return (
    <Row label={label} help={help} warn={warn}>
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

function Select({ value, onChange, options }: { value: string; onChange(v: string): void; options: string[][] }) {
  return (
    <select className="prefs-input" value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map(([id, label]) => (
        <option key={id} value={id}>
          {label}
        </option>
      ))}
    </select>
  );
}

const ENCODINGS = ["GUESS ENCODING", "UTF-8", "UTF-8 BOM", "UTF-16LE", "UTF-16BE", "UTF-32LE", "UTF-32BE", "windows-1250", "windows-1251", "windows-1252", "windows-1253", "windows-1254", "windows-1255", "windows-1256", "windows-1257", "windows-1258", "Windows 874", "ISO-8859-1", "ISO-8859-2", "ISO-8859-3", "ISO-8859-4", "ISO-8859-5", "ISO-8859-6", "ISO-8859-7", "ISO-8859-8", "ISO-8859-9", "ISO-8859-10", "ISO-8859-11", "ISO-8859-13", "ISO-8859-14", "ISO-8859-15", "ISO-8859-16", "Mac Roman", "CP437", "CP850", "CP852", "CP865", "CP866", "KOI8-R", "KOI8-U", "KOI8-RU", "KOI8-T", "GBK", "GB18030", "GB2312", "Big5", "Big5-HKSCS", "Shift_JIS", "EUC-JP", "EUC-KR"];

const NOTIFY_POSITIONS = ["Top Left", "Top Right", "Bottom Left", "Bottom Right"];

export function Preferences(props: Props) {
  const mac = gitneat().platform === "darwin";
  const { onExit } = props;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        onExit();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onExit]);
  const [wrap, setWrap] = useStored<boolean>("diff.wordWrap", false);
  const [desc, setDesc] = useStored<string>("graph.description", "always", (v) => v === "always" || v === "hover" || v === "never");
  const [showRef, setShowRef] = useStored<boolean>("col.ref", true);
  const [showGraph, setShowGraph] = useStored<boolean>("col.graph", true);
  const [showMessage, setShowMessage] = useStored<boolean>("col.message", true);
  const [showAuthor, setShowAuthor] = useStored<boolean>("col.author", false);
  const [showDate, setShowDate] = useStored<boolean>("col.date", false);
  const [showSha, setShowSha] = useStored<boolean>("col.sha", false);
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
          warn="If you have many visible remotes, this may impact performance."
          value={s.autoFetch}
          valid={(n) => Number.isInteger(n) && n >= 0 && n <= AUTO_FETCH_MAX}
          onCommit={(n) => set({ autoFetch: n })}
        />
        <Check label="Auto-Prune" checked={s.autoPrune} onChange={(v) => set({ autoPrune: v })} />
        <Check label="Keep submodules up to date" text="Automatically update all submodules after performing a Git action" checked={s.autoUpdateSubmodules} onChange={(v) => set({ autoUpdateSubmodules: v })} />
        <Row label="Default Branch Name" help="Sets the default branch name when initializing new repositories.">
          <input className="prefs-input" placeholder="main" value={s.defaultBranch} onChange={(e) => set({ defaultBranch: e.target.value.trim() === "main" ? "" : e.target.value })} />
        </Row>
        <Check label={'Delete ".orig" files after merging'} checked={s.deleteOrig} onChange={(v) => set({ deleteOrig: v })} />
        <Check label="Show All Commits in Graph" warn="Enabling this option may adversely affect performance." checked={s.showAllCommits} onChange={(v) => set({ showAllCommits: v })} />
        <NumberRow
          label="Initial Commits in Graph"
          help={`Minimum ${MAX_COMMITS_MIN}. If commit lazy loading is enabled, GitNeat loads additional commits if you reach the earliest commit in the graph.`}
          warn="Increasing this value may adversely affect performance."
          value={s.maxCommits}
          valid={(n) => Number.isInteger(n) && n >= MAX_COMMITS_MIN}
          onCommit={(n) => set({ maxCommits: n })}
        />
        <Check label="Lazy Load Commits in Graph" checked={s.lazyLoad} onChange={(v) => set({ lazyLoad: v })} />
        <Check label="Remember tabs" checked={s.rememberTabs} onChange={(v) => set({ rememberTabs: v })} />
        <Check label="Use extended logging in activity log" checked={s.extendedLogging} onChange={(v) => set({ extendedLogging: v })} />
      </>
    ),
    tools: (
      <>
        <h4 className="prefs-heading">Merge Tool</h4>
        <Row label="External Merge Tool">
          <Select value={s.mergeTool} onChange={(v) => set({ mergeTool: v })} options={[["none", "<None>"], ...(mac ? [["filemerge", "FileMerge"]] : []), ["git", "Git Config Default"]]} />
        </Row>
        <h4 className="prefs-heading">Diff Tool</h4>
        <Row label="External Diff Tool">
          <Select value={s.diffTool} onChange={(v) => set({ diffTool: v })} options={[["merge", "<Use Merge Tool>"], ["none", "<None>"], ...(mac ? [["filemerge", "FileMerge"]] : []), ["git", "Git Config Default"]]} />
        </Row>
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
            {[NO_EDITOR, CUSTOM_EDITOR, ...props.editors.map((e) => e.label)].map((label) => (
              <option key={label}>{label}</option>
            ))}
          </select>
        </Row>
        {s.externalEditor === "custom" && (
          <Row label="Editor Executable" help={`Path to the editor executable. Used when External Editor is ${CUSTOM_EDITOR}.`}>
            <input className="prefs-input" value={s.externalEditorPath} onChange={(e) => set({ externalEditorPath: e.target.value })} />
          </Row>
        )}
        <h4 className="prefs-heading">Terminal</h4>
        <Row label="External Terminal">
          <Select value={s.inAppTerminal ? "app" : "system"} onChange={(v) => set({ inAppTerminal: v === "app" })} options={[["system", "System Terminal"], ["app", "GitNeat Integrated Terminal"]]} />
        </Row>
      </>
    ),
    ui: (
      <>
        <Row label="Notification Location">
          <Select value={s.notifyPosition} onChange={(v) => set({ notifyPosition: v })} options={NOTIFY_POSITIONS.map((p) => [p, p])} />
        </Row>
        <Row label="Date/Time Locale">
          <Select value={s.dateLocale} onChange={(v) => set({ dateLocale: v })} options={[["system", "System [system]"], ...DATE_LOCALES.map(([code, name]): [string, string] => [code, `${name} [${code}]: ${localeSample(code)}`])]} />
        </Row>
        <Check label="Show toolbar icon labels" checked={s.toolbarLabels} onChange={(v) => set({ toolbarLabels: v })} />
        <Check label="Show ghost branch/tag when hovering over or selecting a commit" checked={s.ghostPills} onChange={(v) => set({ ghostPills: v })} />
        <Check label="Show branches and tags in graph" checked={showRef} onChange={setShowRef} />
        <Check label="Show commit author in graph" checked={showAuthor} onChange={setShowAuthor} />
        <Check label="Show commit date/time in graph" checked={showDate} onChange={setShowDate} />
        <Check label="Show commit message in graph" checked={showMessage} onChange={setShowMessage} />
        <Row label="Show commit description in graph">
          <Select value={desc} onChange={setDesc} options={[["always", "Always"], ["hover", "On hover"], ["never", "Never"]]} />
        </Row>
        <Check label="Show commit sha in graph" checked={showSha} onChange={setShowSha} />
        <Check label="Show commit tree in graph" checked={showGraph} onChange={setShowGraph} />
      </>
    ),
    editor: (
      <>
        <Row label="Font">
          <input className="prefs-input" placeholder="Menlo (Default)" value={s.editorFont} onChange={(e) => set({ editorFont: e.target.value })} />
        </Row>
        <NumberRow label="Font Size" value={s.editorFontSize} valid={(n) => Number.isInteger(n) && n >= 6 && n <= 100} onCommit={(n) => set({ editorFontSize: n })} />
        <NumberRow label="Tab Size" value={s.editorTabSize} valid={(n) => Number.isInteger(n) && n >= 1 && n <= 16} onCommit={(n) => set({ editorTabSize: n })} />
        <Check label="Syntax Highlighting" checked={s.syntaxHighlighting} onChange={(v) => set({ syntaxHighlighting: v })} />
        <Check label="Show Line Numbers" checked={s.editorLineNumbers} onChange={(v) => set({ editorLineNumbers: v })} />
        <Check label="Word Wrap" checked={wrap} onChange={(v) => setWrap(v)} />
      </>
    ),
    terminal: (
      <>
        <Row label="Font" help="Changes to this setting will only apply to new tabs or after restarting GitNeat">
          <input className="prefs-input" placeholder="Menlo (Default)" value={s.terminalFont} onChange={(e) => set({ terminalFont: e.target.value })} />
        </Row>
        <NumberRow
          label="Font Size"
          value={s.terminalFontSize}
          valid={(n) => Number.isInteger(n) && n >= TERMINAL_FONT_SIZE.min && n <= TERMINAL_FONT_SIZE.max}
          onCommit={(n) => set({ terminalFontSize: n })}
        />
        <NumberRow label="Line Height" value={s.terminalLineHeight} valid={(n) => n >= TERMINAL_LINE_HEIGHT.min && n <= TERMINAL_LINE_HEIGHT.max} onCommit={(n) => set({ terminalLineHeight: n })} />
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
    encoding: (
      <Row label="Default encoding" help="Default encoding when reading or writing files in this repo.">
        <Select value={repoPrefs?.encoding ?? "UTF-8"} onChange={(v) => props.setRepoPrefs({ encoding: v })} options={ENCODINGS.map((e) => [e, e])} />
      </Row>
    ),
    gitflow: props.repoPath ? <GitflowPage cwd={props.repoPath} /> : null,
    hooks: props.repoPath ? <HooksPage cwd={props.repoPath} skipHooks={commit.skipHooks} setSkipHooks={(v) => props.setRepoPrefs({ commitDefaults: { ...commit, skipHooks: v } })} /> : null,
    signing: props.repoPath ? <SigningPage cwd={props.repoPath} /> : null,
    lfs: props.repoPath && props.repoName ? <LfsPage cwd={props.repoPath} repoName={props.repoName} /> : null,
    commit: (
      <>
        <Check label="Push after each commit" checked={commit.push} onChange={(v) => props.setRepoPrefs({ commitDefaults: { ...commit, push: v } })} />
        <Check label="Skip git hooks by default when committing" checked={commit.skipHooks} onChange={(v) => props.setRepoPrefs({ commitDefaults: { ...commit, skipHooks: v } })} />
        <h4 className="prefs-heading">Merge Behavior</h4>
        <Check label="Squash" help="When enabled, merging branches locally will stage all changes without creating a merge commit automatically. You will need to commit manually." checked={!!commit.squash} onChange={(v) => props.setRepoPrefs({ commitDefaults: { ...commit, squash: v } })} />
        <h4 className="prefs-heading">Commit Template</h4>
        <Check label="Apply this template to commit messages" checked={s.templateApply} onChange={(v) => set({ templateApply: v })} />
        <Check label="Remove comments from commit messages" checked={s.templateStripComments} onChange={(v) => set({ templateStripComments: v })} />
        <Row label="Summary">
          <input className="prefs-input" value={s.templateSummary} placeholder="72" onChange={(e) => set({ templateSummary: e.target.value })} />
        </Row>
        <Row label="Description">
          <textarea className="prefs-input" rows={6} value={s.templateDescription} onChange={(e) => set({ templateDescription: e.target.value })} />
        </Row>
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
  const REPO_PAGES: { id: PrefsPage; label: string }[] = [
    { id: "encoding", label: "Encoding" },
    { id: "gitflow", label: "Gitflow" },
    { id: "hooks", label: "Git Hooks" },
    { id: "commit", label: "Commit" },
    { id: "lfs", label: "LFS" },
  ];
  const title = [...PAGES, ...REPO_PAGES].find((p) => p.id === page)?.label;
  return (
    <div className="prefs">
      <nav className="prefs-nav">
        <button className="prefs-exit" onClick={props.onExit}>
          <span>{"←"}</span> Exit Preferences
        </button>
        <div className="prefs-section">Preferences</div>
        {PAGES.map((p) => (
          <button key={p.id} className={`prefs-item${page === p.id ? " active" : ""}`} onClick={() => setPage(p.id)}>
            <svg className="prefs-icon" viewBox="0 0 16 16" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
              {PAGE_ICONS[p.id]}
            </svg>
            {p.label}
          </button>
        ))}
        {props.repoName && repoPrefs && (
          <>
            <div className="prefs-section repo">Repo-Specific Preferences</div>
            <div className="prefs-repo">Repo: {props.repoName}</div>
            {REPO_PAGES.map((p) => (
              <button key={p.id} className={`prefs-item${page === p.id ? " active" : ""}`} onClick={() => setPage(p.id)}>
                <svg className="prefs-icon" viewBox="0 0 16 16" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
                  {PAGE_ICONS[p.id]}
                </svg>
                {p.label}
              </button>
            ))}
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
