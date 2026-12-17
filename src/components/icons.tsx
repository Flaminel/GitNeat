import { ReactElement } from "react";

const svg = (body: ReactElement, size = 14) => (
  <svg viewBox="0 0 16 16" className="icon" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    {body}
  </svg>
);

export const Icon = {
  detached: svg(<g><circle cx="8" cy="8" r="2.5" /><path d="M1 8h4.5 M10.5 8H15" /></g>, 13),
  local: svg(<path d="M3 3.5h10v6.5H3z M1.5 12.5h13" />, 13),
  remote: svg(<path d="M4.5 12.5h7a3 3 0 0 0 .3-6 4 4 0 0 0-7.6-1A3.5 3.5 0 0 0 4.5 12.5z" />, 13),
  github: (
    <svg viewBox="0 0 16 16" className="icon" width={13} height={13} fill="currentColor">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  ),
  tag: svg(
    <>
      <path d="M2 2h6l6 6-6 6-6-6z" />
      <circle cx="5.5" cy="5.5" r="1" fill="currentColor" />
    </>,
    13,
  ),
  gear: svg(
    <>
      <circle cx="8" cy="8" r="2" />
      <path d="M8 1.5v2 M8 12.5v2 M1.5 8h2 M12.5 8h2 M3.4 3.4l1.4 1.4 M11.2 11.2l1.4 1.4 M3.4 12.6l1.4-1.4 M11.2 4.8l1.4-1.4" />
    </>,
  ),
  trash: svg(<path d="M2.5 4h11 M6 4V2.5h4V4 M3.8 4l.7 9.5h7l.7-9.5 M6.5 6.5v5 M9.5 6.5v5" />, 14),
  check: svg(<path d="M3 8.5l3 3 7-7" strokeWidth="2" />, 13),
  branch: svg(
    <>
      <circle cx="4.5" cy="3.5" r="1.5" />
      <circle cx="4.5" cy="12.5" r="1.5" />
      <circle cx="11.5" cy="5" r="1.5" />
      <path d="M4.5 5v6 M11.5 6.5c0 3-7 2-7 4.5" />
    </>,
  ),
  folder: svg(<path d="M1.5 4h5l1.5 1.5h6.5v7.5h-13z" />),
  eye: svg(
    <>
      <path d="M1 8s2.5-5 7-5 7 5 7 5-2.5 5-7 5-7-5-7-5z" />
      <circle cx="8" cy="8" r="2" />
    </>,
  ),
  eyeOff: svg(
    <>
      <path d="M1 8s2.5-5 7-5 7 5 7 5-2.5 5-7 5-7-5-7-5z" />
      <path d="M2 2l12 12" />
    </>,
  ),
  worktree: svg(<path d="M8 1.5l3 4h-1.8l2.8 3.5h-2.2l2.7 3.5H3.5L6.2 9H4l2.8-3.5H5z M8 12.5v2" />, 13),
  stash: svg(<path d="M2 4h12v3H2z M3 7v6h10V7 M6.5 9.5h3" />),
  subRemoved: svg(
    <>
      <circle cx="8" cy="8" r="6.5" fill="currentColor" stroke="none" />
      <path d="M5 8h6" stroke="#fff" strokeWidth="1.6" />
    </>,
    12,
  ),
  subSync: svg(<path d="M13 6A5 5 0 0 0 4 4.5 M3 2.5v2.5h2.5 M3 10a5 5 0 0 0 9 1.5 M13 13.5V11h-2.5" />, 12),
  warn: svg(
    <>
      <path d="M8 2l6.5 11.5h-13z" fill="currentColor" />
      <path d="M8 6.5v3 M8 11.6v.1" stroke="#2a2d34" strokeWidth="1.6" />
    </>,
    12,
  ),
  submodule: svg(<path d="M8 2l6 3-6 3-6-3z M2 8l6 3 6-3 M2 11l6 3 6-3" />),
  search: svg(<path d="M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10z M10.5 10.5L14 14" />),
  undo: svg(<path d="M5 3.5L2.5 6 5 8.5 M2.5 6h7a4 4 0 0 1 0 8H6" />, 20),
  redo: svg(<path d="M11 3.5L13.5 6 11 8.5 M13.5 6h-7a4 4 0 0 0 0 8H10" />, 20),
  close: svg(<path d="M4 4l8 8 M12 4l-8 8" />),
  external: svg(<path d="M9 2.5h4.5V7 M13.5 2.5L7 9 M11.5 9.5v4h-9v-9h4" />),
  fetch: svg(<path d="M13 8a5 5 0 1 1-1.5-3.5 M13 2.5v3h-3" />, 20),
  pull: svg(<path d="M8 2v9 M4.5 7.5L8 11l3.5-3.5 M3 14h10" />, 20),
  push: svg(<path d="M8 11V2 M4.5 5.5L8 2l3.5 3.5 M3 14h10" />, 20),
  branchTool: svg(
    <>
      <circle cx="4.5" cy="3.5" r="1.5" />
      <circle cx="4.5" cy="12.5" r="1.5" />
      <circle cx="11.5" cy="5" r="1.5" />
      <path d="M4.5 5v6 M11.5 6.5c0 3-7 2-7 4.5" />
    </>,
    18,
  ),
  stashTool: svg(<path d="M2 9v4.5h12V9 M8 2v7 M5 6l3 3 3-3" />, 20),
  popTool: svg(<path d="M2 9v4.5h12V9 M8 9V2 M5 5l3-3 3 3" />, 20),
  terminal: svg(<path d="M2.5 4l4 4-4 4 M8 12.5h6" />, 20),
  paletteTool: svg(<path d="M3 13L11 5 M10 2.5v3 M8.5 4h3 M13 8v2.5 M11.75 9.25h2.5 M4 3v2 M3 4h2" />, 20),
  searchTool: svg(<path d="M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10z M10.5 10.5L14 14" />, 20),
  sort: svg(<path d="M4 2.5v11 M2 11.5l2 2 2-2 M9 3h4l-4 4.5h4 M9 9.5h4 M9 13h4" />),
  plus: svg(<path d="M8 3v10 M3 8h10" />),
  clock: svg(<g><circle cx="8" cy="8" r="6" /><path d="M8 4.5V8l2.5 1.5" /></g>, 13),
  refresh: svg(<path d="M13 8a5 5 0 1 1-1.5-3.5 M13 2.5v3h-3" />),
  collapseLeft: svg(
    <>
      <circle cx="8" cy="8" r="6.5" />
      <path d="M9 5.5L6.5 8 9 10.5" />
    </>,
    14,
  ),
  collapseRight: svg(
    <>
      <circle cx="8" cy="8" r="6.5" />
      <path d="M7 5.5L9.5 8 7 10.5" />
    </>,
    14,
  ),
  list: svg(<path d="M5.5 4h8 M5.5 8h8 M5.5 12h8 M2.5 4h.01 M2.5 8h.01 M2.5 12h.01" />),
  editor: svg(<path d="M6 4L2.5 8 6 12 M10 4l3.5 4-3.5 4" />),
  star: svg(<path d="M8 1.8l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2 .7-4.3-3.1-3 4.3-.6z" />, 13),
  repos: svg(<path d="M2 2.5h5v5H2z M9 2.5h5v5H9z M2 9.5h5v5H2z M9 9.5h5v5H9z" />, 14),
  more: svg(
    <>
      <circle cx="8" cy="3.5" r="0.8" fill="currentColor" />
      <circle cx="8" cy="8" r="0.8" fill="currentColor" />
      <circle cx="8" cy="12.5" r="0.8" fill="currentColor" />
    </>,
    14,
  ),
};
