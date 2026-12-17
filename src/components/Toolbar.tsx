import React, { useEffect, useRef, useState } from "react";
import * as A from "../actions";
import { Ctx } from "../actions";
import { gitneat } from "../api";
import { showMenu, useStored } from "../ui";
import { Icon } from "./icons";
import { repoLabel } from "./Tabs";

interface Props {
  ctx: Ctx;
  recent: string[];
  favorites: string[];
  aliases: Record<string, string>;
  onViewAll(): void;
  undoLabel?: string;
  undoHint?: string;
  redoLabel?: string;
  onUndo(): void;
  onRedo(): void;
  onPalette(): void;
  terminalOpen: boolean;
  onTerminal(): void;
  searchDisabled: boolean;
  dim?: boolean;
}

function ToolButton(props: { label: string; icon: React.ReactNode; onClick(): void; disabled?: boolean; badge?: number; onMenu?(): void; title?: string; active?: boolean }) {
  return (
    <div className={`tool${props.active ? " active" : ""}`} title={props.title ?? props.label}>
      <button className="tool-btn" disabled={props.disabled} onClick={props.onClick}>
        <span className="tool-label">{props.label}</span>
        <span className="tool-icon">
          {props.icon}
          {!!props.badge && <span className="tool-badge">{props.badge}</span>}
        </span>
      </button>
      {props.onMenu && (
        <button className="tool-caret" onClick={props.onMenu}>
          ▾
        </button>
      )}
    </div>
  );
}

const RECENT_BREADCRUMBS = 4;

const PULL_OPTIONS = A.PULL_OPTIONS;

interface CrumbItem {
  label: string;
  icon?: React.ReactNode;
  header?: boolean;
  active?: boolean;
  hint?: string;
  run?: () => void;
}

function CrumbPopover({ items, footer, onClose }: { items: CrumbItem[]; footer?: CrumbItem; onClose(): void }) {
  const [query, setQuery] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) {
        onClose();
      }
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("mousedown", away);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("mousedown", away);
      window.removeEventListener("keydown", key);
    };
  }, [onClose]);
  const needle = query.trim().toLowerCase();
  const shown = needle ? items.filter((i) => !i.header && i.label.toLowerCase().includes(needle)) : items;
  const choose = (item: CrumbItem) => {
    onClose();
    item.run?.();
  };
  return (
    <div className="crumb-pop" ref={box}>
      <div className="crumb-search">
        {Icon.search}
        <input
          autoFocus
          placeholder="Search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            const first = shown.find((i) => !i.header);
            if (e.key === "Enter" && first) {
              choose(first);
            }
          }}
        />
      </div>
      {shown.map((item, i) =>
        item.header ? (
          <div key={`h${i}`} className="crumb-head">
            {item.icon}
            {item.label}
          </div>
        ) : (
          <button key={`${item.label}${i}`} className={`crumb-item${item.active ? " active" : ""}`} onClick={() => choose(item)}>
            {item.icon}
            <span>{item.label}</span>
            {item.hint && <em>{item.hint}</em>}
          </button>
        ),
      )}
      {footer && (
        <button className="crumb-foot" onClick={() => choose(footer)}>
          {footer.label}
        </button>
      )}
    </div>
  );
}

const detachedText = (label: string) => `${label} is not available when in a detached HEAD state`;

