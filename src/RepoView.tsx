import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import * as A from "./actions";
import { Ctx, TodoEntry, UndoEntry } from "./actions";
import { gitneat } from "./api";
import { setGitTemplate, usePending } from "./pendingMessage";
import { DetailPanel, OpenFile } from "./components/DetailPanel";
import { DiffView } from "./components/DiffView";
import { GraphView, SelectMode, WIP } from "./components/GraphView";
import { MergeView } from "./components/MergeView";
import { RebaseView } from "./components/RebaseModal";
import { Sidebar } from "./components/Sidebar";
import { Toolbar } from "./components/Toolbar";
import * as M from "./menus";
import { setRepoApi } from "./paletteCommands";
import { Commit, detachedRef, isConflicted, Lanes, loadCommits, loadRepo, Ref, RepoData, samePath } from "./repo";
import { graphConflictText } from "./conflictText";
import { canLoadMore, COMMIT_CEILING, pageSize, showsFooter } from "./commitLimit";
import { TerminalPanel } from "./components/TerminalPanel";
import { closeSession, terminalPaths, TERMINAL_EVENT } from "./terminalSessions";
import { LayoutContext, Splitter, useStoredFlag, useStoredWidth, useUi } from "./ui";

export interface RepoPrefs {
  hidden: string[];
  solo: string[];
  closed?: string[];
  openSections?: string[];
  sectionYsByKey?: Record<string, number>;
  commitDefaults?: CommitDefaults;
  autoUpdateSubmodules?: SubmoduleAutoUpdate;
  encoding?: string;
}

export type SubmoduleAutoUpdate = "default" | "enabled" | "disabled";

export interface CommitDefaults {
  push: boolean;
  skipHooks: boolean;
  squash?: boolean;
}

export interface Settings {
  autoFetch: number;
  lazyLoad: boolean;
  maxCommits: number;
  autoPrune: boolean;
  defaultBranch: string;
  rememberTabs: boolean;
  toolbarLabels: boolean;
  syntaxHighlighting: boolean;
  autoUpdateSubmodules: boolean;
  externalEditor: string;
  externalEditorPath: string;
  inAppTerminal: boolean;
  terminalFont: string;
  terminalFontSize: number;
  terminalLineHeight: number;
  terminalCursor: TerminalCursor;
  showAllCommits: boolean;
  deleteOrig: boolean;
  mergeTool: string;
  diffTool: string;
  notifyPosition: string;
  ghostPills: boolean;
  extendedLogging: boolean;
  templateApply: boolean;
  templateStripComments: boolean;
  templateSummary: string;
  templateDescription: string;
  editorFont: string;
  editorFontSize: number;
  editorTabSize: number;
  editorLineNumbers: boolean;
  dateLocale: string;
}

export type TerminalCursor = "block" | "underline" | "bar";
export const TERMINAL_FONT_SIZE = { min: 12, max: 72 };
export const TERMINAL_LINE_HEIGHT = { min: 1, max: 5 };

export const DEFAULT_SETTINGS: Settings = { autoFetch: 1, lazyLoad: true, maxCommits: 2000, autoPrune: true, defaultBranch: "", rememberTabs: true, toolbarLabels: true, syntaxHighlighting: true, autoUpdateSubmodules: true, externalEditor: "", externalEditorPath: "", inAppTerminal: false, terminalFont: "", terminalFontSize: 12, terminalLineHeight: 1, terminalCursor: "block", showAllCommits: false, deleteOrig: false, mergeTool: "git", diffTool: "merge", notifyPosition: "Bottom Left", dateLocale: "system", ghostPills: true, extendedLogging: false, templateApply: false, templateStripComments: false, templateSummary: "", templateDescription: "", editorFont: "", editorFontSize: 12, editorTabSize: 4, editorLineNumbers: true };
export const MAX_COMMITS_MIN = 500;
export const AUTO_FETCH_MAX = 60;

