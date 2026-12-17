import { useEffect, useState } from "react";
import { gitneat } from "../api";
import { showMenu } from "../ui";
import { repoLabel } from "./Tabs";

interface Props {
  recent: string[];
  favorites: string[];
  aliases: Record<string, string>;
  onOpen(path: string): void;
  onOpenDialog(): void;
  onClone(): void;
  onInit(): void;
  onFavorite(path: string): void;
  onAlias(path: string): void;
  onRemoveRecent(path: string): void;
  onRemoveAllRecent(): void;
}

const FAVORITE_LIMIT = 8;
const SEARCH_THRESHOLD = 10;

export function NewTab(props: Props) {
  const { recent, favorites, aliases, onOpen } = props;
  const [query, setQuery] = useState("");
  const [missing, setMissing] = useState<string[]>([]);
  const all = [...favorites, ...recent.filter((p) => !favorites.includes(p))];
  const key = all.join("\n");
  useEffect(() => {
    let live = true;
    void gitneat()
      .missingPaths(key ? key.split("\n") : [])
      .then((m) => live && setMissing(m));
    return () => {
      live = false;
    };
  }, [key]);
  const q = query.trim().toLowerCase();
  const match = (p: string) => !q || repoLabel(p, aliases).toLowerCase().includes(q) || p.toLowerCase().includes(q);
  const row = (p: string, removable: boolean) => (
    <a
      key={p}
      title={p}
      className={missing.includes(p) ? "missing" : undefined}
      onClick={() => onOpen(p)}
      onContextMenu={() =>
        showMenu([
          { label: favorites.includes(p) ? "Remove from favorites" : "Add to favorites", run: () => props.onFavorite(p) },
          { label: "Rename", run: () => props.onAlias(p) },
          removable && { label: "Remove from recent", run: () => props.onRemoveRecent(p) },
        ])
      }
    >
      <b>{repoLabel(p, aliases)}</b> <span>{p}</span>
      {missing.includes(p) && <em>Repo is unreachable and may have been deleted</em>}
      {removable && (
        <button
          className="recent-remove"
          title="Remove from recent"
          onClick={(e) => {
            e.stopPropagation();
            props.onRemoveRecent(p);
          }}
        >
          ×
        </button>
      )}
    </a>
  );
  const shownFavorites = favorites.slice(0, FAVORITE_LIMIT).filter(match);
  const shownRecent = recent.filter(match);
  return (
    <div className="new-tab">
      <h2>Repositories</h2>
      <div className="new-tab-actions">
        <button onClick={props.onOpenDialog}>
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M2 14V4h5l1.5 2H15v2M2 14l2.5-6H17l-2.5 6z" />
          </svg>
          Open
        </button>
        <button onClick={props.onClone}>
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M5 13a3.5 3.5 0 0 1-.3-7A4.5 4.5 0 0 1 13 5.5a3 3 0 0 1 0 7.5 M9 8v6 M6.5 11.5L9 14l2.5-2.5" />
          </svg>
          Clone
        </button>
        <button onClick={props.onInit}>
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5">
            <rect x="2.5" y="2.5" width="13" height="13" rx="2" />
            <path d="M9 5.5v7M5.5 9h7" />
          </svg>
          Create
        </button>
      </div>
      {recent.length + Math.min(favorites.length, FAVORITE_LIMIT) > SEARCH_THRESHOLD && (
        <div className="new-tab-find">
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
            <path d="M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10z M10.5 10.5L14 14" />
          </svg>
          <input
            className="new-tab-search"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            autoFocus
            placeholder="Search repositories"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setQuery("");
              }
            }}
          />
        </div>
      )}
      {shownFavorites.length > 0 && (
        <div className="recent">
          <h4>Favorite</h4>
          {shownFavorites.map((p) => row(p, false))}
        </div>
      )}
      {recent.length > 0 && (
        <div className="recent">
          <h4>
            Recent
            <button className="recent-clear" onClick={props.onRemoveAllRecent}>
              Remove all
            </button>
          </h4>
          {shownRecent.map((p) => row(p, true))}
        </div>
      )}
    </div>
  );
}