export function Toolbar({ ctx, recent, favorites, aliases, onViewAll, undoLabel, undoHint, redoLabel, onUndo, onRedo, onPalette, terminalOpen, onTerminal, searchDisabled, dim }: Props) {
  const data = ctx.data;
  const current = data.refs.find((r) => r.current);
  const locals = data.refs.filter((r) => r.kind === "local");
  const [popover, setPopover] = useState<"repo" | "branch" | null>(null);
  const MOD = gitneat().platform === "darwin" ? "⌘" : "Ctrl+";
  const favs = favorites.slice(0, 9);
  const worktreeOf = (name: string) => data.worktrees.find((w) => w.branch === name);
  const branchItems: CrumbItem[] = [...locals]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((r) => {
      const wt = worktreeOf(r.name);
      return {
        label: r.name,
        active: r.current,
        icon: Icon.branchTool,
        run: () => (r.current ? undefined : wt ? ctx.openTab(wt.path) : void A.checkoutRef(ctx, r.name)),
      };
    });
  const detached = !data.branch;
  const [pullDefault, setPullDefault] = useStored<A.PullMode>("pull.default", "ff", (v) => PULL_OPTIONS.some((o) => o.mode === v));
  const pullLabel = PULL_OPTIONS.find((o) => o.mode === pullDefault)?.label ?? "Pull";
  const pullBlocked = detached && pullDefault !== "fetch";
  const pushTitle = detached ? detachedText("Push") : current?.upstream ? `Push to ${current.upstream}` : "Push";
  return (
    <div className={`toolbar${dim ? " dim" : ""}`}>
      <div className="repo-switch">
        <div className="crumb-wrap">
          <button className={`crumb${popover === "repo" ? " open" : ""}`} onClick={() => setPopover(popover === "repo" ? null : "repo")}>
            <small>repository</small>
            <b title={`${data.cwd.replace(/[\\/]+$/, "")}${data.cwd.includes("\\") ? "\\" : "/"}`}>{data.name}</b>
            <span className="crumb-caret">{popover === "repo" ? "▴" : "▾"}</span>
          </button>
          {popover === "repo" && (
            <CrumbPopover
              onClose={() => setPopover(null)}
              items={[
                ...(favs.length > 0 ? [{ label: "Favorites", header: true }] : []),
                ...favs.map((p, i) => ({ label: repoLabel(p, aliases), hint: `${MOD}${i + 1}`, run: () => ctx.openTab(p) })),
                { label: "Recently opened", header: true, icon: Icon.clock },
                ...recent
                  .filter((p) => p !== data.cwd && !favorites.includes(p))
                  .slice(0, RECENT_BREADCRUMBS)
                  .map((p) => ({ label: repoLabel(p, aliases), run: () => ctx.openTab(p) })),
              ]}
              footer={{ label: "View all repositories", run: onViewAll }}
            />
          )}
        </div>
        <span className="crumb-sep">›</span>
        <div className="crumb-wrap">
          <button className={`crumb${popover === "branch" ? " open" : ""}`} onClick={() => setPopover(popover === "branch" ? null : "branch")}>
            <small>branch</small>
            <b title={data.branch ? undefined : data.head ?? undefined}>{data.branch ?? (data.head ? "HEAD" : "no commits")}</b>
            <span className="crumb-caret">{popover === "branch" ? "▴" : "▾"}</span>
          </button>
          {popover === "branch" && (
            <CrumbPopover
              onClose={() => setPopover(null)}
              items={branchItems}
            />
          )}
        </div>
      </div>
      <div className="tools">
        <ToolButton label="Undo" icon={Icon.undo} onClick={onUndo} disabled={!undoLabel} title={undoLabel ? `Undo ${undoLabel}` : undoHint} />
        <ToolButton label="Redo" icon={Icon.redo} onClick={onRedo} disabled={!redoLabel} title={redoLabel && `Redo ${redoLabel}`} />
        <ToolButton
          label="Pull"
          icon={Icon.pull}
          badge={current?.behind}
          onClick={() => A.pull(ctx, pullDefault)}
          disabled={pullBlocked}
          title={pullBlocked ? detachedText(pullLabel) : pullLabel}
          onMenu={() =>
            showMenu([
              { label: "Select a default pull/fetch operation to execute when clicking this button", enabled: false },
              "-" as const,
              ...PULL_OPTIONS.map((o) => ({ label: o.label, checked: o.mode === pullDefault, run: () => A.pull(ctx, o.mode) })),
              "-" as const,
              {
                label: "Set as Default",
                submenu: PULL_OPTIONS.map((o) => ({ label: o.label, checked: o.mode === pullDefault, run: () => setPullDefault(o.mode) })),
              },
            ])
          }
        />
        <ToolButton label="Push" icon={Icon.push} badge={current?.ahead} onClick={() => A.push(ctx)} disabled={detached} title={pushTitle} />
        <ToolButton label="Branch" icon={Icon.branchTool} onClick={() => A.createBranch(ctx, data.head ?? "HEAD")} disabled={!data.head} />
        <ToolButton label="Stash" icon={Icon.stashTool} onClick={() => A.stashQuick(ctx)} disabled={data.status.length === 0} />
        <ToolButton label="Pop" icon={Icon.popTool} onClick={() => A.stashPop(ctx)} disabled={data.stashes.length === 0} />
        <span className="tool-divider" />
        <ToolButton label="Terminal" icon={Icon.terminal} active={terminalOpen} onClick={onTerminal} />
      </div>
      <div className="busy">
        {ctx.ui.busy && <span className="spinner">{ctx.ui.busy}…</span>}
        <ToolButton label="Actions" icon={Icon.paletteTool} onClick={onPalette} title={`Command Palette (${gitneat().platform === "darwin" ? "⌘" : "Ctrl"} + P)`} />
        <ToolButton
          label="Search"
          icon={Icon.searchTool}
          disabled={searchDisabled}
          onClick={() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "f", metaKey: true, ctrlKey: true }))}
        />
      </div>
    </div>
  );
}
