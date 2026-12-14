import { ReactNode, useState } from "react";
import { gitneat } from "../api";
import { showMenu } from "../ui";
import { Icon } from "./icons";

export interface Tab {
  path?: string;
}

interface Props {
  tabs: Tab[];
  active: number;
  canReopen: boolean;
  onActivate(i: number): void;
  onClose(i: number): void;
  onCloseOthers(i: number): void;
  onCloseRight(i: number): void;
  aliases: Record<string, string>;
  favorites: string[];
  onRename(i: number): void;
  onFavorite(i: number): void;
  onReopen(): void;
  onMove(from: number, to: number): void;
  onNew(): void;
  onManagement(): void;
  tabsListOpen: boolean;
  onTabsList(): void;
  onPreferences(): void;
  tabsList: ReactNode;
}

export const repoName = (path: string) => path.split(/[\\/]/).pop() || path;

export const repoLabel = (path: string, aliases: Record<string, string>) => aliases[path] || repoName(path);

export const tabTitle = (tab: Tab, aliases: Record<string, string>) => (tab.path ? repoLabel(tab.path, aliases) : "New Tab");

export function Tabs(props: Props) {
  const [dragging, setDragging] = useState<number | null>(null);
  const isMac = gitneat().platform === "darwin";
  const controls = gitneat().windowControls === true;
  return (
    <div className={`tabbar${isMac ? " mac" : " win"}${controls ? " controls" : ""}`} data-tauri-drag-region>
      <button className={`tab-management${props.active < 0 ? " active" : ""}`} title="Repo Management" onClick={props.onManagement}>
        {Icon.repos}
      </button>
      {props.tabs.map((tab, i) => (
        <div
          key={tab.path ?? `new-${i}`}
          className={`tab${i === props.active ? " active" : ""}`}
          title={tab.path}
          draggable
          onDragStart={() => setDragging(i)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={() => {
            if (dragging !== null && dragging !== i) {
              props.onMove(dragging, i);
            }
            setDragging(null);
          }}
          onMouseDown={(e) => {
            if (e.button === 1) {
              e.preventDefault();
              props.onClose(i);
            } else if (e.button === 0) {
              props.onActivate(i);
            }
          }}
          onContextMenu={() =>
            showMenu([
              { label: "Close tab", run: () => props.onClose(i) },
              { label: "Close other tabs", enabled: props.tabs.length > 1, run: () => props.onCloseOthers(i) },
              { label: "Close tabs to the right", enabled: i < props.tabs.length - 1, run: () => props.onCloseRight(i) },
              { label: "Alias repository", enabled: !!tab.path, run: () => props.onRename(i) },
              {
                label: tab.path && props.favorites.includes(tab.path) ? "Remove from favorites" : "Add to favorites",
                enabled: !!tab.path,
                run: () => props.onFavorite(i),
              },
              "-",
              { label: "Reopen Closed Tab", enabled: props.canReopen, run: props.onReopen },
            ])
          }
        >
          <span className="tab-icon">{Icon.branch}</span>
          <span className="tab-title">{tabTitle(tab, props.aliases)}</span>
          <button
            className="tab-close"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => props.onClose(i)}
          >
            ×
          </button>
        </div>
      ))}
      <button className="tab-new" title="New tab" onClick={props.onNew}>
        +
      </button>
      <div className="tabbar-drag" data-tauri-drag-region />
      <div className="tabs-list-wrap">
        <button className={`tabs-list-button${props.tabsListOpen ? " active" : ""}`} title={`Tabs list (${isMac ? "Cmd" : "Ctrl"} + Shift + A)`} onClick={props.onTabsList}>
          ⌄
        </button>
        {props.tabsListOpen && props.tabsList}
      </div>
      <button className="tabs-gear" title="Preferences" onClick={props.onPreferences}>
        {Icon.gear}
      </button>
      {controls && <WindowControls />}
    </div>
  );
}

function WindowControls() {
  return (
    <div className="window-controls">
      <button title="Minimize" onClick={() => void gitneat().windowAction("minimize")}>
        <svg width="10" height="10" viewBox="0 0 10 10">
          <path d="M0 5h10" stroke="currentColor" />
        </svg>
      </button>
      <button title="Maximize" onClick={() => void gitneat().windowAction("maximize")}>
        <svg width="10" height="10" viewBox="0 0 10 10">
          <rect x="0.5" y="0.5" width="9" height="9" fill="none" stroke="currentColor" />
        </svg>
      </button>
      <button className="close" title="Close" onClick={() => void gitneat().windowAction("close")}>
        <svg width="10" height="10" viewBox="0 0 10 10">
          <path d="M0 0l10 10M10 0L0 10" stroke="currentColor" />
        </svg>
      </button>
    </div>
  );
}