interface Props {
  path: string;
  settings: Settings;
  onPreferences(): void;
  prefs: RepoPrefs;
  setPrefs(prefs: Partial<RepoPrefs>): void;
  mainSections(mainPath: string): Partial<RepoPrefs> | undefined;
  openTab(path: string): void;
  openInEditor(path: string): void;
  recent: string[];
  favorites: string[];
  aliases: Record<string, string>;
  onViewAll(): void;
  onPalette(): void;
  onPanels(panels: { left: boolean; details: boolean; terminal: boolean } | null): void;
}

interface Cached {
  data: RepoData;
  selected: string | null;
  multi: string[];
  undoStack: UndoEntry[];
  redoStack: UndoEntry[];
}

const DEFAULT_SECTIONS = ["LOCAL", "REMOTE"];

const cache = new Map<string, Cached>();

export function forgetRepos(open: string[]) {
  for (const key of [...cache.keys()]) {
    if (!open.includes(key)) {
      cache.delete(key);
    }
  }
  for (const key of terminalPaths()) {
    if (!open.includes(key)) {
      closeSession(key);
    }
  }
}

function toggle(list: string[], item: string): string[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

const bothKinds = (status: RepoData["status"], file: { path: string; source: { kind: string } }): boolean => {
  const entry = status.find((e) => e.path === file.path);
  return (file.source.kind === "staged" || file.source.kind === "unstaged") && !!entry && entry.index !== " " && entry.index !== "?" && entry.index !== "U" && entry.work !== " " && entry.work !== "U";
};

const hasWip = (d: RepoData) => d.status.length > 0 || d.operation !== null;

export function RepoView({ path, settings, onPreferences, prefs, setPrefs, mainSections, openTab, openInEditor, recent, favorites, aliases, onViewAll,onPalette, onPanels }: Props) {
  const ui = useUi();
  const { layout, set: setLayout } = useContext(LayoutContext);
  const cached = cache.get(path);
  const pending = usePending(path);
  const [data, setData] = useState<RepoData | null>(cached?.data ?? null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(cached?.selected ?? null);
  const [multi, setMulti] = useState<string[]>(cached?.multi ?? []);
  const [openFile, setOpenFile] = useState<OpenFile | null>(null);
  const [refInput, setRefInput] = useState<{ sha: string; kind: "branch" | "tag"; done(name: string | null): void } | null>(null);
  const [rebase, setRebase] = useState<{ base: string | null; entries: TodoEntry[]; branch?: string } | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [undoStack, setUndoStack] = useState<UndoEntry[]>(cached?.undoStack ?? []);
  const [redoStack, setRedoStack] = useState<UndoEntry[]>(cached?.redoStack ?? []);
  const [external, setExternal] = useState<A.ExternalUndo | null>(null);
  const [unsupported, setUnsupported] = useState<string | null>(null);
  const closed = prefs.closed ?? [];
  const openSections = prefs.openSections ?? DEFAULT_SECTIONS;
  const [leftWidth, setLeftWidth] = useStoredWidth("left", 296);
  const [leftCollapsed, setLeftCollapsed] = useStoredFlag("left.collapsed", false);
  const [expandedInDiff, setExpandedInDiff] = useState(false);
  useEffect(() => {
    if (!openFile) {
      setExpandedInDiff(false);
    }
  }, [openFile]);
  const fullView = !!rebase || !!openFile && (!!openFile.merge || openFile.view === "blame" || openFile.view === "history");
const leftRail = leftCollapsed || (!!openFile && !expandedInDiff);
  const [rightCollapsed, setRightCollapsed] = useStoredFlag("right.collapsed", false);
  const [terminalOpen, setTerminalOpen] = useStoredFlag("terminal.open", false);
  const [terminalHeight, setTerminalHeight] = useStoredWidth("terminal", 260);
  const [rightWidth, setRightWidth] = useStoredWidth("right", Math.max(380, Math.round(window.innerWidth * 0.325)));

  const loadSeq = useRef(0);
  const initialLimit = settings.showAllCommits ? COMMIT_CEILING : settings.maxCommits;
  const limit = useRef(initialLimit);
  const loadingMore = useRef(false);
  const loadedSeq = useRef(-1);
  const lanes = useRef<Lanes>([]);
  const [hasMore, setHasMore] = useState(true);
  const [shown, setShown] = useState(selected);
  const held = useRef(false);
  const lastOperation = useRef<string | null>(null);
  const hadConflict = useRef(false);
  const copied = useRef(false);
  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    try {
      const next = await loadRepo(path, prefs.hidden, prefs.solo, limit.current);
      if (seq !== loadSeq.current) {
        return;
      }
      loadedSeq.current = seq;
      lanes.current = next.lanes;
      setHasMore(canLoadMore(settings.lazyLoad, next.commits.filter((c) => !c.stash).length, limit.current));
      setData(next);
      setMulti((list) => list.filter((sha) => (sha === WIP ? hasWip(next) : next.commits.some((c) => c.sha === sha))));
      setSelected((s) => (s && s !== WIP && !next.commits.some((c) => c.sha === s) ? next.head : s));
      setError(null);
      setRefreshKey((k) => k + 1);
      setSelected((s) => s ?? (hasWip(next) ? WIP : next.head));
      const conflicted = next.status.some(isConflicted);
      if ((next.operation && lastOperation.current !== next.operation) || (conflicted && !hadConflict.current)) {
        setSelected(WIP);
      }
      lastOperation.current = next.operation;
      hadConflict.current = conflicted;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [path, prefs.hidden, prefs.solo, settings.lazyLoad]);

  useEffect(() => {
    limit.current = initialLimit;
    void load();
  }, [load, initialLimit]);

  const loadMore = useCallback(async () => {
    const seq = loadSeq.current;
    if (loadingMore.current || loadedSeq.current !== seq) {
      return;
    }
    const step = pageSize(limit.current);
    if (!step) {
      return;
    }
    loadingMore.current = true;
    try {
      const page = await loadCommits(path, prefs.hidden, prefs.solo, limit.current, step, lanes.current);
      if (seq !== loadSeq.current) {
        return;
      }
      limit.current += step;
      lanes.current = page.lanes;
      setHasMore(canLoadMore(settings.lazyLoad, page.commits.filter((c) => !c.stash).length + limit.current - step, limit.current));
      setData((d) => d && { ...d, commits: [...d.commits, ...page.commits], rows: [...d.rows, ...page.rows], lanes: page.lanes });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      loadingMore.current = false;
    }
  }, [path, prefs.hidden, prefs.solo, settings.lazyLoad]);

  useEffect(() => {
    if (!data || copied.current) {
      return;
    }
    copied.current = true;
    const self = data.worktrees.find((w) => samePath(w.path, path));
    const main = data.worktrees.find((w) => w.main);
    const copy = self && !self.main && main ? mainSections(main.path) : undefined;
    if (copy) {
      setPrefs(copy);
    }
  }, [data, path, mainSections, setPrefs]);

  useEffect(() => {
    void gitneat().watch(path);
    const off = gitneat().onRepoChanged((cwd) => {
      if (cwd === path) {
        void load();
      }
    });
    return () => {
      off();
      void gitneat().unwatch(path);
    };
  }, [path, load]);

  useEffect(() => {
    if (settings.autoFetch <= 0) {
      return;
    }
    let running = false;
    const timer = setInterval(async () => {
      if (running) {
        return;
      }
      running = true;
      await A.autoFetch(path, settings.autoPrune, settings.autoUpdateSubmodules);
      running = false;
      void load();
    }, settings.autoFetch * 60000);
    return () => clearInterval(timer);
  }, [path, settings.autoFetch, settings.autoPrune, load]);

  useEffect(() => {
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [load]);

  const commits = useMemo<Commit[]>(() => {
    if (!data) {
      return [];
    }
    if (!hasWip(data)) {
      return data.commits;
    }
    const wip: Commit = { sha: WIP, parents: data.head ? [data.head] : [], author: "", email: "", time: Date.now() / 1000, subject: "" };
    return [wip, ...data.commits];
  }, [data]);

  const rows = data?.rows ?? [];

  const ctx = useMemo<Ctx | null>(
    () =>
      data && {
        cwd: path,
        data,
        ui,
        refresh: () => void load(),
        openTab,
        openInEditor,
        openRebase: (base, entries, branch) => {
      setRebase({ base, entries, branch });
      const newest = entries[entries.length - 1];
      if (newest) {
        select(newest.sha);
      }
    },
        askRefName: (sha, kind) =>
          new Promise((resolve) => {
            setSelected(sha);
            setRefInput({
              sha,
              kind,
              done: (name) => {
                setRefInput(null);
                resolve(name);
              },
            });
          }),
        compareWip: (sha) => {
          setSelected(sha);
          setMulti([sha, WIP]);
          setOpenFile(null);
        },
        toggleHidden: (full) => setPrefs({ hidden: toggle(prefs.hidden, full), solo: prefs.solo }),
        setHidden: (fulls, hide) =>
          setPrefs({
            hidden: hide ? [...prefs.hidden, ...fulls.filter((f) => !prefs.hidden.includes(f))] : prefs.hidden.filter((f) => !fulls.includes(f)),
            solo: prefs.solo,
          }),
        setSolo: (fulls, on) =>
          setPrefs({
            hidden: prefs.hidden,
            solo: on ? [...prefs.solo, ...fulls.filter((f) => !prefs.solo.includes(f))] : prefs.solo.filter((f) => !fulls.includes(f)),
          }),
        toggleSolo: (full) => setPrefs({ hidden: prefs.hidden, solo: toggle(prefs.solo, full) }),
        hidden: prefs.hidden,
        solo: prefs.solo,
        prune: settings.autoPrune,
        autoUpdateSubmodules: prefs.autoUpdateSubmodules === "enabled" || (prefs.autoUpdateSubmodules !== "disabled" && settings.autoUpdateSubmodules),
        commitDefaults: prefs.commitDefaults ?? { push: false, skipHooks: false },
        layout,
        setLayout,
        record: (entry) => {
          setUndoStack((list) => [...list.slice(-49), entry]);
          setRedoStack([]);
        },
      },
    [data, path, ui, load, openTab, openInEditor, prefs, setPrefs, layout, setLayout, settings.autoPrune, settings.autoUpdateSubmodules],
  );

  useEffect(() => {
    let live = true;
    gitneat()
      .action(path, "commitTemplate", {})
      .then((text) => live && setGitTemplate(path, text as string | null))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [path]);

  useEffect(() => {
    let live = true;
    A.lastCommit(path).then(
      (found) => {
        if (live) {
          setExternal(found && "label" in found ? found : null);
          setUnsupported(found && "unsupported" in found ? found.unsupported : null);
        }
      },
      () => {
        if (live) {
          setExternal(null);
          setUnsupported(null);
        }
      },
    );
    return () => {
      live = false;
    };
  }, [path, data?.head]);

  const stackTop = undoStack[undoStack.length - 1];
  const blocked = unsupported && stackTop?.after.head !== data?.head ? unsupported : null;
  const nextUndo = blocked ? undefined : external && external.after.head !== stackTop?.after.head ? external : stackTop;

  const undo = async () => {
    const entry = nextUndo;
    if (ctx && entry && (await A.undo(ctx, entry))) {
      setUndoStack((list) => list.filter((x) => x !== entry));
      setRedoStack((list) => [...list, entry]);
    }
  };

  const redo = async () => {
    const entry = redoStack[redoStack.length - 1];
    if (ctx && entry && (await A.redo(ctx, entry))) {
      setRedoStack((list) => list.filter((x) => x !== entry));
      setUndoStack((list) => [...list, entry]);
    }
  };

  const openInTool = () => {
    if (!ctx) {
      return;
    }
    if (!openFile) {
      ctx.ui.toast("No file is selected in the Commit Panel or open in the merge resolution panel", "error", "Failed to open diff tool");
      return;
    }
    return openFile.merge ? A.openMergeTool(ctx, openFile.path) : A.openDiffTool(ctx, openFile.path, openFile.source);
  };

  const focusMessage = () => {
    if (!data?.status.length) {
      return;
    }
    setSelected(WIP);
    setOpenFile(null);
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>(".commit-box .summary")?.focus());
  };

  useEffect(() => {
    if (!ctx) {
      return;
    }
    setRepoApi({
      ctx,
      undo,
      redo,
      canUndo: Boolean(nextUndo),
      canRedo: redoStack.length > 0,
      select: (sha) => {
        setOpenFile(null);
        setMulti([]);
        setSelected(sha);
      },
      showWip: () => {
        setOpenFile(null);
        setMulti([]);
        setSelected(WIP);
      },
      openFile: (file) => {
        setMulti([]);
        setOpenFile(file);
      },
      toggleLeft: () => setLeftCollapsed(!leftCollapsed),
      toggleDetails: () => setRightCollapsed(!rightCollapsed),
      toggleTerminal: () => setTerminalOpen(!terminalOpen),
      openInTool,
      editFile: (file) => {
        const entry = ctx.data.status.find((e) => e.path === file);
        const changed = !!entry && entry.work !== " " && entry.work !== "?";
        setMulti([]);
        if (changed) {
          setSelected(WIP);
        }
        setOpenFile({ source: { kind: "unstaged", untracked: entry?.index === "?" }, path: file, view: "file", edit: true });
      },
      createFile: async (file) => {
        if (await A.createFile(ctx, file)) {
          setMulti([]);
          setSelected(WIP);
          setOpenFile({ source: { kind: "unstaged", untracked: true }, path: file, view: "file", edit: true });
        }
      },
    });
    return () => setRepoApi(null);
  });

  useEffect(() => {
    onPanels({ left: !leftCollapsed, details: !rightCollapsed, terminal: terminalOpen });
  }, [leftCollapsed, rightCollapsed, terminalOpen, onPanels]);

  useEffect(() => {
    const onTerminal = (e: Event) => setTerminalOpen((e as CustomEvent<string>).detail === "open" ? true : !terminalOpen);
    window.addEventListener(TERMINAL_EVENT, onTerminal);
    return () => window.removeEventListener(TERMINAL_EVENT, onTerminal);
  }, [terminalOpen]);
  useEffect(() => () => onPanels(null), [onPanels]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (!(e.metaKey || e.ctrlKey) || e.altKey || !ctx || target.closest("input, textarea, select, .monaco-editor")) {
        return;
      }
      const key = `${e.shiftKey ? "Shift+" : ""}${e.code}`;
      const run: Record<string, () => unknown> = {
        KeyJ: () => setLeftCollapsed(!leftCollapsed),
        KeyK: () => setRightCollapsed(!rightCollapsed),
        KeyZ: undo,
        KeyY: redo,
        "Shift+KeyZ": redo,
        KeyB: () => ctx.data.head && A.createBranch(ctx, ctx.data.head),
        KeyL: () => A.pull(ctx, "fetch"),
        "Shift+KeyS": () => ctx.data.status.some((s) => s.work !== " " || s.index === "?") && A.stageAll(ctx).then(focusMessage),
        "Shift+KeyU": () => ctx.data.status.some((s) => s.index !== " " && s.index !== "?") && A.unstageAll(ctx),
        "Shift+KeyM": focusMessage,
        KeyD: () => openInTool(),
      };
      if (run[key]) {
        e.preventDefault();
        void run[key]();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    if (!held.current) {
      setShown(selected);
    }
  }, [selected]);

  useEffect(() => {
    const onRight = (e: KeyboardEvent) => {
      if ((e.code !== "KeyL" && e.key !== "ArrowRight") || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || openFile || (e.target as HTMLElement).closest("input, textarea, select, .monaco-editor")) {
        return;
      }
      const first = document.querySelector<HTMLElement>(".right-panel .files .file");
      if (first) {
        e.preventDefault();
        first.click();
      }
    };
    window.addEventListener("keydown", onRight);
    return () => window.removeEventListener("keydown", onRight);
  }, [openFile]);

  useEffect(() => {
    if (!data || !openFile?.merge) {
      return;
    }
    if (!data.status.some((e) => e.path === openFile.path && isConflicted(e))) {
      setOpenFile(null);
    }
  }, [data, openFile]);

  useEffect(() => {
    if (!data || !openFile || openFile.view || openFile.merge || (openFile.source.kind !== "unstaged" && openFile.source.kind !== "staged")) {
      return;
    }
    if (!data.status.some((e) => e.path === openFile.path)) {
      setOpenFile(null);
    }
  }, [data, openFile]);

  useEffect(() => {
    const onEscape = (e: KeyboardEvent) => {
      const el = document.activeElement;
      if (e.key !== "Escape" || e.defaultPrevented || multi.length < 2 || openFile || el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el?.closest(".monaco-editor")) {
        return;
      }
      setMulti([]);
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [multi, openFile]);

  useEffect(() => {
    const arrow = (e: KeyboardEvent) => e.key === "ArrowUp" || e.key === "ArrowDown";
    const onDown = (e: KeyboardEvent) => {
      if (arrow(e) && e.repeat) {
        held.current = true;
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (arrow(e) && held.current) {
        held.current = false;
        setShown(selected);
      }
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
    };
  }, [selected]);

  useEffect(() => {
    if (selected === WIP && data && !hasWip(data)) {
      setSelected(data.head);
    }
  }, [data, selected]);

  useEffect(() => {
    if (data) {
      cache.set(path, { data, selected, multi, undoStack, redoStack });
    }
  }, [path, data, selected, multi, undoStack, redoStack]);

  if (error && !data) {
    return <div className="repo-error">{error}</div>;
  }
  if (!data || !ctx) {
    return <div className="repo-loading">Loading {path}…</div>;
  }

  const select = (sha: string, mode?: SelectMode) => {
    if (mode && selected) {
      let next: string[];
      if (mode === "toggle") {
        const base = multi.length ? multi : [selected];
        next = base.includes(sha) ? base.filter((x) => x !== sha) : [...base, sha];
      } else {
        const a = commits.findIndex((c) => c.sha === selected);
        const b = commits.findIndex((c) => c.sha === sha);
        next = commits.slice(Math.min(a, b), Math.max(a, b) + 1).filter((c) => !c.stash).map((c) => c.sha);
      }
      setOpenFile(null);
      if (next.length < 2) {
        setMulti([]);
        setSelected(next[0] ?? selected);
      } else {
        setMulti(next);
      }
      return;
    }
    setMulti([]);
    if (sha !== selected) {
      setSelected(sha);
      setOpenFile(null);
    }
  };

  return (
    <div className="repo-view">
      <Toolbar
        ctx={ctx}
        recent={recent}
        favorites={favorites}
        aliases={aliases}
        onViewAll={onViewAll}
        undoHint={blocked ?? undefined}
        undoLabel={nextUndo ? A.friendlyEntry(nextUndo) : undefined}
        redoLabel={redoStack.length ? A.friendlyEntry(redoStack[redoStack.length - 1]) : undefined}
        onUndo={undo}
        onRedo={redo}
        onPalette={onPalette}
        terminalOpen={terminalOpen}
        onTerminal={() => setTerminalOpen(!terminalOpen)}
        searchDisabled={openFile !== null}
        dim={!!rebase}
      />
      <div className="panes">
        <div className="pane" style={{ width: fullView ? 0 : leftRail ? 36 : leftWidth, display: fullView ? "none" : undefined }}>
          <Sidebar
            ctx={ctx}
            onSelectSha={select}
            showAll={() => setPrefs({ hidden: [], solo: [] })}
            collapsed={leftRail}
            setCollapsed={(value) => (openFile ? setExpandedInDiff(!value) : setLeftCollapsed(value))}
            closed={closed}
            setClosed={(list) => setPrefs({ closed: list })}
            openSections={openSections}
            setOpenSections={(list) => setPrefs({ openSections: list })}
            sectionYs={prefs.sectionYsByKey ?? {}}
            setSectionYs={(ys) => setPrefs({ sectionYsByKey: ys })}
            selectedSha={selected}
          />
        </div>
        {!leftRail && !fullView && <Splitter value={leftWidth} set={setLeftWidth} min={180} max={600} />}
        <main className="center">
          {rebase ? (
            <RebaseView
              base={rebase.base}
              branch={rebase.branch ?? data.branch ?? undefined}
              entries={rebase.entries}
              selected={selected}
              onSelect={select}
              onCancel={() => setRebase(null)}
              onStart={(entries) => {
                setRebase(null);
                void A.runTodo(ctx, rebase.base, entries, rebase.branch);
              }}
            />
          ) : openFile?.merge ? (
            <MergeView ctx={ctx} path={openFile.path} onClose={() => setOpenFile(null)} />
          ) : openFile ? (
            <DiffView
              cwd={path}
              file={openFile}
              refreshKey={refreshKey}
              syntaxHighlighting={settings.syntaxHighlighting}
              onClose={() => setOpenFile(null)}
              onStage={(p, staged) => {
                void (staged ? A.unstageFile(ctx, p) : A.stageFile(ctx, p)).then(() => setOpenFile(null));
              }}
              onPatch={(patch, action) => A.applyPatch(ctx, patch, action)}
              onView={(view) => setOpenFile({ ...openFile, view })}
              onPalette={onPalette}
              bothKinds={bothKinds(data.status, openFile)}
              onSwitch={(kind) => setOpenFile({ ...openFile, source: kind === "staged" ? { kind: "staged" } : { kind: "unstaged", untracked: false } })}
              onShowCommit={(sha) => {
                setOpenFile(null);
                select(sha);
              }}
            />
          ) : (
            <GraphView
              refInput={refInput}
              commits={commits}
              rows={rows}
              refs={[...data.refs.filter((r) => (prefs.solo.length ? prefs.solo.includes(r.full) : !prefs.hidden.includes(r.full))), ...(detachedRef(data) ? [detachedRef(data) as Ref] : [])]}
              linked={data.worktrees.filter((w) => !w.main && w.branch).map((w) => w.branch as string)}
              head={data.head}
              selected={selected}
              multi={multi}
              wipCount={data.status.length}
              wipSummary={{
                modified: data.status.filter((e) => e.index !== "?" && e.index !== "A" && e.work !== "D" && e.index !== "D").length,
                added: data.status.filter((e) => e.index === "?" || e.index === "A").length,
                deleted: data.status.filter((e) => e.index === "D" || e.work === "D").length,
              }}
              wipConflict={graphConflictText(data.status, data.branch ?? "HEAD")}
              wipText={pending.summary.trim()}
              hasMore={hasMore}
              footerCount={showsFooter(settings.lazyLoad) ? data.commits.filter((c) => !c.stash).length : null}
              onPreferences={onPreferences}
              onLoadMore={() => void loadMore()}
              onSelect={select}
              onCommitMenu={(c) =>
                c.sha === WIP
                  ? M.wipMenu(ctx)
                  : multi.length > 1 && multi.includes(c.sha)
                    ? multi.includes(WIP)
                      ? M.multiMenu(ctx, commits.filter((x) => x.sha !== WIP && multi.includes(x.sha)), true)
                      : M.commitMenu(ctx, c, commits.filter((x) => multi.includes(x.sha)))
                    : M.commitMenu(ctx, c)
              }
              onRefMenu={(r) => M.refMenu(ctx, r, false, multi.length > 1 && multi.includes(r.sha) && !multi.includes(WIP) ? commits.filter((x) => multi.includes(x.sha)) : [])}
              onRefDrop={(source, target) => M.dropMenu(ctx, source, target)}
              onRefOpen={(r) => A.openRef(ctx, r)}
            />
          )}
          {terminalOpen && (
            <>
              <Splitter vertical invert value={terminalHeight} set={setTerminalHeight} min={80} max={Math.max(120, window.innerHeight - 200)} />
              <TerminalPanel cwd={path} settings={settings} height={terminalHeight} onClose={() => setTerminalOpen(false)} />
            </>
          )}
        </main>
        {selected && !rightCollapsed && (!fullView || !!rebase) && (
          <>
            <Splitter value={rightWidth} set={setRightWidth} min={260} max={900} invert />
            <div className="pane" style={{ width: rightWidth }}>
              <DetailPanel ctx={ctx} sha={shown ?? selected} multi={multi} openFile={openFile} onOpenFile={setOpenFile} onSelectSha={select} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
