# Decisions

Each entry records one decision, the reason, and the known limits.
Add new entries at the end.
Do not edit old entries. Add a new entry that supersedes the old one.

## D1. Electron, React and TypeScript

- Decision: GitNeat uses Electron 45, React 19, TypeScript 5 and Vite 8.
- Reason: Source 11.9.0 uses Electron and React (see `docs/EVIDENCE.md`). Electron gives one code base for macOS and Windows.
- Limits: The app bundle is large (about 100 MB), the same as Source.

## D2. The git CLI is the backend

- Decision: All repository operations run the `git` executable through one IPC channel (`git` in `electron/main.ts`).
- Reason: Source uses nodegit (libgit2) and ships a git binary. Nodegit needs a native build for each platform and Electron version. The git CLI needs no native build and supports every git feature, including worktrees and interactive rebase.
- Limits: The user must install git. On Windows, install Git for Windows. Each operation starts a process. For very large repositories, this is slower than libgit2.

## D3. The renderer parses git output

- Decision: The main process only runs `git` and returns stdout, stderr and the exit code. The renderer builds the arguments and parses the output (`src/repo.ts`).
- Reason: One generic channel keeps `electron/main.ts` small. All git knowledge is in one place.
- Limits: The renderer can run any git command. The renderer loads only local bundled code, so this is acceptable. If GitNeat ever loads remote content, restrict the channel to a list of commands.

## D4. All tabs share one window and one renderer

- Decision: Repository tabs are React state in `src/App.tsx`. GitNeat has one `BrowserWindow`.
- Reason: The user asked for tabs, not windows. One renderer keeps tab switches fast and makes shared state simple.
- Limits: Only the active tab is mounted. A tab switch reloads that repository from git, but first shows its last loaded state (D49).
- Evidence: Source also keeps one live repository per window. It saves a store snapshot for each repository path and restores it on a tab switch (see `docs/EVIDENCE.md` section 4.1).

## D5. Native context menus

- Decision: The renderer describes a menu as data (`MenuSpec[]`). The main process shows it with `Menu.popup` and returns the ID of the clicked item.
- Reason: The Source screenshot shows native macOS menus. Native menus look correct on macOS and Windows with no extra code.
- Limits: Menu items cannot show custom icons or colors.

## D6. Graph lane layout

- Decision: `src/graph.ts` assigns lanes in one pass over commits in `--date-order`. Each row stores line segments from the top edge or middle to the middle or bottom edge. Each row draws its own SVG.
- Reason: Row-local drawing works with list virtualization. Only visible rows render.
- Rules: The first parent continues in the lane of the commit. Other parents reuse an existing lane or take the first free lane. Lanes that point to the same commit meet at the row of that commit. Lane slots are not compacted, so a lane keeps its position and color.
- Limits: Colors follow the lane slot, not the branch name. A reused slot can show a new color for a different branch.
- Superseded in part by D20: the color is now the column index.
- Superseded in part by D57: the edges use the Source arc shape, and the lane x moved.
- Evidence: Source also uses a 28 px row and SVG lane edges (see `docs/EVIDENCE.md` section 3).

## D7. Commit limit

- Decision: The graph loads at most 2000 commits.
- Reason: The log parse and layout stay below 100 ms for this size.
- Limits: Older history is not visible until the user scrolls to the end. D78 loads more.
- Superseded in part by D81: the first load is 2000 commits, and each later step adds 200.

## D8. Rebase operations use a prepared todo file

- Decision: Drop, move up, move down, edit message and interactive rebase all run `git rebase -i`. GitNeat writes the todo list to a temporary file. `GIT_SEQUENCE_EDITOR` is `cp "<todo file>"`. A new message for an older commit uses an `exec git commit --amend -F <file>` line.
- Reason: Git runs the editor commands through its own shell, so `cp` works on macOS and on Windows (Git for Windows includes `sh` and `cp`). No helper script is necessary.
- Limits: Rebase does not keep merge commits. GitNeat disables these actions when the range contains a merge commit.

## D9. In-progress operation detection

- Decision: GitNeat detects merge, rebase, cherry-pick and revert with the pseudo-refs `MERGE_HEAD`, `REBASE_HEAD`, `CHERRY_PICK_HEAD` and `REVERT_HEAD`.
- Reason: This needs no file system access in the renderer.
- Limits: A rebase that stops on a failed `exec` line has no `REBASE_HEAD`. GitNeat does not show the banner for it. To fix, check the `rebase-merge` directory in the git directory.

## D10. Stashes in the graph

- Decision: GitNeat shows each stash as a row above its base commit, with only one parent.
- Reason: The stash index commit and untracked commit add rows that have no meaning to the user.

## D11. No proprietary service features

- Decision: GitNeat does not copy AI recompose, Cloud Patches, Jira, Trello, Teams or the Source account.
- Reason: These features need Source servers.
- Alternative: "Start a pull request" opens the compare page of GitHub, GitLab or Bitbucket in the browser.

## D12. No avatars from external services

- Decision: Commit nodes show the initials of the author, not a Gravatar image.
- Reason: A Gravatar request sends a hash of each author email to a third party.

## D13. Undo and redo move HEAD back

- Decision: Each action records HEAD and the current branch before and after it runs. Undo moves back to the "before" state. Redo moves to the "after" state.
- Rules: If the branch changed, undo runs `git switch`. If only HEAD moved, undo runs `git reset --keep`. For a commit, undo and redo run `git reset --soft`, so the changes stay staged.
- Reason: Source has Undo and Redo in the toolbar. A HEAD snapshot covers commit, merge, rebase, reset, cherry-pick, revert and checkout with one mechanism.
- Limits: Undo cannot restore deleted branches, deleted tags, stash changes or pushes. Undo refuses to run if HEAD changed after the action. The stack is lost when the tab closes.

## D14. Screenshot hook for tests

- Decision: If `GITNEAT_SCREENSHOT` is set, the main process hides the window, runs `GITNEAT_SCREENSHOT_JS` in the page, saves a PNG and quits.
- Reason: The hook gives a repeatable visual check without a UI test framework.
- Limits: Native context menus do not show in the capture. `test/menus.test.ts` checks the menu content instead.

## D15. Left panel sections size to their content

- Decision: Each section header is always visible. An open section takes the height of its content. When the panel is full, the section shrinks and gets its own scroll bar.
- Reason: This is the Source layout. The first version scrolled the whole panel, so lower sections went out of view.

## D16. Menu tests use a fake bridge

- Decision: `test/menus.test.ts` replaces `window.gitneat` with a fake. The fake records the menu and answers the git calls that the menu needs.
- Reason: The menu order is the main Source behavior to keep. The tests compare it to the order in the reference screenshot.
- Tool: `tsx` runs the tests, because the app imports modules without file extensions.

## D17. Branch drag and drop

- Decision: You can drag a branch label in the graph onto the label of another branch. GitNeat then shows a menu with merge, rebase, interactive rebase, fast-forward and push.
- Reason: Source has the same drag and drop behavior.

## D18. Theme colors come from the Source dark theme

- Decision: `src/styles.css` uses the background, panel, text and accent values from `docs/EVIDENCE.md` section 7. The 10 lane colors are the Source `--graph-color-0..9` values.
- Superseded in part by D21: GitNeat now uses Open Sans.

## D19. The diff view uses Monaco

- Decision: Inline view and split view use the Monaco diff editor (`renderSideBySide` false or true). Hunk view is a GitNeat table with Monaco syntax colors.
- Reason: Source uses the Monaco diff editor for inline and split view (see `docs/EVIDENCE-DIFF.md` section 2). The default mode is hunk, as in Source.
- Rules: GitNeat loads Monaco from `node_modules`, not from a CDN. One editor worker computes the diff. Language services (TypeScript, JSON, CSS, HTML workers) are not loaded. Syntax colors come from the Monarch grammars.
- Staging: Hunk view has a 26 px strip on each hunk with Discard Hunk and Stage Hunk (unstaged), Unstage Hunk (staged) or Revert Hunk (commit). Lines are selected in the line number columns. Monaco views have "Stage selected lines", "Unstage selected lines" and "Discard selected lines" in the editor context menu.
- Patches: `src/diff.ts` builds the patch for a hunk or for selected lines. `git apply --recount` applies it. `test/diff.test.ts` checks the patches against a real repository.
- Limits: The hunk view uses `dangerouslySetInnerHTML` for the output of `monaco.editor.colorize`. Monaco escapes the file text. Files with more than 20000 changed lines show without syntax colors. "Ignore whitespace" turns off staging, because the patch then does not match the file.

## D20. Lane color is the column index

- Decision: Each lane takes the color of its column (`--lane-0` for column 0, and so on). A curve between two columns takes the color of the higher column.
- Reason: The Source screenshot shows the same color for all commits in one column.

## D21. Open Sans at 12 px

- Decision: GitNeat bundles Open Sans with `@fontsource/open-sans` and uses a 12 px base size.
- Reason: Source uses Open Sans and a root size of 62.5 % with 1.2 rem text. A side by side screenshot showed 8 to 11 % wider text before this change.

## D22. Hardening after the code review

- Decision: The main process blocks `-c`, `--upload-pack`, `--receive-pack`, `--exec` and `--config-env` in the `git` IPC call. `open-path`, `show-item`, `read-file` and `write-file` accept only paths inside an open repository. The file watcher closes itself on error. `GIT_OPTIONAL_LOCKS=0` stops background `git status` calls from taking `index.lock`.
- Reason: A renderer bug must not run commands or open files outside the repository. The lock prevents failed commits during a refresh.
- Rules: User-typed names (branches, tags, remotes) that start with `-` or contain characters that git does not allow are rejected in the dialog. `git clone` puts `--` before the URL.

## D23. Edit This File

- Decision: For an unstaged file, "Edit This File" makes the right side of the Monaco diff editable. "Save Changes" writes the file through the `write-file` IPC call.
- Reason: Source has the same button in the diff toolbar.
- Limits: GitNeat does not warn if the file changes on disk during the edit.

## D24. Branch menus use ref groups

- Decision: A local branch and a remote branch with the same name on the same commit form one group. The graph branch menu works on the group. `refGroups` in `src/menus.ts` builds the groups.
- Reason: The Source menu builder (`getRefGroupMenuItems` in `render.bundle.js`) works on ref groups. The user's screenshot of the branch menu shows the result.
- Rules: If a group has more than one checkout target, "Checkout" is a submenu with each ref and "this commit". "Create worktree from" uses the same rule. "Pull (fast-forward if possible)", "Push" and "Set Upstream" show for every local branch when the repository has a remote. "Hide" shows only in the left panel. "Create patch from commit" shows only in the graph.
- Merge items follow the Source merge states. If HEAD is behind the branch, the menu shows "Fast-forward". If the branch is behind HEAD, the menu shows "Fast-forward <branch> to <current>". Otherwise the menu shows "Merge".
- Limits: GitNeat does not copy "Explain Branch Changes" or "Share commit as Cloud Patch" (see D11). If HEAD is behind the branch, Source labels the second item "Merge <current> into <branch>". GitNeat labels it "Merge <branch> into <current>" and runs `git merge --no-ff`.
- Limits (eighteenth pass): D194 changes the row menu, the delete items and the solo submenu. Rename and the rebase items no longer show in the submenus of a multi ref row.

## D25. Hunk view renders from a full-file model

- Decision: The hunk view tokenizes the new file in a Monaco model. Each added or context line takes its colors from that model. Bracket colors come from the bracket pairs of the model (gold, orchid, blue for nesting levels 0, 1, 2).
- Reason: The Source screenshots show bracket pair colors in the hunk view. Tokens from the full file are also correct inside multi-line comments and strings.
- Rules: Deleted lines show without syntax colors, as in Source. If a delete block and an add block are next to each other, each delete line pairs with an add line. The changed part between the common prefix and suffix gets a stronger background.
- Limits: `renderModelLine` uses `tokenization` and `bracketPairs`, which are internal Monaco APIs. If a Monaco update removes them, the hunk view falls back to plain text.

## D26. File View and Edit in Working Directory

- Decision: The diff toolbar has the Source "File View" and "Diff View" toggle. File View shows the full file in a Monaco editor. For a commit or a staged file, "Edit in Working Directory" opens the working copy of the file in File View for editing.
- Reason: The Source screenshots show this toolbar.

## D27. Merge conflict tool

- Decision: Click a conflicted file in the WIP panel to open `MergeView` in the center instead of `DiffView`. A and B panes sit side by side. The Output pane sits below them. `src/merge.ts` holds the logic and has no `window` imports.
- Reason: The Source screenshots and strings show this three pane layout (see section 6 of `docs/EVIDENCE-DIFF.md`).
- Rules: `git show :2:` and `:3:` give the A and B blobs. `git merge-file -p --diff3` on the stage blobs gives the conflict chunks. An exit code above 127 is an error. A selection per conflict is an ordered list of picked lines. The Output text comes from `buildOutput`. A new pick replaces the Output text. Save writes the file and runs `git add`. For unresolved conflicts, a menu offers Save Output, Create Conflict Chunks and Cancel. A missing stage 2 or 3 shows "Keep Modified Version" and "Delete The File". A binary file shows "Take A" and "Take B".
- Limits: `merge-file` merges non-conflicting changes by itself. The A and B panes show each side with those changes applied, not the raw stage blob. Scroll sync uses pixels, so the two panes can differ in line alignment. "Create Conflict Chunks" ignores manual edits in Output. GitNeat does not copy the Premium gate on Output editing.

## D28. Left panel collapse

- Decision: The sidebar header has a "Collapse Panel" button. Cmd+J (Ctrl+J on Windows and Linux) toggles the collapse. A collapsed panel is a 32px rail with an "Expand Panel" button and one icon per section with its count. Clicking a section icon expands the panel and opens that section. The collapsed flag is saved in local storage.
- Reason: Source uses `view:toggleRefPanel` on Cmd+J and shows the same rail.
- Rules: The shortcut does nothing while focus is in an input, a textarea or a Monaco editor. The splitter is hidden while the panel is collapsed.

## D29. Rust rewrite on Tauri 2

- Decision: On the `rust-rewrite` branch, a Tauri 2 app in `rust/app` replaces Electron. The React UI stays. The Rust crate implements every `window.gitneat` call as a Tauri command.
- Reason: Electron is large and slow on Windows. Tauri keeps the UI and moves the backend to Rust.
- Rules: `src/tauri-api.ts` sets `window.gitneat` when `__TAURI_INTERNALS__` exists. Electron does not load it, so both shells run the same UI.
- Limits: This entry supersedes D1 only on the `rust-rewrite` branch. `electron/` stays as reference until cutover.

## D30. Faithful port first

- Decision: Each unit moves to Rust with the same behavior as the TypeScript or Electron code. Bug fixes come after the port, one change each.
- Reason: If a port also fixes bugs, a difference from the old app can be a fix or a new bug. A faithful port keeps the two apart.

## D31. Hybrid git backend

- Decision: Reads on the hot path (refs, log, stashes, worktrees, status, operation state) move in-process to `gix` when a benchmark proves a gain and a test proves equal results. Writes, network operations, hooks, signing, `merge-file`, `blame` and diff text stay on the `git` CLI.
- Reason: `loadRepo` in `src/repo.ts` starts about 15 `git` processes per refresh. A process start is slow on Windows.
- Limits: This entry refines D2. Until the benchmark exists, all calls use the CLI.

## D32. Targets

- Decision: The Tauri app builds for macOS, Windows and Linux. CI job `tauri` in `.github/workflows/build.yml` builds the dmg, msi, nsis, AppImage and deb bundles.

## D33. State file stays compatible

- Decision: The Tauri app reads and writes `gitneat-state.json` in the Electron `userData` folder: `~/Library/Application Support/GitNeat` on macOS, `%APPDATA%\GitNeat` on Windows and `~/.config/GitNeat` on Linux. `GITNEAT_USER_DATA` overrides the folder.
- Reason: Open tabs and recent repositories carry over from the Electron app.
- Rules: `serde_json` has the `preserve_order` feature, so the key order and the 2-space indent match `JSON.stringify(data, null, 2)`.

## D34. Port proof and checkpoints

- Decision: Each unit gets its proof from `rust-anything record`, `diff` and `gate`. Work stops for approval after each wave in `rust/MAP.md`.
- Reason: `rust-anything app record` and `app replay` support only CLIs, HTTP servers and libraries.

## D35. Window chrome in Tauri

- Decision: On macOS, the window uses the overlay title bar with the traffic lights at 12, 11. On Windows and Linux, the window has no decorations. `WindowControls` in `src/components/Tabs.tsx` draws the minimize, maximize and close buttons.
- Reason: Tauri has no equivalent of the Electron `titleBarOverlay`.
- Rules: `data-tauri-drag-region` on the tab bar moves the window. `-webkit-app-region` stays for Electron.
- Limits: The maximize button does not show the Windows 11 snap layout flyout.

## D36. Context menu result in Tauri

- Decision: The `menu` command shows the menu, waits for it to close, and then reads the chosen id in a task on the main thread.
- Reason: The popup call blocks until the menu closes on all three platforms. The click event reaches the event loop before the queued task. This matches the `setTimeout` in the Electron handler.
- Rules: Item ids get the prefix `gitneat:`. Items without an id do nothing, as in Electron.

## D37. Known differences of the Tauri shell

- Limits: `GITNEAT_SCREENSHOT` and the related variables do nothing in the Tauri app. The `git` command has no 512 MB output limit. A watcher error does not remove the watcher. The error text for a missing `git` executable is different.

## D38. Submodule paths come only from path keys

- Decision: `loadRepo` reads submodule paths with `git config -f .gitmodules --get-regexp '^submodule\..*\.path$'`.
- Reason: The old pattern `path` matched every key that contains "path". A submodule named `path-utils` added its URL to the list of paths.
- Rules: The TS and the Rust `load_repo` use the same pattern. `test/load-repo.test.ts` checks the list for the `submodules` fixture.

## D39. Git settings for speed on Windows

- Decision: On Windows, `run_git` in `rust/app/src/git.rs` sets `core.fscache=true` and `core.preloadindex=true` through `GIT_CONFIG_COUNT`, `GIT_CONFIG_KEY_n` and `GIT_CONFIG_VALUE_n`. The env from the caller comes after, so the caller wins.
- Reason: `core.fscache` caches file status for whole folders on Git for Windows. These variables do not change the config of the user. See `rust/research/windows-git.md`.
- Limits: GitNeat does not call `mingw64\bin\git.exe` directly. That path skips the `cmd\git.exe` wrapper process, but the wrapper sets `PATH`, `HOME` and `MSYSTEM` for hooks and ssh. Measure it on Windows before it is added. `core.untrackedCache` and `core.fsmonitor` stay off: the first writes the index, the second starts a daemon.

## D40. gix is the default backend for `load_repo`

- Decision: `load_repo` reads the repository with gix in-process (`rust/app/src/load_gix.rs`). `GITNEAT_BACKEND=cli` forces the `git` CLI path in `rust/app/src/load.rs`. If gix returns an error, `load_repo` runs the CLI path.
- Reason: On macOS, a refresh with limit 3000 takes 42.1 ms with the CLI and 3.8 ms with gix on this repository. On glasshouse it takes 60.1 ms and 14.2 ms. Process starts cost more on Windows, so the gain there is larger.
- Rules: gix produces the same text that the CLI produces. The parsers in `rust/repo` read it. The log order is a port of the git date order, not the gix date order (see `rust/research/gix-load-repo.md`). `test/load-repo.test.ts` compares both backends with the TS `loadRepo` on 21 fixtures and 6 variants.
- Limits: gix returns an error, and the CLI path runs, for a bare repository, a shallow repository, `info/grafts`, `refs/replace/`, sparse checkout, and a `cwd` that is not the repository root. No test covers the Windows-specific cases (`core.symlinks=false`, `core.ignoreCase`). The comparison test runs on Windows in CI job `tauri`.

## D41. Repository actions run in Rust

- Decision: The git logic of each action in `src/actions.ts` runs in `rust/app/src/actions/`. One Tauri command `action(cwd, name, args)` dispatches by name. Prompts, confirms, toasts, the undo stack, refresh and tab changes stay in TS.
- Reason: The user chose a full port of `src/actions.ts`.
- Rules: If an action needs a second answer from the user after a git failure, Rust returns `needs-confirm:<kind>:<git error text>`. The kinds are `force-delete`, `force-push` and `rewrite`. TS asks and calls the action again with the answer. An action that goes through `run` returns `{record}` for the undo stack.
- Limits: The TS sequences stay in `src/actions.ts` for Electron until cutover. `test/actions.test.ts` runs each action through both paths on identical fixture repos and compares the result, the UI calls and the repository state. The full compare suite takes about 2 minutes.

## D42. Context menus are built in Rust

- Decision: The Tauri command `context_menu(cwd, kind, args)` builds the menu tree in `rust/app/src/menus/`, shows it with the popup of D36 and returns the chosen id. `src/menus.ts` calls it when `window.gitneat.contextMenu` exists. Then it runs the handler that has the returned id. Without `contextMenu`, the TS code builds and shows the menu as before (Electron).
- Reason: The user chose a full port of `src/menus.ts`.
- Rules: Each TS item has a stable `id`: the handler name, then an index when a list gives several items (`checkout:0`, `reset:hard`, `pushTag:1`). Items inside a ref group submenu of a commit with several branches get the prefix `g<n>:`. Items without a handler (submenu parents) have no id. TS builds the items again after the choice and looks up the handler by id. `showMenu` uses `item.id` when it exists.
- Limits: `test/menus-rust.test.ts` compares the trees of 24 repository fixtures and checks that each id runs the same handler on both paths. Rust lowercases only ASCII in the host of "View on" and does not punycode it.

## D43. Cutover to Tauri

- Decision: GitNeat is a Tauri app only. `electron/`, `tsconfig.electron.json`, the Electron npm packages and the CI job `build` are removed. `npm run dev` and `npm run build` run Tauri.
- Reason: Waves A to E moved the main process, `loadRepo`, the actions and the context menus to Rust.
- Rules: This entry supersedes D1. `GITNEAT_SCREENSHOT` and the related variables are gone (D37). The release job on `v*` tags uses the bundles of job `tauri`.

## D44. PR builds start from a comment

- Decision: A pull request does not start a build. A comment `/build` on the pull request starts the build on macOS, Windows and Linux. `/build windows`, `/build mac` and `/build linux` start one platform. Pushes to `main`, `v*` tags and a manual run (`workflow_dispatch`) still start a build.
- Reason: The full build takes too long to run on each push to a pull request.
- Rules: Only the owner, members and collaborators of the repository can start a build. The build checks out the head of the pull request. The `plan` job adds a rocket reaction to the comment. The workflow has read access to the contents by default.
- Limits: GitHub runs `issue_comment` workflows from the file on the default branch. The comment trigger works only after this workflow is on `main`. The build does not show as a check on the pull request. Open the Actions tab to see it.

## D45. The loaders and the graph layout run in Rust

- Decision: The Tauri commands `load_commit`, `load_all_files`, `load_diff`, `load_sides`, `load_blame` and `load_file_history` in `rust/app/src/loaders.rs` replace the TS loaders in `src/repo.ts`. `load_repo` computes the graph rows with `graph::port::layout` and returns them in `RepoData.rows`.
- Reason: These loaders were the last git logic in TS. One IPC call per loader replaces one IPC call per `git` run.
- Rules: Each loader runs the same `git` arguments as the TS version, through `actions::git` or `actions::raw`. So the blocked option check and the error text stay the same. `load_diff` returns the parsed diff from `diff::port::ParsedDiff`, not the diff text. If the status is not empty, the rows include the `WIP` row first, with `HEAD` as its parent, as `src/RepoView.tsx` did. `load_sides` reads the working file only inside an open repository, as `read_file` does.
- Proof: `test/loaders.test.ts` compares 2425 calls with the TS loaders in `test/reference/repo.ts` on 8 fixtures. `test/load-repo.test.ts` compares the rows with `layoutGraph` in `test/reference/graph.ts`.
- Limits: `read_blame` returns an error for a porcelain line before the first header line. The TS version gave a different result there. `git blame --porcelain` does not produce such a line.

## D46. The merge tool and the patch builders stay in TS

- Decision: `src/merge.ts` and the patch builders in `src/diff.ts` (`hunkPatch`, `linesPatch`, `linesInRange`) stay in TS. The Rust ports in `rust/merge` and `rust/diff` stay as tested libraries.
- Reason: The merge tool and the line selection call these functions on each click. An IPC call per click is slower than the TS call. They run no `git` command.
- Limits: The TS and the Rust versions of these functions can drift. The recorded cases in `rust/merge` and `rust/diff` cover only the Rust side.

## D47. The merge load, the amend message, clone and init run in Rust

- Decision: The Tauri command `load_merge` replaces `load` and `bLabel` in `src/components/MergeView.tsx`. `load_head_message` replaces the `git show` call for amend in `src/components/DetailPanel.tsx`. The actions `clone` and `init` replace the `git` calls in `src/App.tsx`.
- Reason: The user asked to move all git logic out of TS. After this change, no code in `src/` calls the `git` command.
- Rules: `load_merge` parses the `git merge-file` output with `merge::port::Typed::parse_segments`, so `parseMerge` moves to `test/reference/merge.ts`. The selection and Output functions of D46 stay in TS. `src/App.tsx` still makes the folder name from the URL, because the task label shows it.
- Proof: `test/loaders.test.ts` compares `load_merge` on text, binary and delete conflicts for each operation, and `load_head_message` on each fixture. It runs clone and init through both paths and compares the result and the repository state. The suite has 2905 comparisons on 14 fixtures.
- Limits: The `git` command and `GitNeatApi.git` stay, because the TS reference in `test/reference/` calls them. Blame lines of uncommitted changes have the current time, so the test accepts a time difference up to the run time of the fixture for these lines only.

## D48. The `git` command is removed

- Decision: The Tauri command `git` and `GitNeatApi.git` are removed. The webview reaches git only through the named commands and actions in `rust/app`.
- Reason: After D47, no code in `src/` called the `git` command. The command let the webview run `git` with any arguments. This entry supersedes the channel of D2 and D3 and the limit of D3.
- Rules: `test/reference/api.ts` adds `git` and `GitResult` to the API type for the TS reference. The comparison tests mock `window.gitneat.git` with Node. `git::blocked` stays, because `actions::raw` checks each git call with it.

## D49. A tab switch shows the last loaded state of the repository

- Decision: `src/RepoView.tsx` keeps a cache in the module, with one entry for each repository path. An entry holds the `RepoData`, the selected commit, the multi-select, and the undo and redo stacks. When a tab mounts, its state starts from the entry, and `load()` then refreshes the repository in the background.
- Reason: On a slow Windows laptop, a tab switch showed "Loading…" until git returned. Source also restores a store snapshot for each repository path on a tab switch, and then refreshes from disk (see `docs/EVIDENCE.md` section 4.1).
- Rules: `RepoView` writes the entry on each change of these values. `src/App.tsx` calls `forgetRepos` when the tab list changes. It removes the entries of closed tabs. The open diff, the rebase modal, the graph scroll position and the file watcher are not cached. Source does not cache the diff, the modals or the graph scroll either.
- Limits: Until `load()` returns, the tab shows the state from its last visit. An action in that time uses this data. Each open tab keeps one `RepoData` in memory, a few MB for 2000 commits. A tab that is reopened after it was closed loads from git again.

## D50. The parity plan lives in an artifact with a task store

- Decision: The list of gaps between GitNeat and Source 11.9.0 is a private claude.ai artifact, "GitNeat Parity Plan" (https://claude.ai/artifact/YTgdQpC5mdTiZbnmzdfRTt). Its `tasks` collection holds one document for each task, T01 to T37. An implementing agent sets a task to `doing`, then to `done` with the commit sha, or to `blocked` with the reason.
- Reason: The user asked for a plan that agents implement one task at a time and mark as done. The store gives one status for each task without a commit for each status change.
- Rules: The `order` field sets the sequence. Each task names its evidence section in `docs/EVIDENCE.md` (sections 9 to 13). The page shows the agent prompt.
- Limits: The artifact is private to its owner. An agent needs the ArtifactData tool to change a status. The task text is a snapshot of 2026-11-18. The user saw the gaps of T01 to T04 before the Rust rewrite. An agent must check each gap and each file and line reference against the current code. If the gap is gone, the agent sets the task to `done` with the note "already at parity".

## D51. A tab without a path is a NEW tab

- Decision: `Tab.path` is optional. A tab without a path shows `src/components/NewTab.tsx`. The "+" button and Cmd+T add a NEW tab. A click on a recent repository opens it in the current NEW tab. The Open button opens the folder picker.
- Reason: Source 11.9 opens a NEW tab from "+" and Cmd+T, and opens a repository in that tab (see `docs/EVIDENCE.md` section 9). Task T01 of the parity plan (D50).
- Rules: If the active tab is a NEW tab, `openTab` replaces it with the repository. If another tab has the repository open, `openTab` selects that tab and keeps the NEW tab. When the last tab closes, one NEW tab stays. On start, an empty tab list gets one NEW tab. Closed NEW tabs do not go to the reopen list. The search box shows when the Recent list has more than 10 entries. It matches the name or the path, without case. Escape clears it. The search box turns off autocomplete, autocorrect, autocapitalize and spellcheck, so the WebView shows no suggestion popup.
- Limits: Cmd+O no longer opens the folder picker. The Favorite section is not shown until task T24 adds favorites. The Recent list holds 20 entries, and GitNeat does not show a missing folder as unreachable. The `.welcome` page is removed.

## D52. A click on the commit sha shows "Copied!"

- Decision: In `CommitInfo` in `src/components/DetailPanel.tsx`, a click on the short sha copies the full sha. After the copy, the text "Copied!" shows next to the sha for 1 s. A right click on a parent sha opens a menu with "Copy sha".
- Reason: The copy had no feedback, so the click looked like it did nothing. Source changes the tooltip from "Copy" to "Copied!" (see `docs/EVIDENCE.md` section 10). Task T02 of the parity plan (D50).
- Rules: "Copied!" shows only after the `clipboard` command returns without an error. The tooltip of the sha is "Copy".
- Limits: GitNeat uses the native `title` tooltip, which cannot change while it shows. For this reason, the text shows next to the sha and not in the tooltip. It goes after 1 s, not when the mouse leaves.
- Limits: D258 compares the sha click and the author tooltip in the commit panel (D52, D71).

## D53. A click on the commit message amends or rewords it

- Decision: In `CommitInfo` in `src/components/DetailPanel.tsx`, a click on an editable message opens an edit mode. The edit mode has a summary input, a description textarea, an "Update Message" button and a cancel button. `saveMessage` in `src/actions.ts` amends HEAD or rewords an older commit through the rebase plan.
- Reason: Source edits the message in place in the right panel (see `docs/EVIDENCE.md` section 10). Task T03 of the parity plan (D50).
- Rules: `rewordDepth` returns the number of commits above the commit, or null if the commit cannot be edited. The walk starts at HEAD and follows the first parent. Each commit above the target must have one parent. The target must have one parent or none, but HEAD can be a merge commit. If an operation (merge, rebase, cherry-pick or revert) runs, no commit is editable. An editable message has the class `editable-message` with a blue border on hover. The tooltip is "Click to amend your commit message" for HEAD and "Click to reword your commit message" for other commits. For an older commit, the edit mode shows "Rewording this commit message will cause N commits to be rebased.", with N = depth + 1. The cancel button is "Cancel Amend" for HEAD and "Cancel Reword" for other commits. If the new message is equal to the old message, the save closes the edit mode and runs no git command.
- Limits: The context menu item "Edit commit message" still opens the modal prompt, but it uses the same `saveMessage` function. The menu shows the item for merge commits and for commits below a merge. The same edit mode amends a stash message through `stashEdit` (D72). After the save, `RepoView` selects HEAD, because the old sha is gone. The selection does not follow the rewritten commit. The tooltip is the native `title`, without the 250 ms delay.

## D54. The commit message box has a fixed height and scrolls

- Decision: In `CommitInfo` in `src/components/DetailPanel.tsx`, the message box has a fixed height. A long message scrolls inside the box. A handle below the box changes the height. `useStoredWidth("message", 130)` in `src/ui.tsx` saves the height.
- Reason: A long message overlapped the author block and the file list. Source gives the message container a saved height, a bottom resize handle, `overflow-x: hidden` and a scrollable description (see `docs/EVIDENCE.md` section 10). Task T04 of the parity plan (D50).
- Rules: `.message-box` has `overflow-y: auto`, `overflow-x: hidden` and `overflow-wrap: anywhere`, so a long word breaks. The height is 130 px at first, 60 px minimum and 600 px maximum. `Splitter` has a `vertical` prop for a row handle. The handle sets the class `resizing-row` on the body while the drag runs.
- Limits: The height is a value in the app state file (D55), not a profile setting. A short message keeps the full box height. If the panel is short, the box shrinks to a minimum of 60 px, and the file list keeps a minimum height of 120 px. The saved height does not change. A drag starts from the shown height of the box: `Splitter` has a `measure` prop for this. The edit mode does not use the saved height.

## D55. Layout sizes and view options live in the app state file

- Decision: `State` in `src/App.tsx` has a `layout` object. `storeSet` writes it to `gitneat-state.json` with the tabs. `useStored` in `src/ui.tsx` reads and writes one key of `layout` through `LayoutContext`. `useStoredWidth` and `useStoredFlag` use `useStored`.
- Reason: The webview localStorage is lost after a webview data reset or a change of the app identifier. Source keeps panel sizes in the profile settings (see `docs/EVIDENCE.md` section 10). Task T38 of the parity plan (D50).
- Rules: The keys are `left`, `right`, `refs`, `graph`, `message`, `author`, `date`, `sha`, `col.ref`, `col.graph`, `col.message`, `col.author`, `col.date`, `col.sha` (D77), `left.collapsed`, `diff.mode`, `diff.ignoreWhitespace`, `diff.wordWrap`, `graph.description` (D58) and `pull.default` (D63). The setter of the hook takes a `save` flag, true by default. While a drag runs, `Splitter` calls the setter with `save` false, so only the local state changes. On mouseup, `Splitter` calls the setter one time with `save` true, so a drag writes the file one time. Source also saves the size on resize end (see `docs/EVIDENCE.md` section 10). A click on a diff option writes the file at once. If the saved file has no `layout` key, `legacyLayout` copies the old `gitneat.width.*`, `gitneat.flag.*` and diff option values from localStorage. After that, GitNeat does not read localStorage. `layout` is a separate key from `prefs`, because `prefs` holds values for each repository and `layout` holds values for the app.
- Limits: GitNeat does not delete the old localStorage keys. A value of the wrong type in the file falls back to the default.

## D56. The state file is written to a temporary file and renamed

- Decision: `set` in `rust/app/src/store.rs` writes `gitneat-state.json.tmp`, then renames it to `gitneat-state.json`.
- Reason: Before this change, the write emptied the file and then wrote it again. A crash during the write lost the tabs, the recent list, the prefs and the layout.
- Rules: A `tokio::sync::Mutex` lets only one write run at a time, so two `store_set` calls do not write the same temporary file together.
- Limits: The rename does not call `fsync`. After a power loss, the operating system can keep the old file or an empty file.

## D57. Graph geometry follows Source

- Decision: `src/components/GraphView.tsx` draws each edge between two lanes as a vertical stub, an arc of radius 8 and a horizontal run at the row middle. The lane x is `28 + col * 22 + 11`. The automatic graph width is `lanes * 22 + 62`, with the 360 px cap kept.
- Rules: Each row has a band in the lane color from the node center to the right end, at 10 % (50 % when selected). Hover adds `rgba(77,136,255,.1)` over the full row. The ref connector is 1 px at 25 % opacity, and 2 px at 100 % on the HEAD row. Pills use the opaque `--lane-N-bg25`, `-bg45` (hover) and `-bg50` (current or selected) tints, radius 2 and padding 5 px.
- Nodes: the commit ring is 22 px with an 18 px avatar. The merge dot is 12 px. The stash node is a 22 px square with a dotted border. The WIP node is a 22 px circle with a dotted border. A stash message is italic and dim.
- Search: a row that does not match the search keeps its graph and pills. Its text color becomes `--text-dimmed` with a 0.2 s transition.
- Header: 26 px with 12 px labels in sentence case. The message cell has no divider. The date label is 10 px with radius 2 at `right: 0`.
- Reason: `docs/EVIDENCE.md` sections 3 and 13.
- Limits: The selected row no longer has the blue `--selected` background. The 50 % lane band marks it. Task T39 adds the commit description after the subject. No side by side screenshot was taken: the screen was locked during T05.
- Limits: Compared live in the twenty-fourth pass (D256). The lane x and the automatic graph width moved by that decision.

## D58. The graph shows the commit description after the subject

- Decision: `Commit` has an optional `body`. `read_log` in `rust/repo/src/port.rs` reads the full message from a seventh field and makes the body with `describe`. Both loaders write the full message into that field: `%B` in `rust/app/src/load.rs`, the raw message in `rust/app/src/load_gix.rs`. `GraphView` shows the body after the subject in `.message-body` at opacity 0.6.
- Reason: Source shows the description in the graph (see `docs/EVIDENCE.md` section 11). Task T39 of the parity plan (D50).
- Rules: `describe` follows `updateSummaryAndBody` of Source. It trims the message, takes the text after the first newline, trims it and joins the lines and paragraphs with " | ". A stash row has no body. The key `graph.description` in `layout` (D55) holds `always`, `hover` or `never`. The default is `always`, as in Source. A right click on the graph header opens the menu "Show commit description in graph" with the three values. A check mark shows the current value. The class `desc-<value>` on `.graph-view` hides the body with CSS.
- Proof: on the Whisparr repository (13749 commits, limit 3000), the median load time went from 89.9 ms to 93.1 ms with gix and from 355.1 ms to 361.4 ms with the git CLI. The recorded cases have eight new `parseLog` cases from the TS reference. The `subjectspaces` fixture has a commit with three paragraphs.
- Limits: The summary stays the git subject, so a subject on two lines shows in the subject and again in the body. The search does not match the body. `load_file_history` does not read the body. The native menu has no check items, so the current value has a "✓ " prefix in its label. Source puts the setting in Preferences and in the column settings. No screenshot was taken: the screen was locked during T39.

## D59. Repository keyboard shortcuts

- Decision: Ctrl+Tab and Ctrl+Shift+Tab switch to the next and the previous tab. The handler in `src/App.tsx` no longer uses Cmd+Tab, because macOS uses Cmd+Tab for the app switcher. One keydown handler in `src/RepoView.tsx` runs the repository shortcuts: Cmd+Z undo, Cmd+Y and Cmd+Shift+Z redo, Cmd+B create branch, Cmd+L fetch all, Cmd+Shift+S stage all, Cmd+Shift+U unstage all, Cmd+Shift+M focus the commit message, and Cmd+J (D28).
- Reason: Source uses these shortcuts (see `docs/EVIDENCE.md` section 9). Task T06 of the parity plan (D50).
- Rules: On Windows and Linux, Ctrl replaces Cmd. A repository shortcut does nothing while the focus is in an input, a textarea, a select or a Monaco editor. Alt with the shortcut does nothing. Cmd+B does nothing without a HEAD commit. Cmd+Shift+S and Cmd+Shift+U do nothing when no file is in the matching list. Cmd+Shift+M selects the WIP row and focuses the commit summary. It does nothing when the work tree has no changes.
- Limits: Cmd+Z in an input stays the text undo of the browser. Cmd+Shift+M does not work from inside an input. No manual check in the app: the screen was locked during T06.

## D60. Graph keyboard navigation

- Decision: In the graph, Shift+Up and Shift+Down extend the selection by one row. `H` selects the HEAD commit. The handler in `src/components/GraphView.tsx` keeps a cursor at the moving end of the range and calls the select callback of `src/RepoView.tsx` with the `range` mode. The detail panel shows a second value, `shown`. `shown` follows the selection at once, except while the user holds an arrow key. When the key repeats, `shown` stops. On key up, `shown` takes the current selection.
- Reason: Source uses `selectPrevious(e.shiftKey)`, `selectNext(e.shiftKey)`, `selectHead` and loads the detail on key up (see `docs/EVIDENCE.md` section 11). Task T07 of the parity plan (D50).
- Rules: The graph keys do nothing while the focus is in an input, a textarea, a select or a Monaco editor. The graph keys do nothing with Cmd, Ctrl or Alt. Shift+H does nothing. `H` does nothing without a HEAD commit. The range skips the WIP row and the stash rows (see the `select` callback).
- Limits: The graph scrolls to the anchor of the range, not to the cursor. A long Shift range can move the cursor out of view. No manual check in the app: the screen was locked during T07.
- Limits (sixteenth pass): D188 replaces Shift+Up and Shift+Down. They now select the parent or child commit and do not extend a range. The live app showed this, and D60 followed the old bundle.

## D61. Summary character counter

- Decision: `SummaryCounter` in `src/components/DetailPanel.tsx` shows 72 minus the length of the summary at the right of the summary input. Below 0, the counter gets the class `is-exceeded` and the new `--orange` token (#de9b43) in `src/styles.css`.
- Reason: Source shows the characters left before `commitMessageSoftLimit` (see `docs/EVIDENCE.md` section 10). Task T08 of the parity plan (D50).
- Rules: The WIP commit form and the amend and reword form both show the counter. The counter counts code points. The tooltip is the Source text. The counter uses `--text-faint`, which has the value of the Source `--text-disabled` (0.4 alpha). The input keeps `maxLength` 200.
- Limits: No manual check in the app: the screen was locked during T08.
- Limits: Compared live in the twenty-fourth pass (D259).

## D62. Search result counter

- Decision: The graph search shows "{i} of {N}" and "0 results", as in Source. `GraphView` in `src/components/GraphView.tsx` keeps the matches in graph order in `matchList`. The index is the position of the selected commit in `matchList`. Enter and Shift+Enter move the selection to the next and the previous match.
- Reason: Source uses `CommitSearch-ResultsText` and `CommitSearch-NoResults` (see `docs/EVIDENCE.md` section 11). Task T09 of the parity plan (D50).
- Rules: If the query has no match, the counter shows "0 results". If the selected commit is not a match, the counter shows "0 of {N}". An empty query shows no counter.
- Limits: Typing does not select the first match. The search bar is a child of the graph header, not of the message column. It stays at the right edge, so a narrow message column does not clip the counter. Shift+Enter with no selected match goes to the last match. The screen test of T09 passed.

## D63. Default pull action and detached HEAD guards

- Decision: The key `pull.default` in `layout` (D55) holds the default pull mode: `fetch`, `ff`, `ff-only` or `rebase`. The default is `ff`. The Pull button in `src/components/Toolbar.tsx` runs the default mode. The dropdown has the four options and the submenu "Select a default pull/fetch operation to execute when clicking this button". A click on an option runs it. A click on an item of the submenu sets the default and does not run it.
- Reason: Source keeps the default in the profile setting `pullType` and sets it with a star on each row (see `docs/EVIDENCE.md` section 9). Task T10 of the parity plan (D50).
- Rules: In detached HEAD, the three pull options are disabled and "Fetch All" stays enabled. The Pull button is disabled if the default is not "Fetch All". The Push button is disabled. Each disabled button has the Source tooltip "{label} is not available when in a detached HEAD state". The Push tooltip is "Push to {upstream}" when the current branch has an upstream, else "Push". The tooltip is on the `.tool` wrapper, so a disabled button also shows it.
- Limits: The native menu has no star icons, so a submenu replaces the stars and a "✓ " prefix marks the default. Source does not disable Push in detached HEAD. GitNeat disables it, because the push action needs a branch. The default is one value for the app, not one value for each profile. No manual check in the app: the screen was locked during T10.

## D64. Left panel polish

- Decision: The ahead and behind badges in `src/components/Sidebar.tsx` show an arrow with the tooltips "{n} ahead" and "{n} behind". A count above 99 shows "99+". The status line says "Soloing" while solo is on, else "Viewing". The filter shows a clear button when it has text. While the filter has text, the tree ignores the collapsed folders, so matching folders show open. The Remote and Tags headers have a menu with "Hide all" and "Show all". The Local menu uses the same code.
- Reason: Source uses `RefBar-NAhead`, `RefBar-NBehind`, `RefBar-StatusSoloing` and the section header menus (see `docs/EVIDENCE.md` section 11). Task T11 of the parity plan (D50).
- Rules: `ctx.setHidden(fulls, hide)` in `src/RepoView.tsx` adds or removes a list of refs in one write. The old code called `toggleHidden` in a loop, which kept only the last change. "Show all local branches" no longer clears the hidden remotes.
- Limits: The top "Show All" button still clears the hidden and solo lists. No manual check in the app: the screen was locked during T11.

## D65. Hide all stashes

- Decision: The Stashes header menu has "Hide all stashes" and "Show all stashes". Hide adds the name `refs/stash` to the `hidden` list of the tab. `load_repo` in `rust/app/src/load.rs` and `rust/app/src/load_gix.rs` skips `insert_stashes` when the list holds that name. The graph rows and lanes are then built without the stash rows.
- Reason: Source has Hide all on each section header (see `docs/EVIDENCE.md` section 11). Follow-up of task T11 (D64).
- Rules: The saved prefs and the `loadRepo` call keep their shape. Solo mode does not change the stash rows.
- Limits: The Stashes list in the left panel still shows every stash, with no dimmed state. No manual check in the app: the screen was locked during T11.

## D66. Collapsed folders and open sections persist per repository

- Decision: `RepoPrefs` in `src/RepoView.tsx` has the optional fields `closed` and `openSections`. `RepoView` passes them to `Sidebar` as props. The app store saves them with the other tab prefs. `setPrefs` in `src/App.tsx` merges a partial value into the saved prefs of the tab.
- Reason: Source writes both lists to the settings file of the repository (see `docs/EVIDENCE.md` section 11). Task T12.
- Rules: The defaults are no collapsed folder and the sections LOCAL and REMOTE open. `setPrefs` takes a `Partial<RepoPrefs>`, so the callers of `hidden` and `solo` keep their shape.
- Rules: A tab of a linked worktree copies `openSections` from the main worktree tab, and replaces its own list. The main tab must have a saved list. `RepoView` does this once for each mount, after the first load, through the `mainSections` prop.
- Limits: Source also copies the section heights. D67 adds them. No manual check in the app.

## D67. Resizable left panel sections with saved heights

- Decision: `RepoPrefs` in `src/RepoView.tsx` has the optional field `sectionYsByKey`, a map from section name to the Y of the section bottom edge in pixels. This is the Source value. The height of a section is the difference to the previous Y. `src/leftPanel.ts` ports the Source rules, and `Sidebar` draws the handles with `Splitter`.
- Reason: Source saves `layout.leftPanel.sectionYsByKey` for each repository (see `docs/EVIDENCE.md` section 11). Task T41.
- Rules: A collapsed section is 30 px high. An open section is at least 138 px high (30 + 108). The default Y step is 162 (132 + 30).
- Rules: `handleBounds` clamps each Y to the panel height minus the minimums below. `boundedYs` then pushes each later section so that it keeps its minimum height. The last section ends at the panel height.
- Rules: `resizableHandles` gives no handle to the last section, to leading or trailing sections with a fixed height, or to the last open section before a trailing run of collapsed sections.
- Rules: The drag writes the saved map once, when the user releases the mouse. During the drag the map is local state. The saved map holds all section keys.
- Rules: The `mainSections` prop of `RepoView` returns `openSections` and `sectionYsByKey`. A linked worktree copies both from the main worktree once for each mount (D66).
- Limits: The panel height comes from a `ResizeObserver` on the sections container. Before the first measure the sections have no fixed height. GitNeat always shows the six sections, and Source hides some by account type. No manual check in the app: the Tauri window was not started in this task. `test/left-panel.test.ts` covers the rules.

## D68. Graph avatar color from the author email

- Decision: The inner circle of a commit node uses one of the ten lane tints `--lane-N-bg50`. `authorColor` in `src/components/GraphView.tsx` picks N from a hash of the lowercase author email. If the email is empty, it hashes the author name.
- Reason: Source gives the initials avatar a color for each author. Task T13.
- Rules: The same author always gets the same color. The hash is `hash * 31 + code`, modulo 10. The ring keeps the lane color.
- Limits: No image from an external service (D12). Two authors can share a color, because the palette has ten colors. The right panel avatar keeps `--avatar-bg`. Source uses `DEFAULT_AVATAR_BACKGROUND_COLOR` `#199489` when it has no image. Its exact color rule is not in the evidence. No manual check in the app: the Tauri window was not started in this task.

## D69. File history: Go Deeper

- Decision: `HistoryView` in `src/components/DiffView.tsx` calls `loadFileHistoryPage` with a page count. The Rust function `load_file_history_page` scans the first 30000 x pages commits of `HEAD` and returns the commits in that window that change the file. It returns `end` and `next` (sha and time of the first unscanned commit).
- Reason: Source scans 30000 commits for each page, and shows "Searched until {date} ({sha})" with a "Go Deeper" button until `reachedEndOfHistory` (`docs/EVIDENCE.md` section 12). Task T14.
- Rules: The end row reads "Loading…" while a page loads, "End of History" if `end` is true, else "Searched until" with the "Go Deeper" button. The page count resets when the file or the repository changes.
- Limits: Source continues one revwalk. GitNeat runs `git rev-list` for the window and `git log --follow` for the file again on each click, then filters by window. The cost of `git log --follow` does not depend on the window. The old `load_file_history` command stays for the comparison tests. No manual check in the app: the Tauri window was not started in this task.

## D70. Detached HEAD warning, no Discard on hover

- Decision: A `detached-warning` row shows "You are in a detached HEAD state" above the Unstaged Files section. It has a warning icon and a tooltip with the Source explanation. The unstaged row keeps one hover button, "Stage File". Discard stays in the file context menu.
- Reason: The Source bundle shows one hover button for each WIP row, and a second button only for submodules. `File-Reset` "Discard changes" is a context menu item. The task text said Discard shows on hover. The bundle does not. Task T15 follows the bundle (`docs/EVIDENCE.md` section 10).
- Rules: The warning shows if HEAD has a commit, no branch is checked out and no rebase runs. The WIP view is the only place that renders it.
- Limits: No manual check in the app: the Tauri window was not started in this task. Source sets the warning style with CSS classes whose values are not in the evidence. GitNeat uses a centered row with an orange icon.

## D71. Author block email tooltip, committer rule and co-authors

- Decision: `load_commit` reads the committer email (`%ce`) and the `Co-authored-by` trailers (`%(trailers:key=Co-authored-by,valueonly,unfold)`). `CommitDetail` gets `committerEmail` and `coAuthors` (raw `Name <email>` values). The frozen reference in `test/reference/repo.ts` has the same fields.
- Rules: The author name and the committer name have the email as a tooltip. The committer block shows if the name or the email differs from the author. A "Co-authors:" row shows a 20 px avatar and the name of each co-author, with the email as a tooltip.
- Reason: The Source bundle shows these three items (`docs/EVIDENCE.md` section 10). Task T16.
- Limits: The tooltip is the native `title`. Source uses a 500 ms delay. The avatar shows initials, as in the rest of the panel. A trailer without an email shows the whole value as the name. No manual check in the app: the Tauri window was not started in this task.

## D72. Missing context menu items

- Decision: The stash menu has "Edit stash message" and Hide. The remote menu has Hide and Solo. The tag submenu "Push tag to remote" has "Push {tag} to all remotes". A local tag delete asks to delete the tag from the remotes. A worktree remove that git refuses asks for a Force Remove.
- Reason: The Source menus have these items (`docs/EVIDENCE.md` sections 2.3, 2.4, 2.8 and 11). Task T17.
- Rules: Stash Hide toggles `refs/stash`, the same key as "Hide all stashes". Remote Hide and Solo act on all refs of the remote. The labels read Show or Stop soloing if all refs of the remote are hidden or soloed. The menu omits both items if the remote has no refs.
- Rules: `stashEdit` for a stash above the top drops the old entry after `git stash store -m`. For the top stash, `git stash store` does nothing for the same commit, so `stashEdit` drops the stash first and then stores it again. The `removeWorktree` action returns `needs-confirm:force-remove` when git asks for `--force`. After the confirm, the retry uses `--force --force`, so it also removes a locked worktree.
- Limits: "Edit stash message" moves the stash to the top of the stash list, because git cannot change a message in place. The tag prompt does not check which remotes hold the tag. A remote without the tag shows a toast error.
- Limits: "Compare commit against working directory" is not added. GitNeat has no compare view in the right panel. The task needs a new loader and a new detail mode. Follow-up task.
- Limits: No manual check in the app: the Tauri window was not started in this task. The menu trees and handlers are covered by the comparison tests. The Rust actions were run on a temporary repository.

## D73. Titled errors and pull and cherry-pick notices

- Decision: `ui.task` takes an optional error title. The default is "{label} Failed". `runNative` in `src/actions.ts` passes the verb of the label, so "Checkout main" shows "Checkout Failed". An error toast stays open until the user closes it. (Twentieth pass: D206 shows that GitKraken closes it after about 10 seconds, and GitNeat now does the same.) It has Close, Copy and, for text over 240 characters or 4 lines, Expand and Collapse. An info toast closes after 3.5 s.
- Decision: The Rust actions `pull` (modes ff, ff-only and rebase), `pullBranch` for the current branch and `cherryPick` can return `notice`. `runNative` shows it as an info toast. A pull shows "Pulled successfully" if HEAD changed, else "Already up to date". A cherry pick that git reports as empty runs `cherry-pick --abort` and shows a no-op notice.
- Reason: Source has the texts `Error-CheckoutFailed`, `GitHook-HookFailed`, `Notification-PulledSuccessfully`, `Notification-AlreadyUpToDate` and `NotificationMessage-CherrypickWasNoop` (`docs/EVIDENCE.md` section 12). Task T18.
- Limits: The evidence has no success notice for push or fetch, so GitNeat shows none. Source has titles for specific errors, for example `Error-FetchFailedWithName`. GitNeat builds the title from the task label only. The hook title "{hook} Failed" is not added, because GitNeat does not parse the hook name from the git output.
- Limits: The comparison test `test/actions.test.ts` logs only error toasts, because the frozen reference has no notices. No manual check in the app: the Tauri window was not started in this task. The toast layout has no pixel measurement from Source.

## D74. Push rejected: Pull, Force Push and Fetch prompts

- Decision: `ui.choose` shows a dialog without title, with a message, one button for each choice, optional checkbox fields and Cancel. It returns the fields and `choice`, or null.
- Decision: The Rust action `push` returns `needs-confirm:push-remote-changed` for the git texts `fetch first` and `stale info`. For the other rejections it returns `needs-confirm:push-behind`. The args `force` (lease) and `hard` (plain `--force`) select the retry mode.
- Decision: `push` in `src/actions.ts` retries up to 4 times. On `push-behind` it asks "'{branch}' is behind '{upstream}'. Update your branch by doing a Pull." with Pull and Force Push. Pull runs the default pull, then pushes again. If the default is Fetch All, Pull asks for one of the three pull modes. Force Push asks "Force push is a destructive action and cannot be undone. Are you sure?" with a "Don't ask again" checkbox, then pushes with lease.
- Decision: On `push-remote-changed` it asks "WARNING! '{branch}' has changed on the remote since the last fetch." with Fetch and Force Push Anyway. Fetch runs Fetch All and ends. Force Push Anyway asks the same confirm without the checkbox, then pushes with `--force`.
- Reason: Source has these prompts and texts (`docs/EVIDENCE.md` section 12). Task T19.
- Limits: The `{1}` value in the remote-changed text is the branch name. Source passes the full ref name. The bold WARNING! is plain text. The "Don't ask again" value is saved as the layout key `push.skipForceWarning`. Source saves it in an app setting.
- Limits: The reference push in `test/reference/actions.ts` mirrors the flow with `git` calls. The Pull scenario uses a branch that is only behind, because a diverged pull makes a merge commit whose message holds the temporary path.
- Limits: No manual check in the app: the Tauri window was not started in this task.

## D75. Merge and rebase conflict panel, branch names and Skip Commit

- Decision: Source has no banner above the panes. It shows everything in the right panel. GitNeat does the same for a merge and a rebase. The old banner stays only for a cherry-pick and a revert, because the evidence has no flow for them.
- Decision: If conflicted files exist, the WIP header reads "Merge conflicts detected" or "Rebase conflicts detected" with a warning icon, in place of "N file changes on {branch}". A line below reads "Merging {from} into {to}" or "Rebasing {from} onto {to}".
- Decision: The Tauri command `load_operation` returns `{from, to}`. For a merge, `from` is `name-rev` of `MERGE_HEAD` and `to` is the current branch. For a rebase, `from` is the short name in `rebase-merge/head-name` and `to` is the first 6 characters of `rebase-merge/onto`. The line hides if a name is empty.
- Decision: During a merge, the commit area has "Commit and Merge" (staged files exist) or a disabled "No Changes to Merge", and "Abort Merge". During a rebase, it has "Continue Rebase" (staged files exist) or "Skip Commit", and "Abort Rebase". "Skip Commit" runs `rebase --skip` (action `skipOperation`).
- Decision: A "Conflicted Files ({n})" section sits above Unstaged Files, with "Mark all resolved". The action `markResolved` runs `git add -- {paths}`. Conflicted files leave the Unstaged section. During an operation, the Staged section reads "Resolved Files ({n})".
- Reason: `ConflictsHeader-Merging`, `ConflictsHeader-Rebasing`, `RightPanel-*ConflictsDetected`, `CommitAndMergeButtonLabel`, `DisabledMergeButtonLabel`, `ContinueRebaseButtonLabel`, `SkipCommitButtonLabel`, `Abort*ButtonLabel` and `getGitRebaseBaseSha` (`docs/EVIDENCE.md` sections 10 and 12). Task T20.
- Limits: Source keeps the commit message box during a merge. GitNeat hides it, and "Commit and Merge" uses the default merge message (`commit --no-edit`).
- Limits: Source reads the merge base name from the HEAD branch shorthand. GitNeat shows the branch name, or the short sha if HEAD is detached.
- Decision: If `rebase --continue` or `rebase --skip` stops on the next commit with conflicts, the action succeeds. The check is `REBASE_HEAD` plus unmerged index entries. The WIP panel then shows the new conflicts and no error toast.
- Decision: Continue and Skip of a rebase and Abort of any operation write no undo entry. An undo would move HEAD to a commit inside the stopped rebase.
- Limits: The app was checked by hand in T20 (rebase with two conflicting commits, merge with two conflicting files). The Rust test `operation_info_names_branches` covers a conflicted merge and rebase.

## D76. Checkout with local changes

- Decision: A failed checkout does not offer to stash. Source does the same (`docs/EVIDENCE.md` section 12). The task text asked for a prompt. The Source bundle has none.
- Decision: The actions `checkoutRef` and `checkoutRemote` change the git error "Your local changes ... would be overwritten by checkout" to "1 conflict prevents checkout." or "{n} conflicts prevent checkout." with the line "Commit, stash, or discard your changes first." The toast title stays "Checkout Failed". Undo and redo of a checkout show "{n} conflicts prevent undo checkout." only.
- Decision: `checkoutCommit` stashes first if the working tree has changes (`git stash push --include-untracked`). The message is `Auto stash before checking out "HEAD"`.
- Decision: `checkoutRemote` follows `calculateCheckoutDecision`. No local branch: create it with `--track`. Same sha: `git switch {local}`. The local branch tracks the remote branch and is an ancestor of it: stash with `Auto stash before checking out "{remote branch}"`, then `git switch -C {local} {remote}`. Otherwise the action returns `needs-confirm:remote-diverged`. `src/actions.ts` then asks "A local '{name}' already exists." with a branch name input, "Create Branch Here", "Reset Local to Here" and Cancel. The retry sends `mode` and `newName`. Create runs `switch -c {name} --track {remote}`. Reset stashes and runs `switch -C`.
- Decision: If another worktree holds the local branch, `checkoutRemote` runs in that worktree (`inWorktree`) and then opens it as a tab. The ancestor case resets without a prompt, even if the shas are equal. Otherwise the prompt reads "A local '{name}' already exists in a worktree." with the "Open Worktree and ..." button labels. `openRef` in `src/actions.ts` handles the double click on a ref. A local branch that another worktree holds opens that worktree.
- Reason: Source `autoStash`, `calculateCheckoutDecision`, `checkoutRefOrOpenWorktree` and `gitCheckoutAndUpdateHead`. Task T21.
- Rules: Undo does not restore an auto stash. Source does the same.
- Limits: The conflict count comes from the tab-indented lines of the git error. Untracked file conflicts keep the git text, as in Source.
- Limits: No manual check in the app. The comparison tests cover the actions and the prompts. The Tauri window was not started in this task.
- Limits: Compared live in the twenty-fourth pass (D253). The conflict count, the autostash and the Undo text match. Two toast differences are closed there.

## D77. Graph columns and column settings

- Decision: The graph has the columns Branch / Tag, Graph, Commit message, Author, Date / Time and Sha, in this order. The headers read BRANCH / TAG, GRAPH, COMMIT MESSAGE, AUTHOR, COMMIT DATE / TIME and SHA, as in the Source strings.
- Decision: A gear button at the right end of the header and a right click on the header open the column settings menu. The menu lists the six columns with a check mark. A click shows or hides a column. The last visible column cannot be hidden. The menu then has "Reset columns to default layout" and "Reset columns to compact layout", and the "Show commit description in graph" submenu (D58).
- Decision: The Date / Time cell uses `Intl.DateTimeFormat` with `dateStyle` short and `timeStyle` short. The Sha cell shows 6 characters. The Author cell shows the name. At the minimum width of 32 px it shows the initials in a circle, as Source shows an avatar.
- Rules: The width limits are Source limits. Branch / Tag 32 to 300. Author 32 to 175. Date / Time 50 to 175. Sha 50 to 100. The default widths are Branch / Tag 130 (a stored width stays), Author 130, Date / Time 130 and Sha 100. The visible flags and widths are keys of `layout` (D55). The columns after the message have the resize handle on the left edge.
- Rules: Compact layout hides Date / Time, sets Branch / Tag and Author to 32 px, and sets the Graph width to 150 px. Default layout shows all columns and sets the Graph width to automatic.
- Reason: Source `graphZoneMetaData` and `popupGraphHeaderContextMenu` (`docs/EVIDENCE.md` section 11). Task T22.
- Limits: The Changes column is not built (it needs `--shortstat` for each commit). The column order is fixed, and the user cannot drag a header. The commit message column fills the free width, so it has no resize handle. The menu has no "Compact Graph Column" item, because GitNeat has no graph column mode. Source sets the Sha default to 130 and the maximum to 100. GitNeat uses 100. The visible flags are for the app, not for each repository. Source saves the visibility in the profile and the widths for each repository.
- Rules: At the minimum width of 32 px, the Branch / Tag header shows no label, as the Author header does. Found in the T22 app test.
- Limits: The time break pill (`7 months ago`) sits at the right edge of the row and covers part of the Sha cell. The T22 app test checked the columns in the Tauri window.

## D78. Lazy commit loading

- Decision: `RepoView` keeps the commit limit in a ref. It starts at 2000 (D7) and grows by 2000. `GraphView` calls `onLoadMore` when the scroll bottom is within 20 rows of the last row and `hasMore` is true. `hasMore` is true if the loaded commit count is at least the limit. `onLoadMore` runs `load` again with the new limit. A second call waits until the load ends.
- Reason: Source loads commits lazily near the bottom (`docs/EVIDENCE.md` section 11). Task T23.
- Rules: GitNeat shows no "Displaying N commits" footer. Source shows the footer only if lazy loading is off, and its default is on. GitNeat has no setting to turn lazy loading off. The task text asked for the footer, but parity follows the bundle.
- Limits: Each step loads the whole log again, with the larger limit. Source loads pages of 200. A page of 2000 keeps the number of reloads low. A repository with 100000 commits reloads 50 times to reach the end. No manual check in the app: the Tauri window was not started in this task.
- Superseded in part by D81: a step appends a page of 200 commits and does not reload the log.
- Superseded in part by D84: the footer shows if lazy loading is off, and the first load count is the setting.
- Limits: Compared live in the twenty-fourth pass (D257). The trigger distance changed there.

## D79. Search has no filter mode

- Decision: GitNeat does not add a filter mode to the graph search. The search dims the rows that do not match, as in D62.
- Reason: The Source app never sets `searchMode` on the graph. The search runs in "normal" mode and dims rows (`docs/EVIDENCE.md` section 11, search mode). The filter mode of the graph package is not reachable. The task text described it from the package code. Task T40.
- Rules: A dimmed row that is selected or hovered uses `--text-dimmed-selected` (rgba(255,255,255,0.5)). Other dimmed rows use `--text-dimmed`. Source uses the same two colors.
- Limits: The Source author and team filter (`CommitFilter-FilterPlaceholder`, the Filter icon in the graph header) is not built. It uses the same dim path. No manual check in the app. `--filter-match` is not used, because Source does not use it.

## D80. Portable Windows build

- Decision: CI zips `rust/target/release/gitneat.exe` and an empty `portable.txt` into `gitneat-portable-windows.zip` on the Windows job. The zip goes to the same artifact as the installers, so the release job publishes it.
- Rules: `user_data` in `rust/app/src/store.rs` picks the state folder in this order. First `GITNEAT_USER_DATA`. Then the folder of the exe, if `portable.txt` is there. Then the app data folder.
- Reason: The user asked for this task. Source has no portable build, so there is no Source evidence. Task T43.
- Limits: The exe needs the WebView2 runtime on the machine. The zip does not bundle it. The portable build has no updater. The zip step was not run locally: only the Windows CI job runs it.

## D81. Commit pages

- Decision: A load more step appends a page of 200 commits. The `load_commits` command takes `skip`, `limit` and the lane state. It returns the page commits, the page rows and the new lane state. `layout_from` in `rust/graph/src/port.rs` starts from the given lane state. `RepoData.lanes` holds the lane state after the first load. `RepoView` keeps the lane state in a ref and appends each page to `data.commits` and `data.rows`. A refresh reloads from the top with the loaded count.
- Reason: Task T44. The step of 200 is the Source step (`pagedLazyLoadCommitCount`). Source reloads the full list on each step (`docs/EVIDENCE.md` section 11, page step). GitNeat appends instead, because a full reload for each step of 200 is too slow for a large repository. The rows are the same as one load with the larger count.
- Rules: The page skips log commits only. Stash rows do not count. A stash row goes before its base commit in the page that holds the base. The WIP row is only in the first load. `hasMore` is true if the last load or page returned a full count. A page does not start while a full load runs. A page result is dropped if a full load started after the page.
- Rules: The settings `enableCommitsLazyLoading` and `maxCommitsInGraph` exist since D84.
- Limits: Each page walks the full history to sort it by date (gix) or lets `git log --skip` walk the skipped commits (cli). The page time does not grow with the loaded count: about 190 ms (gix) and 220 ms (cli) per page on a repository with 100000 commits and a merge every 50 commits. A cache of the sort order can remove this cost. The page reads the refs again, but returns no refs, so a ref change shows only after the next refresh. No manual check in the app: the Tauri window was not started in this task.
- Limits: Compared live in the twenty-fourth pass (D257). The trigger distance changed there.

## D82. Favorites, repository aliases and recent management

- Decision: The saved state has `favorites` (paths, in the order added) and `aliases` (path to name). An alias belongs to the repository path, not to the tab. The tab title is the alias or the folder name. The old `title` of a tab moves into `aliases` when the state loads.
- Decision: The NEW tab shows a "Favorite" section with the first 8 favorites and a "Recent" section with all recents. A row shows the alias or the folder name and the path. A row has a context menu with "Add to favorites" or "Remove from favorites", "Rename" and "Remove from recent". A recent row has an x button. The "Recent" heading has "Remove all". The search matches the alias, the name and the path, and shows if favorites plus recents number more than 10.
- Decision: The tab context menu has "Add to favorites" or "Remove from favorites". "Rename tab" opens a prompt with the button "Save alias". An empty alias, or the folder name, clears the alias.
- Decision: The repository breadcrumb menu has the header "Favorites" with the first 9 favorites and the hints Cmd+1 to Cmd+9. It has the header "Recently opened" with 4 recents that are not favorites. It ends with "View all repositories", which opens a NEW tab.
- Decision: The command `missing_paths` returns the paths that are not folders. The NEW tab marks those rows with "Repo is unreachable and may have been deleted".
- Reason: Source `NewTabView`, `getAlias`, `RepoManagement-removeRecentRepo`, `removeAllRecentRepos`, `RepoManagement-RepoIsUnreachable`, `RECENTLY_OPENED_BREADCRUMBS_LIMIT` and `RenameTabPrompt-MessageRepo` (`docs/EVIDENCE.md` section 9). Task T24.
- Limits: Cmd+1 to Cmd+9 still switch to tab N, as in D51. The hints show the favorite number only. The evidence does not show a favorite shortcut. The recent list holds 100 paths. Source has no visible cap. The Repo Management tab, with its groups and per-repository fetch and pull, is not built. No manual check in the app: the Tauri window was not started in this task.

## D83. Native app menu and zoom

- Decision: On macOS, `rust/app/src/appmenu.rs` builds the app menu and `lib.rs` sets it. The menus are the product menu, File, Edit, View, Window and Help. Tabs and Favorites are submenus of Window, as in Source. A custom item has the id prefix `app:`. The menu event handler emits the event `app-menu` with the id. `App.tsx` runs the action for the id in `runMenu`.
- Decision: The tab and zoom shortcuts of `App.tsx` call the same `runMenu`. On Windows and Linux, which have no menu, the key handler stays the only path. On macOS the menu accelerator takes the key first.
- Decision: Zoom has six steps: 0.8, 0.9, 1, 1.1, 1.2 and 1.3. Cmd or Ctrl with =, - and 0 increase, decrease and reset it. The value is saved in `layout.zoom` (D55). `setZoom` in `src/tauri-api.ts` calls the webview zoom. The status bar shows the value.
- Reason: Source `app menu` template and `ZOOM_FACTORS` (`docs/EVIDENCE.md` section 9). Task T25.
- Limits: Windows and Linux had no menu bar at the time (D102 adds one). Undo and Redo have no accelerator in the menu, so Cmd+Z stays with the repository handler in `RepoView.tsx` and with the text fields. T46 (D102) later added Preferences, Open Repo Management, External Editor, Command Palette, Keyboard Shortcuts, Open Tabs List, the panel toggles and a menu bar for Windows and Linux. The terminal panel item is still left out. T46 also gave Select Next Tab and Select Previous Tab their accelerators. The Reset Zoom accelerator Cmd+0 is an assumption. Help has only "View Support Documentation". Manual check (2026-11-19, T25 retest): the menu items File, View, Window and Help ran their actions and Cmd+=, Cmd+- and Cmd+0 changed the zoom and the saved `layout.zoom`. A second pass tested Undo, Redo (menu, Cmd+Z and Cmd+Shift+Z), Open Repo (the native dialog opens and Escape cancels), the check marks of the panel items, Select Tab 1 to 9 and Open Favorite Repo 1 to 3, and that a saved zoom returns after a restart. Not clicked: Open External Terminal, Open Repo in External Editor, Open in File Manager and View Support Documentation (they open external programs). macOS renames the item "Preferences..." to "Settings…" in the product menu.

## D84. Preferences, auto-fetch and commit loading settings

- Decision: The saved state has `settings` with `autoFetch` (minutes, default 1), `lazyLoad` (default true) and `maxCommits` (default 2000). The Preferences dialog uses `ui.prompt`. The product menu item "Preferences..." (Cmd+, , id `preferences` in `rust/app/src/appmenu.rs`) and the graph footer link open it. A value that is not valid shows an error toast and saves nothing: auto-fetch must be a whole number from 0 to 60, and the maximum must be a whole number of at least 500.
- Decision: `RepoView` loads `maxCommits` commits first, as Source does (`docs/EVIDENCE.md` section 11, first load count). If lazy loading is on, a scroll to the end appends pages of 200 (D81) up to a ceiling of 100000 commits (`COMMIT_CEILING` in `src/commitLimit.ts`, from `maxCommitsRetrievedAtOnce`). If lazy loading is off, the graph does not load more. It shows the footer "Displaying N commits. Adjust this setting in Preferences" with a link that opens the dialog. A change of `maxCommits` or `lazyLoad` reloads the graph from the top.
- Decision: The auto-fetch timer is in `RepoView`, so it runs for the active tab only, as in Source. Each tick runs "fetch all" and then reloads. A tick waits for the previous fetch to end. An error is silent. There is no failure notice, because the Source bundle has none. The task text named one.
- Reason: Task T26. Source `getDefaultSettings`, `autoFetchSaga`, `getCurrentNumberOfCommits` and `getMoreCommitsSaga` (`docs/EVIDENCE.md` section 11).
- Limits: The task text said that lazy loading stops at the maximum. Source uses the maximum as the first load count and then pages beyond it, so GitNeat follows Source. The Source Preferences also has auto-prune, default branch name and remember tabs. GitNeat does not build them. The dialog is a plain prompt, not the Source Preferences view with sections. No manual check in the app: the Tauri window was not started in this task.

## D85. Auto-prune, default branch name and remember tabs

- Decision: `settings` has three more fields: `autoPrune` (default true), `defaultBranch` (default empty) and `rememberTabs` (default true). The Preferences dialog (D84) shows them.
- Rules: The `pull` and `fetchRemote` actions take `prune`, which is true if absent. A fetch adds `--prune` if it is true and `--no-prune` if it is false, as the Source `-c fetch.prune` argument does. A pull does the same, because Source reads the setting in the pull saga. `Ctx.prune` carries the setting, and auto-fetch passes it.
- Rules: The `init` action takes `branch`. A non-empty name runs `git init -b <name>`. An invalid name makes git fail, and the user sees the git error. Clone does not use the setting, as in Source.
- Rules: If `rememberTabs` is off, the app drops the saved tabs when the state loads and opens one NEW tab. The closed tab list stays.
- Reason: Task T26b. Source `autoPrune`, `init.defaultBranch` and `rememberTabs` (`docs/EVIDENCE.md` section 11).
- Rules: The dialog uses the Source English labels and help texts, with "Initial Commits in Graph" for `maxCommits`. The default branch input uses the git name check of the prompt dialog (no space, no leading dash, none of `~^:?*[\` and no `..`). An empty value or "main" saves as empty, as in Source.
- Limits: GitNeat does not write `init.defaultBranch` to the global git config, which Source does by default when `keepGitConfigInSyncWithProfile` is on. A write would change `git init` in the terminal of the user without a clear sign. GitNeat passes `-b` for its own init only. Source checks the name with `Reference.isValidName`. GitNeat uses the prompt rule, and git has the last word. "Show All Commits in Graph" is not built. Manual check (2026-11-19, T26b test): with Auto-Prune on, Pull removed a remote branch that was deleted on origin. With Auto-Prune off, Pull kept it. The Init dialog started with the saved default branch "trunk" and `git init` made `refs/heads/trunk`. With Remember tabs off, the app started with one NEW tab after a restart. A second pass tested Repository Management: the group Fetch removed two stale remote branches with Auto-Prune on, and the group Fetch and Pull kept a stale remote branch with Auto-Prune off. The Init dialog showed "Invalid branch name." for "bad name" and disabled Create Repository.

## D86. Commit options: push after committing and skip hooks

- Decision: The `commit` action takes `noVerify`. If it is true, the action adds `--no-verify` to `git commit`. The command `has_commit_hook` returns true if the hooks folder holds `pre-commit` or `commit-msg`. The command reads the folder with `git rev-parse --git-path hooks`, so `core.hooksPath` applies.
- Decision: The commit box in `DetailPanel.tsx` has a "Commit options" toggle. It shows "Push after committing" and, only if a hook exists, "Skip Git hooks". The button label adds " and Push" and " (Skip Hooks)".
- Decision: `commit` in `src/actions.ts` pushes the current branch with `push` after a successful commit. A failed commit does not push.
- Decision: The two checkboxes hold a pending value in the component. The pending value resets on app start and after a tab change, as in Source (`PendingCommitOptionsPartialSet`). A checkbox shows `pending ?? default`.
- Decision: `RepoPrefs.commitDefaults` (`push`, `skipHooks`) holds the default of each repository, false at first. The app menu item "Repository Preferences..." (id `repo-preferences`) opens a dialog with "Push after each commit" and "Skip git hooks by default when committing". The dialog acts on the active tab.
- Reason: Task T27. Source `CommitDetailPanel-CommitOptions`, `defaultCommitOptions`, `CommitPreferences-DefaultPushAfterCommit` and `CommitPreferences-DefaultSkipGitHooks` (`docs/EVIDENCE.md` section 10).
- Limits: Only `pre-commit` and `commit-msg` count as hooks, because `--no-verify` skips only these two. Source has a full repository Preferences view with more sections and a Git hooks path setting. GitNeat has only the two commit defaults, in a plain dialog, and no menu item on Windows and Linux (D83). The push uses the normal push flow, so its prompts and force warnings apply. No manual check in the app: the Tauri window was not started in this task.
- Limits: Compared live in the twenty-fourth pass (D259).

## D87. Stash detail and partial stash

- Decision: The right panel shows a selected stash with the header "stash: sha", the buttons Apply, Pop and Delete, and the message box. A click on the message box opens the inline editor. Update Message calls `editStash` with the new text.
- Decision: The action `stashPaths` runs `git stash push --include-untracked -- paths`. The file menu of an unstaged or staged file has "Stash file". `stashPaths` in `src/actions.ts` asks a danger confirm first and adds the old path of a renamed file.
- Decision: `stashApply` and `stashPop` in `src/actions.ts` refuse with an error toast if a file is staged. If unstaged or untracked files exist, they ask a confirm first.
- Reason: Task T28. Source `PartialStashSelectedPaths`, `StashThisFile`, `Stash-ApplyWithUncommittedChangesPrompt` and `AmendStashMessageTip` (`docs/EVIDENCE.md` section 12).
- Decision: The unstaged and staged file lists support multi-select. Cmd or Ctrl click toggles a file. Shift click selects a range in the same list. A right click on a selected file with 2 or more selected shows only "Stash N files" (`count` in the `wip` menu argument). A plain click opens the file and clears the selection.
- Decision: "Stash file" and "Stash N files" use the commit box text (summary and description) as the stash message, as Source passes `pendingCommitMessage`. After the stash, the commit box and the selection clear (`resetPendingCommitMessage`).
- Decision: `load_commit` adds `untracked` (the file names of the third parent) for a stash that holds untracked files. The right panel lists them as added files. A click opens the diff of the third parent against nothing. A stash shows only its first parent.
- Decision: `RepoView` closes the open diff of a WIP file when the file leaves the status list, for example after a stash or a discard. A file open in a view (blame, history, file) or in the merge tool stays open.
- Limits: Source stages all files and then runs `git stash push` without `--include-untracked`, so untracked files sit in the stash commit. GitNeat keeps `--include-untracked` and reads the third parent. The Tauri window was not started for D87 and D88.

## D88. File menus for the WIP lists and for stash files

- Decision: The file menu has a `panel` mode for the unstaged and staged lists. It shows Stage or Unstage, Discard, Ignore, Stash, "Create patch from file changes", Open and Show. With 2 or more selected files, the labels become "Stage N files", "Unstage N files", "Discard N files", "Ignore N files", "Stash N files" and "Create patch from changes in N files". The menu without `panel` stays as before (conflicted files).
- Decision: Discard works for staged files. A staged new file is removed with `git rm -f`. A staged modified file is restored with `git checkout HEAD`. A staged rename removes the new path and restores the old path. Discard asks a confirm first.
- Decision: The action `ignorePaths` appends the lines to `.gitignore` if they are not there. The single menu has the submenu Ignore with the file, the extension (`*.ext`) and the parent folder (`folder/`). The prompt has "Ignore" and, for a tracked file, "Ignore and Stop Tracking" (`git rm --cached`). A selection with `.gitignore` hides the item. Special characters in a path get a backslash.
- Decision: The action `workPatch` builds a patch of the selected files against HEAD (the empty tree without HEAD). It adds untracked files with `git diff --no-index`. It fails with "Working directory has no changes" for an empty patch. The file name is `Changes-On-<short sha>.patch`, or `diff.patch` without HEAD.
- Decision: The file list of a selected stash supports multi-select. The menu has "Apply stashed file" or "Apply N files from stash". The action `stashApplyFiles` restores each file into the working tree with `git restore --source`, from the stash or from its third parent. A file that the stash removes is deleted. It uses the same staged and uncommitted checks as Apply (D87). A renamed file also restores its old path.
- Reason: Task T28. Source multi-select file menu (R 2576997), `ignoreMultipleFiles`, `promptShouldUntrack`, `savePatchForWorkDir`, `getDefaultFileName` and `CherryPickNFilesFromStash` (`docs/EVIDENCE.md` section 12).
- Limits: Stage, Unstage and Ignore have no undo, as in Source (D89). The file menu hides Open and Show for a file that is not in the working tree, as Source does.

## D89. Undo and redo of discarded changes

- Decision: The actions `discardFile`, `discardFiles` and `discardAll` save the discarded state first. They write the working tree of the affected paths into a temporary index, then create a commit object with `git commit-tree` and no reference. The record of the undo stack holds `discard: { sha, paths }`, with the paths that differ from HEAD.
- Decision: Undo of a discard first stashes local changes on those paths with the message "Auto stash before Undo Discard changes". Then it restores each path from the snapshot with `git restore --staged --worktree`. A path that the snapshot lacks is removed. Redo restores each path from HEAD, or removes a path that HEAD lacks.
- Decision: The undo of a discard skips the HEAD check of D13, because HEAD does not change.
- Reason: Task T28. Source `UndoInvalidButtonTooltip` ("Only commit (with a parent), checkout, and some discard operations are currently supported"), `gitApplyDiscardedChanges` and `StashMessage-UndoRedo-DiscardAllChanges` (`docs/EVIDENCE.md` section 12).
- Limits: The snapshot commit has no reference, so `git gc` can delete it after the prune period. Undo then fails with a git error. Source shows "Undo information is missing". Ignored files are not saved, because discard does not remove them. The stack is lost when the tab closes (D13). "Ignore and Stop Tracking" for an extension or a folder removes all tracked matches from the index, as Source does (`removeAll` and `removeDirectory`).

## D90. Credential and SSH passphrase prompts

- Decision: The app runs a local TCP server on `127.0.0.1` with a random port and a random token (`rust/app/src/askpass.rs`). `run_git` sets `GIT_ASKPASS`, `SSH_ASKPASS` and `SSH_ASKPASS_REQUIRE=force` to the app executable. It also sets the port, the token and an id for each git command.
- Decision: If `GITNEAT_ASKPASS_PORT` is set, the app executable runs as the askpass helper. It sends the prompt to the server, prints the answer and exits before Tauri starts. A cancel gives exit code 1, so git fails with its normal error.
- Decision: The server reads the prompt as Source does: "Username for", "Password for" and "Enter passphrase for key". It emits the event `askpass` to the webview. `askCredentials` in `src/App.tsx` shows the Source form and calls `askpass_reply`. Other prompts, for example the SSH host key question, show the prompt text with one input.
- Decision: The server keeps answers in memory for 30 seconds, with the key kind and URL. "Remember me" keeps the answer until the app quits. The answers never go to the saved state file. A user name form answers the next password request of the same command.
- Decision: If a command fails with an authentication error, the server removes the answers that the command used. The next prompt for that URL shows "Invalid credentials for {0}. Please try again: ". If the same command asks for the same passphrase again, the prompt shows "Incorrect passphrase for SSH key '{0}'. Try again:".
- Decision: Only one prompt shows at a time. The dialogs in `src/ui.tsx` wait in a queue, so a prompt does not replace an open dialog.
- Reason: Task T29. Source askpass flow (`docs/EVIDENCE.md` section 12).
- Limits: "Remember me" does not keep the answer after a restart. Source stores it on disk. A git credential helper, for example `osxkeychain`, keeps credentials across restarts, because git calls the helper before the askpass helper and stores the answer after a success. Source also has SSH key settings and hosting service integrations. GitNeat uses the normal SSH config and agent. A prompt waits 10 minutes, then counts as a cancel. A test ran a real `git fetch` against a local server with basic authentication, through the app executable as the helper. The Tauri window was not started, so the dialog was not checked by hand.


## D91. Image diff

- Decision: The command `load_images` returns the old and the new image of a file as base64 data with a MIME type. It reads a commit or index version with `git show` and the working tree version from disk. The extensions are tif, jpeg, jpg, png, gif, webp and bmp, in any letter case.
- Decision: The diff view shows an image file as the New image box first and the Old image box below it. A side that does not exist, for example the old side of an added file, has no box. Each image scales down to the panel width.
- Decision: If the old image exists, the New image header has an overlay button with the tooltip "Diff overlay old image". The overlay shows the old image on the new image, inverted and at 50% opacity. The user drags it. It starts at 10 px, 10 px.
- Decision: The mode, whitespace, wrap and navigation buttons stay disabled for an image file.
- Reason: Task T30. Source `DiffImage-OldImage`, `DiffImage-NewImage`, `DiffImage-ShowDiffOverlay`, the `isImageExtension` list and the `diff-image` styles (`docs/EVIDENCE.md` section 12).
- Limits: A side larger than 10 MB (Source `maxLoadFilesize`) has no image. If both sides are missing, the view shows "Binary file". Source matches the extension in lower case only. GitNeat also accepts upper case. The overlay does not scale with the window as Source does during a drag. The Tauri window was not started: the build and the tests passed, and the Rust test `images_load_from_commit_and_disk` covers the loader. The web view decides which formats it can draw, so tif can fail to show outside macOS.
- Limits: Compared live in the twenty-fourth pass (D255). The image toolbar and File View differed and are fixed there.

## D92. Open in external diff or merge tool

- Decision: The actions `openDiffTool` and `openMergeTool` (`rust/app/src/actions/tools.rs`) run `git difftool -y` and `git mergetool -y` with the tool from the git config. The diff tool is `diff.tool`, or `merge.tool` if `diff.tool` is not set, as `git difftool` does. If no tool is set, the action fails with the Source text "There is no diff tool configured in your settings" or "There is no merge tool configured in your settings".
- Decision: The diff source follows Source. A commit file runs the commit against its first parent, or against the empty tree for a root commit. A stash file that has no old side uses the empty tree. A staged file runs `--cached`. An unstaged file runs against the index. An untracked file runs `--no-index` against the null device. The action also accepts a parent sha, so a later compare view can pass two commits.
- Decision: The file menu shows "Open in diff tool" first in the open group, or "Open in external diff tool" if a tool is set. The item shows for a missing file. A conflicted file shows "Open in merge tool", "Take current ({0})", "Take incoming ({0})" and "Mark resolved" in place of Stage. Take current runs `git checkout --ours` and Take incoming runs `git checkout --theirs`, then `git add`. {0} is the branch from the operation info, or the short sha, or "Applied patch or stash".
- Decision: Cmd+D (Ctrl+D) opens the open file in the merge tool if it is a conflict, and in the diff tool otherwise. With no open file it shows the Source error toast.
- Decision: The calls do not use the busy overlay of the task runner, because a GUI tool runs until the user closes it. A failure shows a toast titled "Failed to open diff tool" or "Failed to open merge tool". After the merge tool the view refreshes.
- Decision: The WIP row stays while a merge, rebase, cherry-pick or revert is in progress, even if the status list is empty. A merge tool can resolve a file to the same content as HEAD. The row then still holds the "Commit and Merge" and "Abort Merge" buttons. The graph lanes in `load.rs` and `load_gix.rs` and the `hasWip` check in `src/RepoView.tsx` use the same rule.
- Decision: The merge editor closes when its file is no longer in the conflicted list, as Source does (EVIDENCE.md section 12). This holds after the merge tool, Mark resolved, Take current, Take incoming and Mark all resolved. The check is in `src/RepoView.tsx`.
- Reason: Task T31. Source `OpenInDiffTool`, `OpenInMergeTool`, `openActiveFile` and the diff tool sagas (`docs/EVIDENCE.md` section 12).
- Limits: GitNeat has no External Tools preference page and no list of known tools. It uses the git config, which is the Source choice "git config default". The user sets `diff.tool`, `merge.tool` and the tool commands with `git config`. A GUI app on macOS can start with a short PATH, so a tool in a user folder may not start. A renamed file opens as a new file, because the menu has no old path. The menu shows the item for a missing file, as Source does. The Tauri window was not started: the Rust tests run a fake tool through `git difftool` and `git mergetool`, and the menu comparison tests pass.


## D93. Multi-select and compare view

- Decision: Cmd/Ctrl-click and Shift-click select several rows, as before. The selection can now include the WIP row. A selection of fewer than two rows is a normal single selection. Stash rows stay out of a range.
- Decision: With two or more rows selected, the right panel shows the compare view (`CompareInfo`). The header is "commit: {sha}" for one commit and the WIP, and "{N} commits selected" otherwise. The title and the card list follow Source. Each card shows author, date, short sha and subject. The WIP card shows the number of changes.
- Decision: The command `load_compare` returns the changed files. Each file has `base`, `head` and `untracked`. Two commits give `git diff older newer`. One commit and the WIP give `git diff commit` plus the untracked files. Any other selection merges the diff of each commit against its first parent, in commit date order, and the WIP diff against HEAD last. A merged file takes its old side from the oldest commit that changed it and its new side from the newest, as `Diff.merge` does. A file that one commit adds and a later commit deletes is not listed.
- Decision: A compare file opens with the source `commit` (sha = head, parent = base), `worktree` (new, base commit against the working tree) or `unstaged` for an untracked file. A root commit uses the empty tree as base. The tool action `openDiffTool` accepts `base` for the `worktree` source.
- Reason: Task T32. Source `getDiffBetweenTwoCommits`, `getDiffBetweenMultipleCommits`, `getMultiCommitDiffHeader` and `multi-commit-section` (`docs/EVIDENCE.md` section 10).
- Decision: The cards follow the selection order, as Source (`getSelectedCommits` maps `selectedShas`). The compare view has no "View all files" option, because Source shows it only for a single selected commit (`singleSelectedSha`).
- Decision: If the WIP row is selected, the context menu of several commits offers no Squash and no Drop. Source enables both only if every selected sha is droppable, and the WIP is not. Cherry pick and Copy commit shas stay and use the commits without the WIP.
- Decision: Escape clears a selection of several rows and keeps the first selected row, so the panel shows that commit again. If a file diff is open, Escape closes the diff first. Escape does nothing while an input or the editor has focus. Source has no such key (no handler found in the bundle). This is a GitNeat addition.
- Decision: A Shift-click on a graph row calls `preventDefault` on the mouse down. Without it, WebKit extends the native text selection from the earlier click and highlights the text of the rows between. The Tauri window test of T32 found this.
- Decision: The hunk button "Revert Hunk" shows in a commit diff only for a modified file. Source hides it for an added, deleted or renamed file (`RevertThisHunk`, set `ADDED`, `DELETED`, `RENAMED`, R 966916).
- Decision: The item Squash shows only if the selected commits are adjacent on the first-parent chain of HEAD, as Source (`isShaSquashable` sorts by ancestry and needs each parent to be the next selected commit). Drop shows for any selection that is in the history of HEAD. Source does not check that a commit is pushed.
- Decision: "Revert Hunk" also shows for a modified file in the compare of a commit and the WIP (source `worktree`). Source gives the compare rows the list type `COMMITTED`, so no Stage or Discard button shows there (R 1389344, 2775398, 2801140). The action runs `git apply -R -C0` on the working tree. Without `-C0`, a hunk at the end of the old file fails once the file has later lines. The earlier `--3way` flag failed with "does not match index" for a file with unstaged changes.
- Decision: A rebase counts as running only if the `rebase-merge` or `rebase-apply` directory exists. The file `REBASE_HEAD` alone does not count. Git can leave `REBASE_HEAD` after a finished rebase (seen after Squash). The stale file made the menu treat the repository as rebasing, so Squash and Drop vanished. This changes the first decision of D9: the pseudo-refs now cover only `MERGE_HEAD`, `CHERRY_PICK_HEAD` and `REVERT_HEAD`.
- Limits: Source does not follow a rename across commits either. Its `Diff.merge` joins the deltas by path, so a file renamed in a middle commit can show as a delete and an add. Source finds exact renames only (`FIND.EXACT_MATCH_ONLY`). GitNeat uses `-M`, as the single commit view does. The Tauri window was not started: the Rust test `compare_loads_files_between_commits_and_worktree` covers the loader, and the TS type check and the tests pass.

## D94. All ref pills on a graph row

- Decision: A graph row with several refs shows the first pill and "+N" as before. If the pointer is over the ref cell, an overlay list shows one pill for each ref group, up to 100. The overlay is a fixed element on the document body, so the scroll area does not clip it. The first pill stays at the row position. A mouse wheel on the cell or the overlay closes it.
- Decision: Each pill has its own context menu, double click, drag and drop target. A drop on a pill acts on that ref. The tooltip of the collapsed pill lists all labels.
- Decision: While a ref context menu opens, a mouse leave does not close the overlay for 250 ms, as Source does with `isRefContextMenuShown`.
- Decision: A local branch pill with an upstream shows the behind count and then the ahead count, each capped at "99+". The tooltip is the Source text, for example "{0} commit(s) behind {1}" and the line "Double-click to pull changes" (push if only ahead).
- Decision: The pill context menu handler calls `preventDefault` and `stopPropagation`. The `stopPropagation` call alone stops the document listener that hides the native menu.
- Reason: Task T33. Source `RefZone`, `overflow-count`, `onRefZoneHovered` and `getUpstreamIndicatorIconsAndTooltipsForRef` (`docs/EVIDENCE.md` section 11).
- Limits: The double click on a pill checks out the branch, as in Source (`onDoubleClickGraphRef` ignores the indicator). So the tooltip text "Double-click to pull changes" does not match the action. This follows Source. The Tauri window was not started: the type check and the tests pass.

## D95. Command palette

- Decision: Cmd/Ctrl+P and the Help item "Open Command Palette" toggle the palette. Cmd/Ctrl+Shift+O opens it in the Open Repo domain. The toolbar button "Actions" opens it. The tooltip is "Command Palette (Cmd + P)". Escape and a click outside close it.
- Decision: The view follows Source. A row is 40 px high and the list is 200 px high. Arrow Up and Down move the focus. Tab and Enter choose a row. A domain row shows as a chip. Backspace on an empty query removes the chip. The placeholder is the Source text of the domain.
- Decision: The top list has the domains Blame, Checkout, Delete File, Edit File, History, Open File, Open Repo, Search Commits and View File. It has these commands: Undo, Redo, Pull, Push, Fetch All, Create Branch, Rename Branch, Create Tag, Create Annotated Tag, the three Stash commands, Stage all changes, Unstage all changes, Discard all changes, Create patch from all working directory changes, Apply patch, Open in External Diff/Merge Tool, Open Repository Management Tab, Clone, Initialize a Repo, Open in File Manager, Open in default terminal, Close Tab, Perform Repo Maintenance, Settings, Toggle Toolbar Labels, Toggle Syntax Highlighting, View Working Directory Changes, Create File, Start Pull Request, Toggle Left Panel, Toggle Commit Details Panel and the three zoom commands. The labels and the hidden keywords are the Source strings.
- Decision: A command that needs a repository is not offered without one. Pull, Push and Rename Branch are not offered in a detached HEAD state. A command that Source marks unsafe for a rebase is not offered while an interactive rebase runs. The palette hides unsafe commands, as Source does.
- Decision: The domains Checkout and Search Commits use the loaded refs and commits. Source does the same: it builds the search index from the commits that the graph loads (`buildCommitSearchIndex` after `CommitsRefreshed`). The search matches the message, the sha and the author. A match selects the commit in the graph. Blame and History list the files of the HEAD commit with `loadAllFiles` and open the file at HEAD. Open Repo lists the favorites and then the recent repositories, with the alias at the right.
- Decision: Edit File, Open File and View File share one list and one action, as in Source (`getFuzzyFinderItemsByDomain` maps all three to the edit items). The list is the HEAD tree with the added, deleted and renamed working files applied (`loadWorkingDirectoryFilesFromRepo`). The action selects the WIP row if the file has unstaged changes and opens the file in the editor (`openFileWithoutDiff`).
- Decision: The file editor loads the file text when it opens in edit mode. The Edit File domain and Create File open the editor in edit mode at once, and a new Monaco editor starts with an empty model. Later text changes do not overwrite the text that the user edits.
- Decision: Delete File uses the same list. It asks "Are you sure you want to delete '{0}'?" with the buttons Delete and Cancel, deletes the file from the disk without `git rm` and shows "Deleted '{0}'". The failure title is "Delete file at path failed: {0}.".
- Decision: Create File shows a chip and an input with the placeholder "Enter a new file name". Enter creates the file and its folders (`createFile` action), selects the WIP row and opens the new file in the editor. A path outside the repository or inside `.git` fails with "Cannot open a file outside of the repository". A path that exists fails.
- Decision: Apply patch opens a native file dialog for a `.patch` or `.diff` file. The action `applyPatch` with `apply` runs `git apply` on the working tree. The toasts are "Patch applied successfully" and "Failed to apply patch".
- Decision: Perform Repo Maintenance runs `git maintenance run`. The toasts are "Repository Maintenance Finished" and "Repository Maintenance Failed".
- Decision: Toggle Toolbar Labels and Toggle Syntax Highlighting change the settings `toolbarLabels` and `syntaxHighlighting`. Both are on by default, as in Source. The Preferences dialog has the checkboxes "Show toolbar icon labels" and "Syntax Highlighting". With syntax highlighting off, the diff, file and blame views use the plain text language.
- Decision: Toggle Commit Details Panel hides and shows the right panel. Cmd/Ctrl+K does the same (EVIDENCE section 9).
- Decision: Start Pull Request opens the new pull request page of the hosting service in the browser. It supports GitHub (`/compare/{branch}?expand=1`), GitLab (`/-/merge_requests/new`) and Bitbucket (`/pull-requests/new`). Other hosts open the repository page. Source opens a pull request panel that needs a hosting account (D11 excludes accounts).
- Decision: The ranking follows Source. The fuzzy score decides in all domains. The top list and Open Repo add the frecency of the item and of the query with the Source weights and the 10 timestamp limit. The record is the layout value `palette.frecency` in the saved state. A tie in the top list sorts by prefix and label.
- Reason: Task T34. Source `FuzzyFinder`, `getTopTierItems`, `getFuzzyFrecencyFilteredItems`, `toggleFuzzyFinder`, `openFileWithoutDiff`, `deleteFileWithPrompt`, `createAndEditFile`, `runRepoMaintenance` and `openAndApplyPatchFile` (`docs/EVIDENCE.md` section 9).
- Limits: The scorer is a small subsequence scorer in `src/palette.ts`, not fuzzaldrin-plus. Orders of close matches can differ. "Open Repository Management Tab" opens the NEW tab until T45 adds the Repo Management tab. T45 also adds "Open Workspaces". T46 adds the Keyboard Shortcuts modal and its palette row. These Source rows are not added, because they need a Source account, a cloud service or a feature that GitNeat does not have: Switch Profile, Switch Theme (GitNeat has one theme), Gitflow, Configure LFS, Configure Commit Signing, Generate Commit Message, Manage Account, the cloud patch rows and the activity, error and performance logs. The Tauri window started without a panic, but no key or click was sent to the palette. The unit tests cover the scorer, the frecency, the availability rules, the file list and the pull request address. The Rust tests cover the three file actions and the patch apply.

## D96. Clone and Init modal

- Decision: One modal has the tabs Clone and Init, as the Source modal `REPOSITORY_MANAGEMENT`. The NEW tab buttons, the File menu items Clone Repo and Init Repo, and the palette rows open it on the matching tab.
- Decision: The Clone tab has "Where to clone to" with Browse, the URL, a "Full path" row and a "Shallow Clone" option. The Full path row shows the folder, the separator and a name input that has the repository name of the URL as placeholder. The button "Clone the repo!" is disabled until the folder is absolute and the URL and the name are valid.
- Decision: The shallow options are Branch to clone, Depth, Since date and Custom flags. The command `clone_repo` builds `git clone --progress` with `--single-branch --branch`, `--depth`, `--shallow-since` and the custom flags. An empty depth uses 50, the Source placeholder. The check for blocked git options also covers the custom flags.
- Decision: `clone_repo` reads the stderr of git and emits the event `clone-progress` with the percent of the line "Receiving objects". The phase "Resolving deltas" reports 100. The button shows "Cloning... {N}%". The modal ignores Escape and backdrop clicks while the clone runs. A failure shows the toast "Clone Failed" with the git error without the progress lines. A success shows "Successfully cloned repo '{name}'" and opens the repository.
- Decision: The Init tab has "Initialize in", Name, "Default branch name", a ".gitignore Template" list and a "License" list. The empty branch field uses the preference Default Branch Name, and "main" if the preference is empty, as Source. The command `init_repo` creates the folder, runs `git init -b`, writes `README.md` (`# {name}`), `LICENSE.md` and `.gitignore`, stages them and commits "Initial commit". Then the repository opens in the tab.
- Decision: The app embeds the 127 GitHub `.gitignore` templates and the 18 license texts that Source ships (`rust/app/templates/`, `rust/app/src/templates.rs`). The license tags `[email]`, `[username]` and `[year]` take `user.email`, `user.name` and the current year. The files omit the leading blank line of the Source text. This is a GitNeat change.
- Decision: The Init tab shows "Initialize with LFS" only if `git lfs version` succeeds, as Source (`isLfsInstalled`). The option runs `git lfs install --local` in the new repository.
- Decision: The last clone folder and the last init folder are saved as the layout values `clone.path` and `init.path`. The first value is the home folder. Source keeps the last init path (`repoInit.lastRepoInitPath`).
- Decision: The old actions `clone` and `init` and the TS comparison test `clone and init: rust equals ts` are removed. They compared the plain `git clone` and `git init` of the old TS code, which the modal replaces.
- Reason: Task T35. Source `CloneRepo`, `ShallowCloneForm`, `InitRepo`, `setUpInitialCommitFiles` and `git.clone` (`docs/EVIDENCE.md` section 9).
- Limits: The modal has no hosting service tabs and no SSH settings block, because D11 excludes accounts and GitNeat uses the system SSH configuration and the passphrase prompt (D90). The initial commit needs a configured `user.name` and `user.email`. If the commit fails, the repository and its files stay on disk and the toast shows the git error. The Tauri window started without a panic, but no click was sent to the modal. The Rust tests cover the arguments, the progress parse, the streaming of a real clone and the init steps. The TS tests cover the form checks.

## D97. Submodule actions

- Decision: The SUBMODULES section loads `load_submodules` (name, path, URL and the flags uninitialized, deleted, new, out of sync, dirty). `RepoData.submodules` stays a list of paths. The Rust `load_repo` is unchanged, so the TS comparison tests do not change.
- Decision: The section header has a plus button "Add a new submodule". A prompt asks for "Remote URL" and "Name/Path". An empty path uses the repository name of the URL. The action runs `git submodule add --force` and then `git submodule update --init --recursive` for the path. The toast is "Submodule Added".
- Decision: A right click on a row opens the Source menu (`submodule_menu` in `rust/app/src/menus.rs`). The groups and the availability rules are in `docs/EVIDENCE.md` section 12. Initialize and Update both run `git submodule update --init --recursive -- <path>`, as in Source. Open and a double click open the submodule in a new tab, only if it is initialized and not deleted.
- Decision: Discard Submodule Changes asks a confirm with the Source text. It runs `git reset --hard` and `git clean -fd` in the submodule, then the update. For a deleted submodule it runs `git restore` for the path, then the update.
- Decision: Edit asks for the URL. It runs `git submodule set-url` and writes the URL to `.git/config` if the submodule has a local URL. It does not run `git submodule sync`, because git refuses it while `.gitmodules` has unstaged changes.
- Decision: Commit Changes stages `.gitmodules` and the path, then commits "Added submodule {name}", "Removed submodule {name}" or "Updated submodule {name}". It asks first if other changes are staged. The commit is undoable.
- Decision: Delete asks the Source prompt with Delete & Commit, Delete and Cancel. It stages `.gitmodules`, runs `git rm -f`, and deletes `.gitmodules` if it is empty. Delete & Commit commits only the submodule path and `.gitmodules` with "Removed submodule {name}". Source commits everything that is staged. This is a GitNeat change.
- Decision: The setting "Keep submodules up to date" is on by default. It is a checkbox in Preferences. Repository Preferences has the select "Use global setting", "Enabled" or "Disabled". The effective value is `ctx.autoUpdateSubmodules`.
- Decision: If the setting is on and the repository has submodules, `runNative` runs `git submodule update --init --recursive` after a successful action that changes HEAD, and after Pull, Checkout, Merge, Rebase, Reset, Cherry pick, Revert, Apply, Pop, Continue, Skip and Abort. Undo and redo do the same. The toast title on failure is "Error updating submodules".
- Decision: Pull, pull of a branch, fetch of a remote, reset and the auto-fetch pass `--recurse-submodules` if the setting is on.
- Decision: Every checkout runs `git switch --recurse-submodules`, whatever the setting, as Source does (`switch` in `rust/app/src/actions/refs.rs`). This covers checkout of a branch, a commit or a remote branch, create branch, and undo of a checkout. A git error about a submodule gives the Source text, for one or many submodules and for the worktree case.
- Decision: Discard Submodule Changes follows `submoduleReset` of Source: restore with `--recurse-submodules`, `checkout --force HEAD` and `clean -ffd` in the submodule, then `clean -ffd` in the nested submodules.
- Decision: The commit form text lives in `src/pendingMessage.ts`, a store for each repository. The right panel reads and writes it. The text now survives a change of the selected commit. Commit Changes of a submodule puts the pending text first and adds the Source line. A successful commit clears the text.
- Decision: The row shows a short state text and the tooltip has the Source status message.
- Reason: Task T36. Source `popupSubmoduleMenu`, `getAvailableActions`, `getStatusElements` and `SubmoduleService` (`docs/EVIDENCE.md` section 12).
- Limits: Source shows the clone progress of each submodule in a toast. GitNeat shows the busy label "Adding submodule" or "Updating submodule" with no percent, because the action runner has no event channel. Source has an "Edit Submodule" panel. GitNeat uses a prompt with the URL field. A submodule URL on the local file system fails to clone with git 2.38.1 or later, as in Source, because git blocks the file protocol for submodules. The Rust tests start the real git with `protocol.file.allow=always`. The window was not driven by a click.

## D98. Left panel multi-select and drag and drop

- Decision: A click on a local branch in the left panel selects it. Cmd or Ctrl click toggles it. Shift click adds the range from the last selected branch to the clicked branch, in the visible tree order, and ignores collapsed folders. A click on a remote or a tag clears the selection. A modifier click on a remote or a tag keeps it. A selection that does not match the selected commit is cleared, which happens when the user selects another commit in the graph.
- Decision: A right click on a selected branch, with two or more selected, opens the multi menu. The menu has "Delete N local branches" (only if no selected branch is the current branch), then Show, Hide, Solo and Stop soloing for N branches. Show shows if any branch is hidden. Hide shows if any is shown. Solo shows if any is not soloed. Stop soloing shows if any is soloed.
- Decision: Delete N branches asks once, runs `git branch -D` for each branch, skips a failure and shows one toast with the count of deleted branches. A folder in the LOCAL section has a menu with "Delete N branches in folder". The folder counts every local branch under the folder path.
- Decision: Left panel branch rows (local and remote) are drag sources and drop targets. A drop opens the same menu as the graph (`dropMenu`). Like `popupRefDnDMenu`, the menu does not open if both refs have the same sha, or if it has no item.
- Decision: The drop menu has a third group with pull request items, built like `getPullRequestMenu`. The head refs are the remote refs of the dragged group. The base refs are the remote refs of the target group. One head and one base give "Start a pull request to B from H". Several heads or bases give the Source submenus "Start a pull request to B" and "Start a pull request from H". A dragged local branch with an upstream and no remote ref gives "Push L and start a pull request to B", which pushes and then opens the page. The items open the compare page in the browser (`compareToWebUrl` in `src/repo.ts`). A pair needs a web URL for both remotes. Source needs a connected hosting service, and GitNeat has no accounts.
- Reason: Task T37. Source `popupMultiSelectedRefsMenu`, `popupLocalRefFolderMenu`, `promptToDeleteLocalRefs`, `aa.ctrlClickHandler` and `aa.shiftClickHandler`, `getGKRefDragDropFunctions` (`docs/EVIDENCE.md` section 11).
- Limits: Source opens its own pull request panel. GitNeat opens the web page of the host. For GitLab, a pull request between two different projects has no source project in the URL. "Push and start" needs an upstream, because GitNeat reads the head ref from it. The delete has no event with the progress of each branch. The window was not driven by a click, because the menus are native. The Rust unit tests cover the menu labels. The Rust and TS comparison tests do not cover the new menus, because the frozen TS reference has no such menus.

## D99. Compare commit against working directory

- Decision: The commit context menu in the graph has the item "Compare commit against working directory". It sits in its own group after the copy items and before the tag items. It shows only if the WIP row exists, that is, if the working tree has changes. The left panel never shows it, because the left panel opens the ref menu.
- Decision: The item selects the commit and the WIP row together, in that order. This opens the compare view of D93 with one commit and the WIP. The title is "Viewing diff between a commit and the WIP". The file list and the diff open through `load_compare` and the `worktree` source. No new loader or `DiffSource` kind is needed.
- Decision: The user leaves the compare with Escape or by a click on one row. This is the exit of D93. The right panel then shows the selected commit again.
- Decision: If the working tree becomes clean while the compare is open, the WIP leaves the selection and the panel shows the commit.
- Reason: Task T42. Source `ContextMenu-CompareAgainstWorkingCopy` with the condition `getMaybeWipNodeType` and `!inLeftPanel` (`docs/EVIDENCE.md` sections 1.1 and 2.8). The task text said no compare view exists. D93 added it after the task was written.
- Decision: A file diff opened from the compare closes first on Escape. The compare stays. The diff view marks the key event as handled with `preventDefault`. The compare handler skips handled events. Before, one Escape closed both, because React re-rendered between the two listeners and the compare handler saw no open diff. The Tauri window test of T42 found this.
- Limits: The group appears in the single branch case too, as in Source where group Do follows group Fo. The Tauri window was not started. The Rust and TS menu tests, the type check and the comparison tests pass.

## D100. Repo Management tab and local workspaces

- Decision: The tab bar starts with a permanent tab with an icon and the tooltip "Repo Management". It has no close button. `State.active` is -1 for this tab. Cmd+W does nothing on it, and closing other tabs keeps it active. The File menu item "Open Repo Management" (Cmd+Option+O, id `repo-management`) and the palette rows "Open Repository Management Tab" and "Open Workspaces" open it.
- Decision: The tab shows the groups Open repositories, Favorites, Recent repositories, each workspace and All repositories, in the Source order. Each group has a count badge, Fetch, Pull with a pull option menu, and a more menu with Hide, Select All, Unselect All, Open, Close or Remove, and Change color. An action uses the checked rows, or all rows if no row is checked. The captions follow the Source count rule.
- Decision: A row shows a favorite star, a checkbox, the alias or name, the remote with its URL, and the branch with the upstream counts. A click opens the repository in a tab. The row menu has Open, Fetch, Pull, the favorite toggle, and Close or Remove for the group. A missing folder shows "Repo is unreachable and may have been deleted" and cannot open.
- Decision: The command `repo_summaries` (`rust/app/src/workspaces.rs`) runs `git status --porcelain=v2 --branch` for each path in parallel. The remote is the remote of the upstream, else `origin`, else the first remote. The "WIP summary" checkbox (layout value `repoManagement.wip`) adds the change count and scans untracked files.
- Decision: Fetch runs the existing `fetchRemote` action with the summary remote. Pull runs the existing `pull` action with the default pull mode, or the mode chosen in the menu. Fetch runs all repositories in parallel and pull runs one repository at a time, as in Source. The credential prompts (D90) wait in a queue, so parallel fetches show one prompt at a time. One task label covers the batch, and one toast with the Source text shows at the end.
- Decision: Local workspaces live in the saved state as `workspaces` (`id`, `name`, `description`, `repos`, `syncPath`). The modal creates and edits them. It has Browse Repositories (several folders, then `find_repos`), Import VS Code Workspace (`import_code_workspace`) and Clear current selection. Delete asks for the name, as Source does.
- Decision: GitNeat builds Local - synced workspaces, because Source keeps them on the machine and needs no account. A synced workspace stores `syncPath`. On each load, `find_repos` scans the folder, so new repositories show up. Add and remove of repositories are disabled for it.
- Decision: The group color, collapse and hide state live in the saved state as `groups`. The color is per group, as in Source. The task text said per repository. The choices are the default and the 10 lane colors. The toolbar has the hidden group count with "Unhide all", Collapse or Expand, and the two reset color items.
- Reason: Task T45. Source `RepoManagement`, `collapsibleSections`, `getAllReposData`, `performBatchedGitReposRemoteAction`, `localProjectToProject` and `isLocalSyncedProject` (`docs/EVIDENCE.md` section 9).
- Decision: The row button and the row menu open the repository details panel. The panel follows Source: width in the layout value `repoManagement.detailsWidth`, half the window at first, at least 600, resize at the left edge, close with the × button, Escape or a click outside. It shows the name, the path, Open repository, Open in browser (if the remote has a web address) and the README. The command `repo_readme` picks the README with the Source rule and renders Markdown with `pulldown-cmark`. Raw HTML in the README becomes text, and a link opens in the browser only for http and https. Without a README, the panel offers "Create README.md" (`create_readme`), then opens the repository.
- Decision: The external editor feature follows Source. `rust/app/src/editors.rs` has the Source editor list. `external_editors` finds an editor by a binary on the PATH or by an app bundle on macOS. `open_in_editor` starts one process for all paths if the editor supports several folders, else one process per path. The settings `externalEditor` and `externalEditorPath` hold the choice. Preferences has "External Editor" (<None>, the found editors, <Custom>) and "Editor Executable". If one editor is found and none is set, GitNeat selects it. The File menu item "Open Repo in External Editor" (Cmd+Shift+E), the palette row "Open in external editor", the group header and the rows use it. 5 or more paths ask first (`REPO_PATH_WARN_LIMIT`). Without an editor, a prompt offers "View External Editor Settings".
- Decision: The branch cell shows a branch pill, the ahead and behind arrows with the Source tooltips, and the error with a warning sign. The WIP summary counts added, modified, deleted and renamed files as Source does, and shows only counts above zero. It is on by default, as in Source.
- Decision: Every group header can be dragged to a new place. The order is the saved state value `groupOrder`, with the Source rules for missing groups.
- Decision: A workspace can have an icon. `pick_icon` copies a png or jpg file into the `icons` folder of the user data folder. The group header shows it at 16 px and the modal at 58 px.
- Decision: The folder scan has no depth limit, as `find-git-repositories`. It does not enter a repository, a hidden folder or `node_modules`, and it does not follow symbolic links.
- Decision: On macOS, `rust/app/src/shellpath.rs` reads the PATH of the login shell at start, as Source does, and sets it for the app. git, the diff and merge tools and the editors then find the programs of the user. The shell gets 5 seconds. After a timeout, the PATH stays as it was.
- Decision: The README links and images use the react-markdown scheme rule: a relative URL stays, and a URL with a scheme other than http, https, irc, ircs, mailto or xmpp becomes empty. GitNeat goes further than Source. A relative image inside the repository loads as a data URL, if it is a png, jpg, gif, webp, svg, bmp or ico file of at most 5 MB. A path that leaves the repository does not load.
- Decision: The editor buttons stay enabled without an editor, as in Source. A click then shows the prompt "There is no external editor configured in your settings".
- Limits: Cloud workspaces need an account (D11). A click test drove the window with Core Graphics mouse events. It checked the details panel with an inlined README image, Fetch (the behind count appeared), Pull (the branch caught up), the group drag (the saved order changed), the no-editor prompt, the Preferences link and the editor list (Cursor, Visual Studio Code, Xcode, Rider). Rust tests cover the editor plan, the README pick, the URL rule, the image inline, the Markdown escape, the WIP counts, the icon name check and the PATH parse.

## D101. HTML5 drag and drop in the Tauri window

- Decision: The main window calls `disable_drag_drop_handler()` in `rust/app/src/lib.rs`. GitNeat does not accept files dropped from the system, so it does not need the native handler.
- Reason: Task T45. The native file drop handler of Tauri took the drag events, so no HTML5 drag reached the page. A click test showed that the tab reorder and the Repo Management group drag did nothing. After the change, both work. The branch drag of D17 and D98 uses the same HTML5 events.
- Limits: A file dropped from Finder on the window does nothing.

## D102. App menu table, menu bar, shortcuts modal and tabs list

- Decision: `rust/app/src/appmenu.rs` holds the menu as data (`Entry`: item, check, separator, submenu, native). The macOS menu builds from it. The command `app_menu` returns it to the webview. `src/keymap.ts` reads the accelerators and `matchAccel` runs the item for a key press, on every platform. The key handler in `src/App.tsx` has no other shortcut table, except Cmd or Ctrl+Shift+O.
- Decision: The menu has the check items "Show Left Panel" (Cmd or Ctrl+J) and "Show Commit Details Panel" (Cmd or Ctrl+K). `RepoView` reports both states to `App`, and `App` sends them to the command `set_panel_checks`. With no repository tab, both items are off and disabled. The key handler of `RepoView` keeps the panel keys, so `App` skips them.
- Decision: Help has "Keyboard Shortcuts" (Cmd or Ctrl+/). Window > Tabs has "Open Tabs List" (Cmd or Ctrl+Shift+A), Select Next Tab (Ctrl+Tab) and Select Previous Tab (Ctrl+Shift+Tab). The tabs list is a popup under a chevron button at the right of the tab bar. It has the search box "Search Tabs", the groups "Open Tabs" with a close button and "Closed Recently", and Escape closes it. Enter picks the first row.
- Decision: The modal has the title with the key of the modal, the filter "Filter shortcuts (Cmd + F)" and the groups Repo Actions, Navigation, Command Palette and UI. Each row has the label and one key chip per key. Two key sets show "or" between them. The filter matches a label or a key.
- Decision (Option A for Windows and Linux): `MenuBar` in the webview shows File, Edit, View and Help above the tab bar. A click opens a native popup menu from the same table (`showMenu`, with `accelerator` and `checked` added to `MenuSpec`). File has Preferences, Repository Preferences and Exit. View has Toggle Full Screen (F11), the panels, zoom, Tabs and Favorites. There is no product menu and no Window menu. Cut, Copy, Paste and Select All use `document.execCommand`. Reason: the window has no frame, so a native menu would add a second bar. The popup opens at the pointer, so it does not align with the button.
- Decision: The tab shortcuts match with the Ctrl and Cmd keys apart. On Windows and Linux, the Favorites items have no accelerator, because Ctrl+Cmd has no meaning there.
- Reason: Task T46. Source app menu template, keymap groups (`getKeymapGroups`), the Keyboard Shortcuts modal and the tabs dropdown (`docs/EVIDENCE.md` section 9).
- Decision (keys, second pass): The modal lists every shortcut that GitNeat runs, with the Source wording. S and U stage and unstage the open file or the picked files of the working directory list. They do nothing in a text field or during a rebase. Cmd or Ctrl+Shift+Enter in the message fields stages all files and commits. J and K move the graph selection like Down and Up. Shift+J and Shift+K go to the next or previous commit on the branch. L opens the first file of the detail panel. Cmd or Ctrl+Shift+H opens the history search in the palette. Cmd or Ctrl+Shift+P toggles the palette. Stage All (Cmd or Ctrl+Shift+S) focuses the commit message, as in Source. Escape closes the open file view, as the diff view already did.
- Limits: "Next item in branch" is inferred: the up step goes to the first parent, and the down step goes to the nearest commit above that lists the selected commit as first parent (else any parent). Source shows no code for it in the bundle. Source also binds Shift+Up and Shift+Down in the graph to range selection, and H to select HEAD, through the graph package. D60 covers both. The left and right arrow keys have no action: Source `select:left` does nothing in the graph. The tab key behaviors and the autocomplete suggestions of the Source terminal are not built (D103). The macOS menu check items were not clicked by hand. The Windows and Linux menu bar was not run, because the run was on macOS. The Windows template of Source has File, Edit and View. GitNeat keeps Help there.

## D103. Terminal panel

- Decision: "Show Terminal Panel" (Control+`) shows a terminal at the bottom of the repository view. The Rust module `rust/app/src/terminal.rs` starts a PTY (`portable-pty`) with the login shell (`$SHELL -l`, `COMSPEC` on Windows) in the repository folder. The commands are `term_open`, `term_write`, `term_resize` and `term_close`. The events are `term-data` and `term-exit`. The webview draws it with `@xterm/xterm` and `@xterm/addon-fit` (`src/terminalSessions.ts`, `src/components/TerminalPanel.tsx`).
- Decision: One session belongs to one repository path and survives panel hide and tab switch. `forgetRepos` ends the session when the tab closes. If the shell ends, the panel shows "Process completed. Press any key to restart." and a key starts a new shell. A splitter sets the height, saved as `terminal` (D55).
- Decision: The panel context menu has Copy, Paste, Select All, Delete Line (Control+U), Clear and Close Terminal. Close Terminal hides the panel and keeps the shell, as the Source `toggleTerminalPanel` does.
- Decision: The menu check item "Show Terminal Panel" follows the panel. The palette has "Toggle terminal panel". Preferences has "Use In-App Terminal Instead", font, font size (12 to 72), line height (1 to 5) and cursor style. If the first is on, "Open External Terminal" (Alt+T) and the palette row "Open in default terminal" show the panel.
- Decision: On Windows and Linux, Ctrl shortcuts other than Ctrl+` go to the shell while the terminal has focus.
- Reason: Task T46. Source `View-ToggleTerminalPanel`, `TerminalContextMenu-*`, `CLIPreferences-*` and `GeneralPreferences-SourceTerminal` (`docs/EVIDENCE.md` section 9).
- Limits: Source has command suggestions and the setting "Tab Behavior" (Navigation, Enter, Ignore) over its terminal. GitNeat has neither. GitNeat has no setting "Default In-App Terminal" for Windows. The shell starts with the login flag only on macOS and Linux. The font setting applies to a new session and to a running one at the next render. The Windows ConPTY path was not run.

## D104. The webview blocks its own context menu
- Decision: `src/main.tsx` calls `preventDefault` on each `contextmenu` event, except in `input`, `textarea`, `.monaco-editor` and `.xterm`.
- Reason: Without it, the WebKit menu (Reload, Inspect Element) opens at the right-click and the native menu from `context_menu` does not show. Found in the T03 app test.
- Limits: The text fields keep the WebKit menu.

## D105. Stash message edit fixes
- Decision: The right panel shows and edits the stash message from the stash list, not from the stash commit. The Delete button of the stash panel has white text.
- Reason: The stash store command changes only the stash list message, so the panel kept the old text. The red text on the red button was unreadable. Found in the T03 app test.
- Rules: For the top stash, `stashEdit` now drops and stores. Before, the store did nothing and the drop deleted the next stash. See D72.
- Rules: A stash whose parent commit is not among the loaded commits, for example after an amend of HEAD, still gets a graph row. The row goes in by commit time and has no parent edge. Source does the same: stash rows are graph heads and a missing parent gets no edge.
- Limits: A stash list click for a stash without a graph row selects nothing, as in Source. Source edits a stash message with several git steps (`stash push`, checkout, `stash apply`, `stash drop`). GitNeat uses the stash store and drop. Both give the stash a new place at the top of the list.

## D106. The graph message column keeps 50 px

- Decision: The message cell and its header have a minimum width of 50 px. The header and the graph list clip the columns that do not fit.
- Reason: With the default widths, a graph panel of 715 px gave the message column 0 px. The headers Commit message and Author overlapped. Source sets a minimum of 50 px for the message zone (see `docs/EVIDENCE.md` section 11). Found in the T05 app test.
- Rules: The header labels do not wrap. The graph list has no horizontal scroll bar. If the message column is narrower than 120 px, `GraphView` hides the Date / Time, then the Sha, then the Author column, until the message column has 120 px. The saved column flags do not change, and the columns return when the panel grows.
- Limits: The columns Branch / Tag and Graph never hide. If they fill the panel, the message column keeps 50 px and the rest is clipped. The 120 px threshold is a GitNeat value, not a Source value.

## D107. Escape closes every prompt dialog

- Decision: The `Dialog` component in `src/ui.tsx` listens for Escape on `window`. It closes the dialog and resolves with null, as a click on the backdrop does.
- Reason: Manual test of T25. A dialog that opens from the app menu has no focus inside the form if the first field is a checkbox. The Repository Preferences dialog did not close on Escape. The old handler was on the form and needed focus inside it.
- Limits: Two stacked prompt dialogs both close on one Escape. GitNeat never stacks them today.

## D108. One Rust core, two hosts
- Decision: The Rust code has three layers. `rust/core` holds the logic and has no window code. `rust/tauri` is the Tauri host. `rust/addon` is a Node addon, and `electron/` is the Electron host. The frontend is shared. `src/bridge-api.ts` builds `window.gitneat` from a transport.
- Decision: Both hosts call `gitneat_core::commands::invoke(name, args)`. Calls that need a window stay in the host: file dialogs, popup menus, clipboard, open and reveal, panel check items, the macOS menu. The core offers the pure part, for example `resolve_repo`, `copy_icon`, `context_menu_items` and `inside_roots`.
- Decision: The core sends events through `emit::emit`. The host sets the sink with `emit::set`. The Tauri host calls `app.emit`. The Electron host sends the event to the renderer.
- Reason: The company machine blocks unsigned executables and does not allow a Rust install. An unsigned `.node` file loads, and Electron from npm runs. CI builds the addon, and the Electron bundle runs with `npm install` and `npm start`. The user also wants the Tauri app, so both hosts stay.
- Rules: `rust/app` became `rust/core`. The package is `gitneat-core`. The Tauri package keeps the name `gitneat`, so the executable name does not change. The TS tests build `-p gitneat-core --example ...`.
- Rules: The Tauri frontend transport calls one command, `dispatch`, with `name` and `args`. Before, it called one command per name.
- Rules: Window code exists twice: Rust in `rust/tauri/src/ui.rs` and TS in `electron/main.ts`. A change to a dialog or a menu goes in both.
- Limits: The Electron app has no native macOS menu and no panel check items. Windows and Linux use the webview menu bar. The Electron app has no window drag region test and no screenshot mode.

## D109. Command handlers are boxed one by one
- Decision: `commands::handler(name)` returns a function that makes a boxed future. `invoke` awaits it.
- Reason: One async function with a match arm for each of 50 commands became one future with the state of all arms. In a debug build the Tauri app ended with `thread 'tokio-rt-worker' has overflowed its stack`. The Windows main thread has 1 MB and a tokio worker has 2 MB.
- Rules: The example `rust/core/examples/action.rs` runs on a thread with a 16 MB stack. On Windows the test harness crashed with a stack overflow in its first form.
- Limits: Release builds were not affected before the change. Debug builds of the addon were not run.

## D110. Askpass in the Electron app
- Decision: At start the main process writes `askpass.cmd` (Windows) or `askpass.sh` into the user data folder. The shim runs `electron` with `ELECTRON_RUN_AS_NODE=1` and `dist-electron/askpass.js`. The core gets the shim path in the `init` call and puts it in `GIT_ASKPASS` and `SSH_ASKPASS`.
- Reason: In the Tauri app the executable is the helper (D90). Electron cannot run as the helper, because the executable is `electron`. A native helper would be an unsigned executable.
- Limits: Not tested. Git for Windows may not run a `.cmd` file as `GIT_ASKPASS`. If it does not, the prompt for a username or a password fails and git reports an authentication error.

## D111. Golden files replace the TS reference
- Decision: The tests `actions`, `menus-rust`, `load-repo` and `loaders` compare the output of the Rust code with JSON files in `test/golden/`. `test/golden.ts` holds the check function. `UPDATE_GOLDEN=1` writes the files. The folder `test/reference/` and its own tests (`graph`, `menus`) are deleted.
- Reason: The comparison with the TS reference proved the port. Since then Rust changed on purpose (D93 Squash only for adjacent commits, a rebase needs its directory and Revert Hunk in a compare runs on the working tree. D75 Abort and Continue write no undo entry). The reference did not follow, and 11 comparison tests failed. Each new decision needed an edit of a copy of the old code. The comparison also ran the slow TS side. On the Windows runner a test took 30 to 80 s, and the job passed the 20 minute limit.
- Rules: Test repositories use a fixed clock. Each `git` call in `loaders` and `load-repo` gets the next minute from 2020-01-01 as author and committer date, so the shas stay equal between runs. A path in the output of a test becomes `<root>` before the check.
- Rules: The check function adds `#n` to a key that a test uses more than once. The `diff` and `merge` tests use the Rust example `parse` in place of the TS parsers.
- Rules: Blame rows of uncommitted lines get the time 0 before the check.
- Limits: The golden tests run on macOS and Linux only. On Windows the path separators in the output differ. The Rust unit tests still run there. A golden file records what Rust does. It does not prove that this is what Source does. The evidence for that stays in `docs/EVIDENCE.md`.
- Rules: The tests no longer build a fake `git` function for `window.gitneat`. The loaders and actions do not call it (D48).
- Limits: `test/load-repo.test.ts` runs only with `GITNEAT_SLOW=1`. It starts the `load_repo` example for each fixture, variant, paging run and backend, about 600 starts. It ran more than 23 minutes on a Mac without finishing. The file `test/golden/load-repo.json` does not exist. The golden tests of `actions` also call `load_repo`, so the loader stays in use.

## D112. GitKraken is the reference for the UI
- Decision: UI work on branch `gitkraken-parity` compares GitNeat with the running GitKraken 11.9.0. Labels, order, checkbox state and colors come from the GitKraken window, not from memory.
- Rules: Hide and Solo on a remote store the marker `refs/remotes/<name>/` in the hidden or solo list. A list entry that ends with `/` matches every ref under that prefix, so a new branch on the remote is hidden too. In the menu, Hide and Solo are checkboxes. The checked state means hidden or soloed.
- Rules: The left panel section menu has Maximize this section and a checklist of Local, Remote, Worktrees, Tags and Submodules. The choice is kept in `localStorage` for each viewer. Stashes are always shown.
- Rules: GitNeat draws its own toolbar icons. GitKraken icons are Font Awesome Pro paths and are not copied.
- Limits: Cloud Patches, Pull Requests, Issues, Teams and GitHub Actions stay out (D11). Strings and menu templates are read from the GitKraken bundle and the running window. The method is in the session notes, not in the repo.
- Rules: The graph shows Branch / Tag, Graph and Commit message by default. Author, Date / Time and Sha start hidden. The column menu uses checkboxes and has Compact Graph Column.
- Rules: While a diff is open, the left panel shows as a 36 px rail. A click on the rail expands it until the diff closes.
- Rules: A commit panel shows a banner with View Changes when the working directory has changes. The WIP panel has a discard-all button, the sort and Path / Tree row, and the commit box in the order Amend, message box, Commit options, button.
- Rules: In Repository Management the remote column shows the owner taken from the remote URL.
- Rules: A commit menu offers Copy link to this commit on remote only for a commit that a remote branch contains. The check walks the loaded commits.
- Limits: The checks above were made on macOS only. GitKraken avatars are not compared. D113 covers the later work.

## D113. GitKraken parity, second pass
- Decision: Preferences is a full page, not a modal. The gear in the tab row opens it. A left list has General, External Tools, UI Customization, Editor and In-App Terminal, and for the open repository a Commit page. Each control saves at once. A number field saves only a valid value. Files: `src/components/Preferences.tsx`, `.prefs-*` in `src/styles.css`.
- Decision: The Commit page also holds the per-repository submodule update choice. GitKraken has no such page for it.
- Decision: The Terminal toolbar button toggles the terminal panel and stays highlighted while it is open. The panel sits under the graph, between the side panels, and has a 30 px header with a close button. The setting Use In-App Terminal now only controls the Open Repo in Terminal command.
- Decision: The graph search bar is a blue box at the top right of the graph with the field `find commit`, a result count, previous and next buttons and a close button. The Search toolbar button is disabled while a diff is open.
- Decision: The NEW tab page is left aligned and uses the labels Open, Clone and Create. The search field is always shown. GitKraken shows a promo column and Resources links. GitNeat omits them.
- Decision: The graph shows a faded copy of the branch pill on the selected commit. The pill comes from the nearest commit above on the same lane. A branch wins over a tag. GitKraken also shows it on hover. GitNeat does not.
- Decision: A pill shrinks and shows an ellipsis when the Branch / Tag column is narrow.
- Decision: The tag menu has the merge group, `Checkout this commit` and `Annotate <tag>`. Annotate replaces the tag with an annotated tag on the same commit (`git tag -f -a`). Fast-forward of a tag is not offered, because a tag does not move by merge.
- Decision: GitNeat does not add Apply patch to the current branch menu. It needs a file picker in both hosts and a conflict flow. Delete on the current branch stays out, because git refuses it. Push and start a pull request stays out (D11).
- Decision: The commit file menu does not get Edit file or Delete file. Open file and the external editor cover the first. The second would change the working copy from a commit view.
- Decision: The graph column keeps its lane based width. GitKraken uses 84 px. The two are equal for one lane. A fixed width would cut the lanes of a branched history.
- Decision: The menu bar row on Windows and Linux is a drag region (`-webkit-app-region: drag`, `data-tauri-drag-region`). Its buttons are not. Before, only the tab row dragged, so the top row of the frameless window could not move it. The tab row and the Electron main process had no other gap.
- Limits: After the tag menu, the capture of the GitKraken menus for the branch pill, stash row, WIP row and commit row returned nothing. The hook on `POPUP_MENU` saw no call, and no menu showed. The stash row, tag row, worktree, submodule, WIP file, multi select, drag and drop, tab, Pull caret and breadcrumb menus were not compared in this pass.
- Limits: GitKraken enabled Undo after commits made outside the app, and disabled Stash with a dirty working copy in one capture. The rule is not known. GitNeat keeps its own rules.
- Limits: GitKraken shows the stash row as the short sha and subject of the base commit. GitNeat shows the stash message.
- Limits: Windows and Linux were not run. The new CSS uses no macOS specific value.
- Limits (eleventh pass): D151 widens Preferences. D152 and D153 cover Repo Management and the Clone and Init dialogs. The NEW tab page was compared by its strings only (D159).
- Limits (twelfth pass): D162 adds the Preferences nav icons. D164 adds the activity log and the status bar buttons.
- Limits (thirteenth pass): D172 adds the commit template to the Commit page. The welcome state stays uncompared (D174).

## D114. GitKraken parity, third pass
- Evidence: A GitKraken right-click gives a `POPUP_MENU` call only after a left click in the window. Without the click, the call does not fire. The hook on `ipcRenderer.invoke` is enough. The Pull caret and the breadcrumb dropdowns are page elements, not native menus.
- Decision: The stash menu is Apply Stash, Pop Stash, Delete Stash, Edit stash message and a Hide checkbox. The Copy commit sha item is gone. GitKraken has no such item.
- Decision: The tab menu is Close tab, Close other tabs, Close tabs to the right, Alias repository and Reopen Closed Tab. The favorites item is gone. The NEW tab page keeps it.
- Decision: The Stashes section row shows the short sha and the subject of the base commit. GitKraken does the same. If the base commit is not loaded, the row shows the stash message.
- Decision: The macOS traffic lights sit at x 14 and y 20. They center on the 34 px tab row.
- Evidence: Stash is enabled with a dirty working copy and disabled with a clean one. Pop is enabled when a stash exists. GitNeat already follows both rules.
- Evidence: GitKraken builds Undo from the HEAD reflog. After a commit made outside the app, the tooltip reads `Undo Commit "<subject>"`. Redo stays disabled.
- Limits: GitNeat keeps its own Undo stack. A reflog based Undo needs a reversal for each reflog entry kind. This pass does not add it.
- Limits: The graph stash row still shows the stash message. GitKraken shows the base sha and subject.
- Limits: The WIP row menu in GitKraken holds only an AI item. GitNeat keeps Stash all changes and Discard all changes.
- Limits: The WIP file menu in GitKraken has Unstage and delete file, Edit file and Delete file, and a different order. GitNeat keeps its order and omits those items (D113).
- Limits: Not compared in this pass: worktree row, submodule row, tag row in the left panel, multi select commit menu, drag and drop menus, breadcrumb dropdowns, Pull caret, diff view header and the Windows and Linux CSS. The repository has no submodule to test. The left click in the harness opened a diff instead of the target row for these rows.
- Limits (eleventh pass): The diff view toolbar was compared and matches (D157). The Windows and Linux CSS was read (D158).
- Limits (thirteenth pass): The tab menu matches (D174). The Path and Tree toggle was not compared in GitKraken, because the toggle is a saved setting (D174).
- Evidence: The GitKraken diff header shows the path, UTF-8, an Unstage File button and a close button. The second row has Edit in Working Directory, Staged, File View, Diff View, previous and next change, three view icons and two whitespace icons.

## D115. GitKraken parity, fourth pass
- Evidence: A right-click on a left panel section header gives a native menu. Local, Remote, Stashes and Tags start with Hide all and Show all. Show all is disabled when nothing is hidden. Worktrees has no such pair. Every section menu then has Maximize this section and the section checklist. Local in the checklist is disabled.
- Decision: The Stashes section menu now follows the same pattern. Stashes is in the checklist and can hide. This replaces the D112 rule that Stashes are always shown. Hide all and Show all are enabled only when they change something.
- Evidence: The panel tag row menu says `Checkout the commit at <tag>` and has no worktree item. The tag pill menu keeps `Checkout this commit` and the worktree item.
- Decision: GitNeat follows both. The `panel` flag already splits the two menus.
- Evidence: The worktree row of the open repository has one item, `(no actions)`. A linked worktree has Open this worktree, Remove this worktree and Lock this worktree.
- Decision: GitNeat drops Copy path and Show in Finder from the worktree menu and shows `(no actions)` when the menu is empty.
- Evidence: The file menu in a commit has File History, File Blame, Open in external diff tool, Open in external editor, Open file in default program, Show in Finder and Copy file path.
- Decision: GitNeat adds Open in external editor to every file menu. The item opens the file with the editor from Preferences. Open file is now named Open file in default program.
- Evidence: The Pull caret opens a popover that only sets the default operation. It does not run a pull.
- Decision: The Pull caret menu has a disabled hint line and the four operations as checkboxes. A choice sets the default.
- Evidence: The repository and branch breadcrumbs open popovers with a search field. The branch list shows the current branch first, then branches with a worktree.
- Decision: GitNeat draws the same two popovers (`CrumbPopover` in `src/components/Toolbar.tsx`). A branch with a worktree opens that worktree. Enter picks the first match.
- Evidence: A stash row in the graph shows the short sha and subject of the base commit, in the normal text style. GitKraken shows a faded copy of the branch pill when the pointer rests on a row.
- Decision: The graph stash row uses the base text and no italics. The ghost pill follows the hovered row and the selected row.
- Evidence: GitKraken builds Undo from the HEAD reflog. A commit made by any tool enables Undo. The tooltip reads `Undo Commit "<subject>"`.
- Decision: The `lastCommit` action reads the newest HEAD reflog entry. If the entry is a plain commit, Undo resets softly to the parent. The in-app stack wins when its top entry matches the current head. Amended commits, merges and other reflog entries give no external Undo.
- Evidence: A multi select of commits shows the menu of the clicked commit plus Cherry pick 3 commits, Drop 3 commits and Create patch from commits.
- Decision: The multi select menu gets Create patch from commits. The patch holds the commits oldest first. GitNeat keeps its separate multi select menu.
- Evidence: A drag of the current branch onto another branch gives Fast-forward first, the merge and rebase items, then Reset <branch> to this commit.
- Decision: GitNeat adds the Reset item and moves Fast-forward to the top for that drag. The reset target is the dropped branch.
- Limits: GitKraken labels the merge item `Merge <current> into <target>`. GitNeat merges the target into the current branch and keeps its older label. A GitKraken merge into a non current branch needs a checkout first.
- Limits: The WIP file menu order differs. GitKraken lists the open items before Copy file path and Create patch. GitNeat keeps its order. GitNeat omits Unstage and delete file.
- Limits: The graph shows avatar photos in GitKraken. GitNeat shows initials. A worktree pill in the graph carries a worktree icon in GitKraken. GitNeat shows the local icon.
- Limits: The diff view header matches GitKraken in layout and controls. No difference was found.
- Limits: Not compared: submodule row (the repository has none), drag and drop onto a remote branch, and Windows or Linux runs. The new CSS uses no macOS value. The traffic light position applies on macOS only.
- Limits (eleventh pass): The diff header tooltips match (D157). The Windows and Linux code of the pass was read (D158). The two pane file history stays different.
- Limits (twelfth pass): D160 builds the two pane file history. The Windows and Linux gap stays (D168).
- Limits (thirteenth pass): D175 makes file history follow renames. D176 ran the Rust core tests on Linux in a container. The UI and Windows stay unrun.

## D116. GitKraken parity, fifth pass: drag and drop
- Evidence: GitKraken builds the drop menu from the ancestry of the two refs, not from which one is current. The older ref gets `Fast-forward <old> to <new>` and `Merge <new> into <old>`. Two diverged refs get no Fast-forward. The merge then runs `Merge <dragged> into <target>`. A merge drop shows no banner (D126).
- Evidence: `Rebase <dragged> onto <target>` shows when the dragged ref is a local branch. `Interactive Rebase` shows only when the dragged ref is the current branch. D136 replaces this rule. `Reset <branch> to this commit` shows only for the current branch.
- Evidence: A drop on a remote branch has no Fast-forward and no Merge. It lists the rebase items, then `Push <branch> to <remote branch>` and Reset in one group, then the pull request items. A drop of a remote branch on a local branch lists Fast-forward and Merge only.
- Evidence: Picking `Merge parity into tmp-div` in GitKraken checks out the target, merges the dragged branch and checks out the first branch again. The target branch moves. A target that another worktree holds does nothing.
- Decision: `drop_menu` takes the ancestry from `git merge-base --is-ancestor`. The ids are `ffSource`, `ffTarget`, `mergeSource`, `mergeTarget` and `rebaseOntoTarget`. The new actions `mergeInto` and `rebaseBranch` check out the other branch, run the operation and check out the first branch again. If the operation stops on a conflict, the repository stays on the other branch.
- Limits: GitKraken offers Fast-forward and Merge when the older ref is a remote branch. GitNeat omits both, because the action would write to a remote branch. The in-app Undo does not record `mergeInto` and `rebaseBranch` when the repository ends on the same branch and commit.
- Limits: The golden file `test/golden/menus.json` changed in many places. Review it when you change the drop menu.

## D117. GitKraken parity, fifth pass: WIP file menu
- Evidence: The WIP file menu has the groups change items, File History and File Blame, the open items, then `Copy file path` and `Create patch from file changes` together. An untracked file has no Discard changes and no history items.
- Decision: GitNeat moves Create patch below Copy file path. The panel menu now follows this order.
- Limits: GitKraken adds Edit file and Delete file at the end. GitNeat omits Edit file (D113). D122 replaces Discard changes with Delete file for one untracked file.

## D118. GitKraken parity, fifth pass: Undo from the reflog
- Evidence: GitKraken reads the newest HEAD reflog entry. A commit gives `Undo Commit "<subject>"`. An amend gives `Undo Commit amend "<subject>"`. A checkout gives `Undo Checkout from "<from>" to "<to>"`. A reset gives `Undo Action with reflog message "reset: moving to <target>"`.
- Evidence: A merge is not supported. The button is off and the tooltip reads `Cannot undo Action with reflog message "<message>". Only commit (with a parent), checkout, and some discard operations are currently supported.`
- Evidence: Undo of an amend, a checkout and a reset moves HEAD back to the previous reflog position. Changes in the working directory stay.
- Decision: `lastCommit` handles commit, amend, checkout and reset. The result carries a `detail` text for the tooltip. Amend and commit undo with `reset --soft`. Checkout and reset undo with `reset --keep` or a checkout. Merge entries give no Undo, as in GitKraken.
- Limits: GitKraken shows the long unsupported text as a tooltip on a disabled button. D123 adds the tooltip.

## D119. GitKraken parity, fifth pass: graph and submodules
- Evidence: A worktree branch pill carries a pine tree icon in place of the local icon. The main worktree branch keeps the local icon. A tag pill uses the branch pill style with a tag icon after the name.
- Decision: GitNeat draws its own tree icon for worktree pills and for the Worktrees section. A pill shows it for a branch that a linked worktree holds. The icon on the ghost pill follows.
- Evidence: A new submodule row shows a green plus before a layers icon. The row has no status text. The submodule menu is Commit Changes, Update, Edit, Open this submodule and Delete this submodule. The section menu is Maximize this section and the section checklist.
- Decision: GitNeat draws a layers icon and a green plus for a new submodule. Other states keep their status text. The submodule menu already matched.
- Limits: Only the new state was captured. D121 covers the other states.
- Limits: GitKraken shows an avatar on the remote part of a pill. GitNeat shows a cloud icon.

## D120. Path separators in menu handlers
- Decision: `joinPath` in `src/repo.ts` joins a repository path and a relative path with the separator of the repository path. The file menu and the submodule menu use it. Before, the code joined with `/`. On Windows this gave `C:\repo/dir/file`. Electron reveals such a path in the wrong folder.
- Evidence: The new CSS and Rust code of this pass has no macOS only value. The macOS code stays behind `cfg(target_os = "macos")` or the `mac` class. The editor launch code already checks the platform.
- Limits: No Windows or Linux run was made. `test/join-path.test.ts` covers the function.

## D121. GitKraken parity, sixth pass: submodule states
- Evidence: The Submodules section lists rows by name. A deleted folder has a red circle with a minus. A modified or out of sync submodule has two orange arrows. An uninitialized one has an orange warning triangle. An out of sync row also shows `1↓`, the count of commits that the recorded commit is ahead of the checkout.
- Evidence: The menu of a deleted row has Discard Submodule Changes and Commit Changes. A modified row has Discard Submodule Changes, Update, Edit, Open and Delete, with no Commit Changes. An out of sync row adds Commit Changes. An uninitialized row has Initialize, Update, Edit and Delete.
- Decision: GitNeat draws its own circle, arrow and triangle icons. It sorts the rows by name. The loader reads `behind` with `git rev-list --count HEAD..<recorded>` inside the submodule. A deleted row now offers Discard and Commit.
- Limits: A submodule that is ahead of the recorded commit showed no count in GitKraken, and the capture may have been stale. GitNeat shows no ahead count.
- Limits: GitKraken refreshes on focus. A right click on a row can show the menu of the previous row. The captures used a second right click.

## D122. GitKraken parity, sixth pass: merge and rebase conflicts
- Evidence: A drop of `tmp-c1` on `tmp-c2` with Merge checks out `tmp-c2` and merges. The conflict leaves the repository on `tmp-c2`. A rebase of a branch that is not current asks first: `To start the rebase, you must checkout branch "<name>". Do you want to do this now?` with Yes, Start Rebase and No. A dirty working directory adds `stash any changes and`.
- Evidence: The WIP row turns amber and reads `A file conflict was found when attempting to merge into <branch>`. A rebase uses the same words and the name HEAD. The right panel shows `Merge conflicts detected` or `Rebase conflicts detected`, then `Merging <from> into <to>` with a blue and a teal pill. A rebase uses a purple first pill and `onto`.
- Evidence: Only Conflicted Files and Resolved Files show while no unstaged file exists. The button reads Mark All Resolved in amber. The conflict icon is an orange triangle. Undo is off.
- Decision: GitNeat follows the WIP row, the header, the pills, the button and the icon. It hides the empty Unstaged section during a conflict. `isConflicted` in `src/repo.ts` is the one conflict test.
- Limits: D125 replaces the two button commit box. D126 adds the confirm banner for a rebase of another branch.
- Evidence: An untracked file in the WIP list has Stage, Ignore, Stash file, the open items, Copy file path, Create patch, Edit file and Delete file. It has no Discard changes.
- Decision: GitNeat shows Delete file in place of Discard changes for one untracked file. The item uses the existing delete action with its confirm. A selection of several files keeps Discard.
- Decision: The WIP header reads `1 file change` for one file.

## D123. GitKraken parity, sixth pass: undo, stash, parents, popover and diff header
- Decision: `lastCommit` returns `unsupported` for any other reflog entry, such as a merge. The Undo button stays off and its tooltip reads the GitKraken text. An in-app entry for the current head still wins.
- Evidence: A stash row and its left panel entry show the stash message without the `WIP on <branch>: ` or `On <branch>: ` prefix. The panel row adds a faded `on: <branch>`. A default message gives the base sha and subject. A custom message gives the custom text.
- Decision: `stashParts` in `src/repo.ts` splits the message. The graph and the panel use it. This replaces the base commit lookup of D114 and D115.
- Evidence: A merge commit shows its parents on one line as `parent: 387546,f1cd39`. GitNeat now does the same.
- Evidence: The branch breadcrumb popover lists local branches alphabetically with one branch icon. The current branch is highlighted in place. GitNeat follows. A branch with a worktree still opens that worktree. This changes D115, which saw the current branch first.
- Evidence: The diff header of a WIP file has a Stage File or Unstage File button next to the close button. The second row starts with a Staged or Unstaged tag. D114 missed both.
- Decision: GitNeat adds both. A click on the button closes the diff after the move.
- Evidence: The section menus of Worktrees, Submodules and Tags match. Cloud Patches, Pull Requests, Issues, Teams and GitHub Actions stay out (D11).

## D124. GitKraken parity, sixth pass: pill remote part and platforms
- Evidence: The remote part of a pill is a 14 px rounded square with the remote owner photo, right of the local icon. GitNeat shows a cloud icon of the same size.
- Decision: GitNeat keeps the cloud icon. A photo needs a network fetch for each remote and a stand-in image when the fetch fails. The position and size already match.
- Evidence: The new CSS and Rust code of this pass has no platform value. The menu bar, the window controls, `joinPath` and the shortcut labels check the platform already. No change was needed.
- Limits: D128 replaces the `x-terminal-emulator` call. D125 and D127 cover the commit box and the hidden stash. The avatar photos stay different (D128).

## D125. GitKraken parity, seventh pass: commit box during a conflict
- Evidence: A merge that GitKraken starts fills the summary with `Merge branch '<from>' into <to>`. The counter shows the characters left. The description stays empty. GitKraken drops the `# Conflicts:` lines. A merge that another program starts leaves the box empty.
- Evidence: A merge shows Amend previous commit, the summary and description, Commit options and two buttons. The left button reads `No Changes to Merge` and stays off until a file is staged. Then it reads `Commit and Merge`. The right button reads `Abort Merge`. After Mark All Resolved the panel shows Unstaged Files and Staged Files with the header `1 file change on <branch>`.
- Evidence: Commit and Merge commits the text in the box. The commit has two parents and the message holds the summary only. Abort Merge needs no confirm and selects the head commit.
- Evidence: A rebase shows the same box with read-only text. Line one reads `Rebasing commit <n> out of <total>`. Line two is the subject. Then follow a blank line and the `# Conflicts:` lines. The left button reads `Skip Commit`. After Mark All Resolved it reads `Continue Rebase`. The panel keeps the Rebase conflicts header and Conflicted Files (0).
- Evidence: Continue Rebase commits with the git message and strips the comment lines. Skip Commit drops the commit. Abort Rebase restores the branch. None of the three asks for a confirm.
- Decision: `load_operation` returns `summary`, `description`, `step` and `total`. A merge fills the box once, and the box clears when the merge ends. The merge button sends the text from the box to `continueOperation`. The rebase box is read-only. The two buttons sit side by side. The merge pill and the rebase pill show a branch name in place of a tag or a short sha.
- Limits: GitKraken keeps Amend and Commit options active during a conflict. GitNeat shows both and turns them off. Amend has no clear meaning while a merge waits for its commit.

## D126. GitKraken parity, seventh pass: rebase confirm banner
- Evidence: A drop of a branch that is not current, with the Rebase item, shows a bar above the window. A clean tree gives `To start the rebase, you must checkout branch "<name>". Do you want to do this now?`. A dirty tree gives `To start the rebase, you must stash any changes and checkout branch "<name>". Do you want to do this now?`. The buttons are Yes, Start Rebase and No.
- Evidence: No closes the bar and changes nothing. Yes on a dirty tree stashes with the message `Auto stash before rebase of "<name>" onto "<onto>"`, checks out the branch and rebases. The repository stays on the rebased branch. The stash stays in the list. GitKraken does not pop it.
- Evidence: A merge drop shows no banner. It checks out the target, merges and returns, as D116 says. D137 adds the banner for a merge that conflicts.
- Decision: GitNeat adds the bar. `ui.banner` returns the answer. `rebaseBranch` asks first. It then stashes a dirty tree with the same message and rebases. It no longer returns to the first branch.
- Limits: D130 adds untracked files to the stash.

## D127. GitKraken parity, seventh pass: stash rows
- Evidence: Two stashes in a row had one row in GitKraken. The rule is the index commit. A stash made with no staged change gets an index commit with the same tree and parent as the previous one. When both stashes come in the same second, the two index commits are the same object. GitKraken keys the row by that commit and shows one row. The panel count follows.
- Evidence: Stashes with untracked files, stashes made with `-u` and stashes with staged files show as normal when their index commits differ. The stash row menu has Apply Stash, Pop Stash, Delete Stash, Edit stash message and Hide. It matches `stash_menu`. Cloud Patch stays out (D11).
- Decision: GitNeat keeps one row for each stash. A hidden stash loses user data in the view. The cause is a clash in the object name, which GitKraken has as a defect.

## D128. GitKraken parity, seventh pass: rows, graph marks, submodule count and terminals
- Evidence: The remote branch row, the tag row, the linked worktree row and the WIP row with staged, unstaged and untracked files match GitNeat in layout, icons and menus. A selection of three mixed files gives `Stage 3 files`, `Discard 3 files`, `Ignore 3 files`, `Stash 3 files`, `Create patch from changes in 3 files` and the open items. The panel header shows a trash icon with the count and the section button reads `Stage 3 Files`.
- Evidence: GitKraken shows the owner photo on the remote group row and on avatars. GitNeat keeps its cloud icon and initials (D124). The photos need a network fetch for each person.
- Evidence: GitKraken date break pills use elapsed time such as `20 hours ago`. They did not appear in every capture. D129 gives the rule.
- Evidence: A submodule whose checkout is ahead of the recorded commit shows two orange arrows and `1↑`. The number stayed 1 for one, two and three commits ahead.
- Decision: D131 replaces the flag with a count. The first capture was stale.
- Decision: `open_terminal` on Linux reads `TERMINAL`, then looks for x-terminal-emulator, gnome-terminal, konsole, xfce4-terminal, tilix, alacritty, kitty, wezterm, foot and xterm on `PATH`. It passes the folder with the flag of each program. If none exists, it returns the error `No terminal program found. Set the TERMINAL variable.`. On Windows it uses `wt.exe -d` when found and `cmd.exe` otherwise.
- Limits: No Windows or Linux run was made. The new CSS and Rust code has no macOS only value.

## D129. GitKraken parity, eighth pass: date break pills
- Evidence: A pill shows the age of a commit. The label comes from the elapsed time. A pill shows above a row when its label differs from the row above. Commits under one hour old get no label and no pill.
- Evidence: The labels are `1 hour ago` to `23 hours ago`, `yesterday` for one day, `N days ago` up to six days, `a week ago` and `N weeks ago` up to 29 days, `a month ago` and `N months ago` up to 364 days, then `a year ago` and `N years ago`. Each count rounds down. Test commits at 30 minutes, 90 minutes, 2, 3, 9, 45, 100 and 400 days gave `1 hour ago`, `2 days ago`, `3 days ago`, `a week ago`, `a month ago`, `3 months ago` and `a year ago`. The 30 minute commit had no pill.
- Decision: `relativeTime` in `src/relativeTime.ts` follows this rule. The graph and the blame view use it. Before, GitNeat used calendar days and rounded.
- Limits: The pills change with the clock, as in GitKraken. The blame view shows `today` for a line under one hour old.

## D130. GitKraken parity, eighth pass: rebase banner and auto stash
- Evidence: Yes on a clean tree checks out the branch and rebases. The repository stays on the rebased branch. This matches the dirty case in D126.
- Evidence: Yes on a tree with only an untracked file stashes that file. The working directory is clean after the click. The stash holds the file.
- Decision: `rebaseBranch` runs `git stash push -u`. A real drag in GitNeat with an untracked file, a modified file and a conflict showed the same result. The stash stays in the list. The branch stays on the rebased one. A conflict leaves the rebase in progress and the stash in place.
- Evidence: The drop menu of a branch that is not current also had `Interactive Rebase <branch> onto <target>` in one capture. D116 says the item shows only for the current branch. The two do not agree.
- Decision: D136 replaces the D116 rule for Interactive Rebase.
- Evidence: The banner `Merge conflicts detected. To proceed with the merge...` is a live question, not a stale bar. D137 gives the rule.

## D131. GitKraken parity, eighth pass: submodule ahead count
- Evidence: A checkout that is two or three commits ahead of the recorded commit shows `2↑` and `3↑`. A checkout that is two commits behind shows `2↓`. The count is `git rev-list --count <recorded>..HEAD` inside the submodule. The first capture in D128 was stale.
- Evidence: A staged gitlink change keeps the arrows and the count. A committed gitlink change gives a green icon and no count. The count follows the recorded commit in HEAD.
- Decision: `Submodule.ahead` is a number. The row shows `N↑`.

## D132. GitKraken parity, eighth pass: conflict buttons and Amend
- Evidence: Abort Merge has the fill `rgba(217, 65, 61, 0.2)`, the border `#d9413d`, 1 px, the radius 2 px and the text `rgba(255, 255, 255, 0.75)`. The disabled green button has opacity 0.5. The button is 40 px high.
- Decision: `.commit-btn.danger` uses these values. GitNeat showed solid red before.
- Evidence: During a merge conflict Commit options holds only `Push after committing`. A tick on Amend fills the summary with the message of the head commit. The buttons do not change. Commit and Merge with Amend ticked makes a normal merge commit with two parents and the text in the box. It does not amend. A merge started outside GitKraken starts with an empty box. Commit and Merge stays off while the summary is empty.
- Decision: GitNeat enables Amend during a merge, fills the summary and ignores the flag on Commit and Merge. The button stays off while the summary is empty. The box clears when the merge ends. A rebase keeps Amend off.
- Limits: D139 enables Push after committing during a merge.

## D133. GitKraken parity, eighth pass: cherry-pick, revert, detached HEAD and bisect
- Evidence: A cherry-pick conflict and a revert conflict look the same. The WIP row is amber and reads `A file conflict was found when attempting to merge into <branch>`. The panel header reads `Merge conflicts detected`. There is no Merging line and no pills. The list shows Conflicted Files and Resolved Files and the button Mark All Resolved. The box has an empty summary and one wide button, `Stage Changes to Commit`. There is no Abort button and no discard icon.
- Decision: GitNeat uses the merge header for both. It hides the discard icon and an empty Unstage All Changes button during any conflict.
- Limits: GitNeat keeps its banner with Continue and Abort for a cherry-pick or a revert. GitKraken has no such control, so the user cannot abort in the app.
- Evidence: A drop merge that conflicts fills the summary with `Merge branch '<from>' into <to>`. The header has the Merging pills. A red toast reads `Merge Failed` and `There are merge conflicts that need to be resolved`. This matches the menu merge.
- Decision: A merge that stops on a conflict shows the GitKraken toast text. GitNeat showed the git command line before.
- Evidence: A detached HEAD shows `HEAD` in the branch crumb. The Local section starts with a checked `HEAD` row. The graph shows a `HEAD` pill with a check and the local icon at the commit. Pull, Push and Stash are off.
- Decision: GitNeat reads `HEAD` in the crumb and keeps the short sha as the tooltip.
- Limits: D135 adds the `HEAD` row and the `HEAD` pill. The detached warning in the panel stays.
- Evidence: A `git bisect` state shows no banner, no marks and no extra buttons. It looks like a detached HEAD.

## D134. GitKraken parity, eighth pass: platforms
- Evidence: The flags in `LINUX_TERMINALS` match the documented options. gnome-terminal, xfce4-terminal, tilix, foot and alacritty take `--working-directory`. konsole takes `--workdir`. kitty takes `--directory`. wezterm takes `start --cwd`. xterm and x-terminal-emulator take no folder flag, so the code sets the working directory of the process. Each flag also works with `=`.
- Evidence: The Windows branch runs `wt.exe -d <folder>` or `cmd.exe /c start cmd.exe` in the folder.
- Evidence: The new code of this pass has no platform value. `relativeTime` uses the clock. The stash and rev-list calls run on every platform. The color values are plain CSS.
- Limits: No Windows or Linux run was made. A folder path that ends with a backslash may break the `wt.exe` quoting.

## D135. GitKraken parity, ninth pass: detached HEAD row and pill
- Evidence: A detached HEAD adds a checked `HEAD` row at the top of Local. The section count includes it. The row has a commit dot icon and a green check box. A left click on the row or on the `HEAD` pill selects the HEAD commit. The toolbar shows Pull, Push and Stash off. Pop is off when no stash exists.
- Evidence: The `HEAD` pill menu has Create branch here, Cherry pick commit, Reset HEAD to this commit, Edit commit message, Revert commit, Drop commit, Move commit down, Solo, Copy commit sha, Create patch from commit and the two tag items. The row menu is the same with a Hide checkbox after Solo and without the patch item.
- Evidence: A right click on the commit row in the graph gives the full branch menu of a branch named `HEAD`, with Pull, Push, Set Upstream, Rename HEAD and Delete HEAD. These items cannot work on a detached HEAD.
- Decision: `detachedRef` in `src/repo.ts` builds a pseudo ref named `HEAD`. The graph adds it as a current pill with the local icon. The Local section draws a checked row with its own icon. `detached_menu` in `rust/core/src/menus/branch.rs` builds the menu for both. Cherry pick shows for the head commit here. A double click on the pill does nothing. The pill is not draggable.
- Limits: The graph commit row keeps the normal commit menu. GitNeat does not offer Rename HEAD, Delete HEAD, Pull or Push for a detached HEAD.
- Limits: The Pop button follows the stash count in GitNeat. No case with Pop on and no stash was found.
- Limits (eighteenth pass): D194 adds the two tag items to the branch pill menu. The detached HEAD menu is unchanged.

## D136. GitKraken parity, ninth pass: Interactive Rebase in the drop menu
- Evidence: Four drags with a current branch, a branch that is not current, a remote branch and a current target gave one rule. The item `Interactive Rebase <dragged> onto <target>` shows when the dragged ref is a local branch and the dragged branch is not an ancestor of the target. It does not depend on the current branch. A dragged branch that is an ancestor of the target has no item. A dragged remote branch has no item.
- Evidence: The item opens the Interactive Rebase view with the commits of the dragged branch that the target lacks. The header reads `Rebasing <dragged> onto <target>`. Start Rebase on a branch that is not current shows the banner `To start the rebase, you must checkout branch "<name>". Do you want to do this now?`. Yes checks out the branch and rebases. A dirty tree adds `stash any changes and`.
- Decision: `drop_menu` shows the item for `Rel::TargetBehind` and `Rel::Diverged`. `rebaseRange` and `runTodo` take an optional `branch`. With a branch, `runTodo` asks the banner question, stashes with `stash push -u` and the message `Auto stash before rebase of "<name>" onto "<onto>"`, then runs `git rebase -i <onto> <branch>`. This replaces the rule in D116.

## D137. GitKraken parity, ninth pass: drop merge on a branch that is not current
- Evidence: A drop merge on a dirty tree stashes first with the message `Auto stash before merge of "<target>" and "<dragged>"`. The stash includes untracked files. It stays in the list, also after a clean merge. A clean merge returns to the first branch.
- Evidence: A merge that conflicts stays on the target branch. A banner shows `Merge conflicts detected. To proceed with the merge, you must stash any changes and checkout branch <target>. Do you want to do this now?` with Yes and No. The text has `stash any changes and` also for a clean tree.
- Evidence: Yes keeps the conflict state. No aborts the merge and checks out the first branch. The auto stash stays. The banner stays until the user answers, also after other actions. The bar in one earlier capture was this banner, not a stale one.
- Decision: `mergeInto` takes `stash`. It stashes with `-u` and the message above. After a conflict it shows the banner. No runs `abortMergeInto`, which runs `git merge --abort` and checks out the first branch.

## D138. GitKraken parity, ninth pass: queued banners
- Evidence: Two drops in a row queue two banners in GitKraken. The first one shows. The second one shows after the user answers the first. Each answer runs one action.
- Evidence: GitNeat does the same. `banners[0]` in `src/ui.tsx` is the only banner in the page. Yes on the second banner ran one rebase.
- Decision: No change.

## D139. GitKraken parity, ninth pass: Commit options during a merge
- Evidence: Commit options and Push after committing stay active during a merge conflict and after Mark All Resolved. The label of the button stays `Commit and Merge` with the box ticked.
- Limits: No capture of the push itself. A push from the test repository would write to a remote, so the click was not made.
- Decision: GitNeat enables Push after committing during a merge. A rebase keeps it off. D145 replaces the push after Commit and Merge.

## D140. GitKraken parity, ninth pass: conflict editor
- Evidence: A click on a conflicted file opens the editor over the whole window. The left panel and the right panel are hidden. The top bar reads the path and `(1 conflict)`. It ends with UTF-8, a wrap icon, `Auto-resolve with AI`, `Open in external merge tool`, `Save` and a close button.
- Evidence: Each pane starts with a check box for the whole side, a letter badge and `Commit <sha> on <branch>`. The branch name is bold and italic in the side color. Lines have a check box in the gutter. A taken line shows a green check. The Output pane has the title, `conflict 1 of 1`, two chevron buttons and a Reset button after a pick. Output lines carry the A or B tag in the gutter, in click order.
- Evidence: Save writes the output, stages the file and closes the editor. The panel then shows `1 file change on <branch>`, the staged file and a green Commit and Merge button.
- Decision: GitNeat hides both side panels while the editor is open. The top bar has the conflict count, UTF-8, the external tool button, Save and Close. The pane head has the check box, the badge and `Commit <sha> on <branch>`. `load_merge` returns `aSha` and `bSha`. Save moved out of the Output header.
- Limits: AI items stay out (D11). GitNeat keeps its two gutter boxes for a hunk and a line, the Unresolved conflict placeholder and the Save Output menu for unresolved conflicts.

## D141. GitKraken parity, ninth pass: stash apply and pull conflicts
- Evidence: A stash apply or pop that conflicts shows the red toast `Error Applying Stash` with the text `There are merge conflicts that need to be resolved`. Pop uses the same title. The stash stays in the list. The WIP row turns amber. The header reads `Merge conflicts detected`. The list shows Conflicted Files and Resolved Files. The commit box has one wide button, `Stage Changes to Commit`.
- Evidence: A pull that conflicts shows the red toast `Pull Failed` with the text `Has conflicts`. The panel reads `Merging <remote>/<branch> into <branch>`. The summary holds `Merge remote-tracking branch '<remote>/<branch>' into <branch>`. The buttons are `No Changes to Merge` and `Abort Merge`. A pull with a local branch as upstream fails with an internal error in GitKraken, so the test used a second remote on a local folder.
- Decision: `stash` returns the GitKraken text when unmerged files exist. `failTitle` gives `Error Applying Stash` for apply and pop. `pulled` returns `Has conflicts` when unmerged files exist. D144 adds the rebase text. The WIP row, the header and the list use any conflicted file, not only a running merge or rebase.

## D142. GitKraken parity, ninth pass: platforms
- Evidence: The new CSS has no platform value. The new Rust code calls `git rev-parse`, `git stash`, `git diff --diff-filter=U` and `git merge --abort`. It builds no path. The new menu code uses ids and labels only. The glyphs in the editor bar are plain text.
- Limits: No Windows or Linux run was made.

## D143. GitKraken parity, tenth pass: toasts and banners
- Evidence: A toast sits at the bottom left, 352 px wide, with a colored strip, a white title, a grey text and a close button. Success is green, info is blue and error is red. A success toast closes after about 4 seconds. An error toast stays. (Twentieth pass: D206 shows that GitKraken closes an error toast after about 10 seconds.)
- Evidence: A push on a branch without an upstream shows a banner. It reads `What remote/branch should "<name>" push to and pull from?`. It has a remote list, a slash, a branch box with the branch name as placeholder, Submit and Cancel. The list starts with `origin`. The Set Upstream menu item shows the same banner. It starts with the remote that the branch config names. Submit writes `branch.<name>.remote` and `branch.<name>.merge`. It does not push and shows no toast.
- Evidence: A rejected push shows the banner `'refs/heads/<b>' is behind 'refs/remotes/<remote>/<b>'. Update your branch by doing a Pull.` with the default pull label, Force Push and Cancel. Force Push shows the banner `Force push is a destructive action and cannot be undone. Are you sure?` with Force Push, Cancel and a Don't ask again box. Every push that succeeds shows the green toast `Pushed Successfully` with the text `<branch> to <remote>`. A push of a branch that is up to date shows the same toast.
- Decision: `ui.bar` shows a banner with buttons, an optional remote list, a branch box and a check box. `ui.banner` takes a danger flag for a red button. `ToastView` draws the new toast. `ui.toast` takes the kind `success`. The push flow, the rejected push banners and the Set Upstream action use these. `setUpstream` in Rust writes the two config keys.
- Limits: The `has changed on the remote since the last fetch` banner keeps the text of D74. GitKraken gave no case for it. The remote list is a native select, not the GitKraken list. `choose` still draws a dialog for the other flows.

## D144. GitKraken parity, tenth pass: pull toasts
- Evidence: A pull that moves the branch shows the green toast `Pulled Successfully`. A pull of an up to date branch shows that toast and a blue toast, `Already Up-to-Date` with the text `No merge necessary. Branch <remote>/<branch> was not moved.`. Fetch All shows no toast.
- Evidence: Pull (fast-forward only) on a diverged branch shows the red toast `Pull Failed` with the text `Branch cannot be fast-forwarded`. Pull (rebase) that conflicts shows `Pull Failed` with the git line `error: could not apply <sha>... <subject>`. A click on an item of the pull menu runs that mode once. It does not change the default.
- Evidence: After a rebase conflict from a pull the branch box reads `HEAD`. The panel header reads `Rebase conflicts detected`. The line below reads `Rebasing <branch> onto <remote>/<branch>`. The commit box holds `Rebasing commit 1 out of 1`, the subject and the lines `# Conflicts:` and `#   <file>`. The buttons are Skip Commit and Abort Rebase. Pull and Push are off.
- Decision: `pulled` in `rust/core/src/actions/remote.rs` takes a rebase flag. It returns the could-not-apply line for a rebase, `Branch cannot be fast-forwarded` for a rejected fast-forward and `Has conflicts` for other conflicts. The notice holds the title, a blank line and the second toast. `runNative` splits it.

## D145. GitKraken parity, tenth pass: push after committing
- Evidence: A normal commit with Push after committing shows one green toast, `Pushed Successfully` with `<branch> to <remote>`. It shows no toast for the commit. The box stays ticked.
- Evidence: Commit and Merge with the box ticked shows the green toast `Merged` with the text `<remote>/<branch> into <branch>`. It does not push. The remote branch stayed at its old commit.
- Decision: GitNeat shows the Merged toast after Commit and Merge and does not push. This replaces the push of D139.

## D146. GitKraken parity, tenth pass: remote branch and tag actions
- Evidence: Delete on a remote branch shows the banner `This is a destructive operation, are you sure you want to delete "<remote>/<branch>"?` with a red Delete and Cancel. The toast reads `Deleted: refs/remotes/<remote>/<branch>`.
- Evidence: Push tag to a remote shows `Pushed Successfully` with `<tag> to <remote>`. After the push the tag menu lists Delete from that remote. It shows the banner `... delete "<tag>" from "<remote>"?` and the toast `Deleted: <tag> from <remote>`. Delete locally shows the banner `... delete "<tag>"?` and the toast `Deleted: refs/tags/<tag>`. No follow-up question about the remotes appears.
- Evidence: The menu items Push, Set Upstream and Pull exist on a local branch. Push on a branch that is behind shows the banner of D143. Pull on a branch that is not current and diverged runs a merge. A conflict shows the banner of D137.
- Decision: `deleteRemoteBranch`, `deleteTag` and `pushTag` use the banners and toasts above. GitNeat no longer asks about the remotes after a local tag delete.

## D147. GitKraken parity, tenth pass: remote management
- Evidence: Edit remote opens a panel over the graph. It starts at the right edge of the left panel and is 500 px wide. The header has a cloud icon, the title `Edit remote` and a close button. The fields are Name, Pull URL and Push URL. One wide green button reads `Edit Remote`.
- Evidence: The plus button of the Remote section opens `Add Remote`. It has the tabs URL, GitHub, GitLab, Bitbucket and Azure DevOps. The URL tab has the fields Name, Pull URL and Push URL. The button stays off until the fields are filled. Add fetches the remote. It shows no toast. Remove has no confirm and no toast.
- Decision: `ui.prompt` takes a panel flag. `addRemote` and `editRemote` use it. Edit renames the remote, sets the URL and sets or clears `pushurl`. The new action `remotePushUrl` fills the Push URL field.
- Limits: The hosting service tabs stay out (D11). The panel has no Cancel button, like GitKraken. The close button and Escape cancel.

## D148. GitKraken parity, tenth pass: conflict editor
- Evidence: A cherry pick conflict opens the same editor. The B header reads `Commit <sha>` with no branch name. A reads `Commit <sha> on <branch>`. The wrap button sits between UTF-8 and the AI button. The Output pane colors each line by its side. A letter A or B shows in the gutter at the first line of each run. The Reset button sits at the right end of the Output header and shows after a pick.
- Evidence: A cherry pick starts with the banner `Do you want to immediately commit the cherry picked changes?` with Yes, No and Cancel. A conflict shows the red toast `Cherry pick Failed` with `There are merge conflicts that need to be resolved`. The summary holds the subject of the commit.
- Decision: `outputSides` in `src/merge.ts` gives the side of each Output line. `MergeView` draws the tags and the wrap toggle. The B header drops the name when it starts with the sha. The RepoView check uses `isConflicted`, so an add conflict keeps its editor open. `cherryPick` asks the banner and passes `commit`. No runs `git cherry-pick -n`.
- Limits: GitNeat leaves the summary of a cherry pick conflict empty. The Output pane keeps the Unresolved conflict placeholder and the check marks stay out.

## D149. GitKraken parity, tenth pass: detached HEAD
- Evidence: A detached HEAD counts in the Viewing number. The count was 14 and became 15. Pull and Push are off. The Branch button opens a branch name box in the graph at the selected commit. Stash is off with a clean tree.
- Decision: `allBranches` in `src/components/Sidebar.tsx` includes the pseudo ref. This removes the limit of D135 about the counter.

## D150. GitKraken parity, tenth pass: platforms
- Evidence: The new CSS has no platform value. The panel reads the right edge of the left panel from the DOM. The toast, banner and tag styles are plain CSS.
- Evidence: The new Rust code runs `git config`, `git remote` and `git rev-parse`. It builds no path. The remote dialogs pass the URL to git as typed. `joinPath` has no new use.
- Limits: The glyphs ✓ ✕ ☁ and ≡ come from the system font. No Windows or Linux run was made.

## D151. GitKraken parity, eleventh pass: Preferences
- Evidence: The GitKraken Preferences page lists General, Profiles, SSH, Integrations, GitKraken AI, External Tools, Notifications, UI Customization, Commit Signing, Editor, In-App Terminal and Experimental. The repo section lists Encoding, Gitflow, Git Hooks, Commit, Conflict Prevention, LFS, Issue Tracker and Team. Every page is a column of label and control rows with grey help lines. A warning line has a triangle icon.
- Evidence: General holds Auto-Fetch Interval (1), Auto-Prune, Keep submodules up to date, Default Branch Name, Delete ".orig" files after merging, Show All Commits in Graph, Initial Commits in Graph (2000), Lazy Load Commits in Graph, Remember tabs, extended logging, Forget All and two team checkboxes. External Tools has the selects External Merge Tool, External Diff Tool, External Editor and External Terminal. Editor has Font, Font Size 12, Tab Size 4, End of Line Character, Syntax Highlighting, Show Line Numbers and Word Wrap. In-App Terminal has Font, Font Size 12, Line Height 1, Cursor Style and the autocomplete options.
- Decision: GitNeat adds the controls that it can run. General gets Show All Commits in Graph and Delete ".orig" files after merging, with the warning lines. Delete ".orig" runs the merge tool with `mergetool.keepBackup=false`. External Tools gets the merge tool, diff tool and terminal selects. FileMerge shows on macOS only and runs `opendiff`. Git Config Default runs the configured tool. UI Customization gets Notification Location and the ghost pill switch. Editor gets font, size, tab size, line numbers and word wrap. The terminal font size default is 12.
- Decision: The External Terminal select has System Terminal and GitNeat Integrated Terminal. GitKraken has `<None>` as default. GitNeat has no unset terminal, so the first entry opens the system terminal.
- Limits: Not built: Profiles, SSH, Integrations, GitKraken AI, Notifications and Experimental (accounts and D11), Commit Signing, Gitflow, LFS, Git Hooks, Encoding and Conflict Prevention (each needs its own feature), the date and time formats, theme, spell check, the avatar switch, the graph column switches (the column menu does that), extended logging, Forget All and the end of line select. The nav list has no icons.
- Limits (fourteenth pass): Gitflow, Git Hooks, Commit Signing and LFS now have pages (D177 to D179). Still not built: Encoding and Conflict Prevention, because they need their own features. The Gitflow page lacks the success toast of GitKraken.
- Skipped: no setting was toggled in GitKraken. The captures read the page only.

## D152. GitKraken parity, eleventh pass: Repo Management
- Evidence: The group header has the text button `Close all tabs` (Open) or `Remove all` (Recent), then icon buttons for fetch, pull with a caret, and open in external editor, then the more menu. The tooltips read `Fetch all repositories`, `Pull all repositories` and `Open in external editor`. The more menu has Hide, Select All, Unselect All and Change color.
- Evidence: A row has an editor icon, a details icon and a close or remove icon. The tooltips read `Open in external editor`, `Open repository details`, `Close repository` and `Remove repository`. The row has no menu. An empty group reads `No matches` in italics. The search field has the focus on open. The hidden group count shows only when a group is hidden.
- Decision: GitNeat follows all of it. The more menu of the Open and Recent groups no longer repeats the close and remove items. A workspace group keeps its own items. The right click menu of a row stays.
- Limits: The All repositories group is not aligned in columns with the other groups, because it has no close button.

## D153. GitKraken parity, eleventh pass: Clone and Init
- Evidence: Clone has Where to clone to with Browse, URL and Shallow Clone. A typed URL adds Full path with an editable name that shows the URL name as placeholder. Shallow Clone adds Branch to clone, Depth, Since date and Custom flags. Init has Name (focused), Initialize in with Browse, Full path as text, Default branch name, .gitignore Template, License and Initialize with LFS. Both selects show `Select...`.
- Evidence: A bad branch name shows the red bold text `Invalid branch name.` after the field loses focus. The Create button turns off. A name with a slash gives no message.
- Decision: GitNeat reorders the Init fields, adds the Full path row, shows `Select...` and drops the example URL placeholder. The error text is bold. GitNeat keeps the name check for slashes, because git would create a nested folder.
- Skipped: Neither dialog was submitted. GitKraken lists the hosting services on the left. They stay out (D11).

## D154. GitKraken parity, eleventh pass: command palette
- Evidence: The empty palette lists 62 commands in one alphabetical list without groups. The text `No results found` shows for a query without a match. The query `stash` ranks Stash: Pop, Stash: Apply and Stash: Create first.
- Decision: GitNeat adds `No results found`, the command `Keyboard Shortcuts`, and the labels `Open in file manager` and `Open in External Editor`. The ranking was close already.
- Limits: Not built: Activity Logs, Configure Commit Signing, Gitflow and LFS, Manage Account, Switch Theme, Switch to Profile and the log views. They need the features behind them.
- Limits (fourteenth pass): Configure Gitflow and Configure Commit Signing are rows now (D180). The rows Gitflow (open panel), Manage Account, Switch Theme, Switch to Profile and the log views stay out.

## D155. GitKraken parity, eleventh pass: terminal panel
- Evidence: The header is 30 px with the prompt icon, the title Terminal and a close button. The body is black. The panel has no tab strip. The right click menu is Copy, Paste, Select All, a line, Delete Line, Clear, a line and Close Terminal.
- Decision: No layout change. The default font size is now 12, as in the GitKraken setting.

## D156. GitKraken parity, eleventh pass: keyboard shortcuts
- Evidence: The modal is 675 px wide and 519 px high. The title has two white key chips. The filter box sits at the right and has no focus. A group title is 18 px, white, with a rule below. The label column is 390 px and the chips start at its right edge. A chip has a white fill, black text and a 3 px radius. On macOS the keys read `Return` and `Option`, and the tab key reads `1–9`.
- Decision: GitNeat follows the layout, the chips and the labels. `Open Repo` is now `Open Repo via Command Palette`. The row `Keyboard Shortcuts` is gone, because the title shows the key.
- Limits: GitKraken lists `Select the Item to the Left` (arrow left or H) and the Shift arrow keys. GitNeat does not list them, because it does not run them (D102).
- Limits: The app menu template was not captured again.

## D157. GitKraken parity, eleventh pass: diff, blame and history
- Evidence: The diff header tooltips match GitNeat: Previous Change, Next Change, Hunk View, Inline View, Split View, Ignore Leading/Trailing Whitespace, Word Wrap and Revert Hunk.
- Evidence: The File History view in GitKraken has two panes. The left pane lists the commits with subject, short sha, age and author. The right pane shows the file at the picked commit with File View and Diff View buttons and a blame gutter. GitNeat shows one list of commits and opens a commit on click.
- Limits: GitNeat keeps its list view. The two pane history needs a new view with its own state. The blame view was not captured: the click opened History. The hunk and line staging buttons were not captured, because the repository was clean and a change would touch the working copy of the project.

## D158. GitKraken parity, eleventh pass: platforms
- Evidence: The new CSS has no platform value. FileMerge shows on macOS only. The key labels use `Option` and `Return` on macOS and `Alt` and `Enter` elsewhere. The Init full path uses the separator of the chosen folder. The merge and diff tool runs pass `-t opendiff` and `-c` to git without a path.
- Limits: No Windows or Linux run was made. The `opendiff` name is a macOS tool.

## D159. GitKraken parity, eleventh pass: skipped captures
- Skipped: The NEW tab page was not opened in GitKraken. A new tab, once closed, enters the Closed Recently list of the user. The strings of the page were read from the bundle: the search placeholder is `Search repositories`, as in GitNeat.
- Limits: D254 compares the page structure with the render bundle.
- Skipped: The Clone and Init buttons were not submitted. The Forget All, Reset color and every preference control were not clicked.

## D160. GitKraken parity, twelfth pass: file history and blame
- Evidence: File History and File Blame in GitKraken open one view. The window shows no left panel and no right panel. The header reads `File History: <path>`, then UTF-8 and a close button. The left pane is 440 px wide and lists commits with an avatar, subject, short sha, age and author. The right pane has File View and Diff View in the center, and a wrap button and a Blame toggle at the right. File Blame opens the same view with Blame on.
- Evidence: The blame gutter holds an avatar, the line number, the commit subject, the date as `MM/DD/YYYY` and a colored bar for each commit. The avatar, subject and date show only on the first line of a run. The right edge has a minimap.
- Decision: `FileHistory` in `src/components/DiffView.tsx` draws the view. A click on a commit loads the file at that commit. File View shows the file with the blame gutter. Diff View shows the hunks of that commit. The color of the bar comes from the commit sha. `RepoView` hides both side panels for this view. The Blame and History buttons are gone from the normal diff toolbar, as in GitKraken.
- Limits: GitNeat draws no minimap. GitNeat shows author initials, not photos. A rename in the history does not follow the old path.

## D161. GitKraken parity, twelfth pass: hunk and line staging
- Evidence: The bundle strings give `Stage Hunk`, `Unstage Hunk`, `Discard Hunk`, `Revert Hunk` and `Stage selected lines`. GitNeat uses the same labels.
- Skipped: The live capture needs a working directory with a change. GitKraken shows the work in progress row only for an open repository. A scratch repository would need a new tab, and a new tab changes the tab list and the recent list of the user. The click was not made. The scratch worktree that was created for the attempt is removed.
- Limits: The button placement was not compared with GitKraken.

## D162. GitKraken parity, twelfth pass: Preferences
- Evidence: Every page in the GitKraken nav has an icon at x 30 and the label at x 73. The pages are General, Profiles, SSH, Integrations, GitKraken AI, External Tools, Notifications, UI Customization, Commit Signing, Editor and In-App Terminal.
- Decision: GitNeat draws its own icons for General, External Tools, UI Customization, Editor, In-App Terminal and Commit. The label sits at x 68 in GitNeat.
- Decision: UI Customization gets `Show commit description in graph` with Always, On hover and Never. It writes the same stored value as the graph column menu. General gets `Use extended logging in activity log`.
- Limits: Skipped because GitNeat has no feature behind them: Theme (one dark theme), the date and time formats and locale, spell checking, the avatar switch (GitNeat shows initials only), the graph column switches (the column menu does that), highlight of associated rows, and Launchpad.

## D163. GitKraken parity, twelfth pass: app menu
- Evidence: The macOS menu was read from the main process with `Menu.getApplicationMenu()` over the inspector (`--inspect=9335`). The Window menu has Minimize, Zoom, Tabs and Favorites with no line between. The Help menu has Open Command Palette, Keyboard Shortcuts, a line, View Support Documentation, Support Logs (View Error Logs, View Performance Logs, View Activity Logs), a line, two web links, a line and one more link. The app menu has no Repository Preferences item.
- Evidence: GitKraken gives Undo the key Cmd+Z and Redo the key Shift+Cmd+Z in the Edit menu. GitNeat leaves the two items without a key, so a text field keeps its own undo.
- Decision: GitNeat removes Repository Preferences and the Window menu line on macOS. Help gets the line and Support Logs with View Activity Logs. The Windows and Linux File menu keeps Repository Preferences.
- Limits: Not built: About version line, update items, Install the CLI, Sign into a Different Account, Error and Performance logs, the web links and Relaunch. The first four need an updater or an account. The logs do not exist in GitNeat.

## D164. GitKraken parity, twelfth pass: activity log and status bar
- Evidence: Activity Logs opens a dialog that covers the window with a 20 px margin. The title is `Activity Logs` with a close button. The tabs are Application and Repository. The body is black. The status bar right side holds Activity Logs (list icon), Keyboard Shortcuts with the tooltip `Keyboard Shortcuts (⌘ + /)`, a promo gift, the zoom menu, Support and the version.
- Decision: `run_git_with` records each git call in a ring buffer of 1000 entries: time, arguments, exit code, duration and stderr. The command `activity_log` returns it. Read only calls (status, log, rev-parse and similar) are marked. The dialog hides them. With `Use extended logging` on, the dialog shows them and the stderr text.
- Decision: The palette gets `Activity Logs`. The status bar gets the Activity Logs and Keyboard Shortcuts buttons with own icons, and a Support link to the project page.
- Limits: GitNeat has one tab, Repository. It has no application log. Loads through gix do not pass through `git`, so they are not in the log. The log is not saved to disk. The zoom stays a label, not a menu. The promo gift stays out (D11).

## D165. GitKraken parity, twelfth pass: shortcut rows
- Evidence: GitKraken lists `Select the Item to the Left` with arrow left or H. In GitNeat, H selects the head commit and arrow left does nothing. The two differ.
- Decision: GitNeat adds no row. The list holds only keys that run.

## D166. GitKraken parity, twelfth pass: worktree panel
- Evidence: The Worktrees section header has a plus button `Add a new worktree`. It opens a panel `Create Worktree` with the fields Reference to checkout, Worktree branch to create and Working directory with Browse, and a green button. A new trial dialog of GitKraken covered the first capture. It was closed with Escape, not with Not Now.
- Decision: GitNeat adds the plus button and the panel, with a tree icon in the header. The action `addWorktree` runs `git worktree add [-b branch] <dir> <ref>` and opens the new worktree in a tab. The old flow from the branch menu stays.
- Limits: The Working directory field has no Browse button. The user types the path.

## D167. GitKraken parity, twelfth pass: audit of areas without a decision
- Evidence: The window title is `GitKraken Desktop` and GitNeat uses its own name. The status bar is covered by D164. The Submodules section does not show in a repository without submodules, so the add dialog was not reachable.
- Skipped: Not compared in this pass: the interactive rebase view, the tag and branch create dialogs, the commit panel Tree view and View all files, commit templates, the compare view, the welcome state and the tab context menu. Each needs a capture that touches the tab list, the recent list or a repository other than the test one.

## D168. GitKraken parity, twelfth pass: platforms
- Evidence: No Windows or Linux machine or runner is available in this session. The CI workflow builds the three platforms but does not drive the UI.
- Evidence: The new CSS has no platform value. The new Rust code in `git.rs` uses `std` time and a mutex. The menu change edits the macOS branch only. The key label for the status bar tooltip checks the platform.
- Limits: No Windows or Linux run was made. The first run on those systems stays open.

## D169. GitKraken parity, thirteenth pass: blame rows and activity log
- Evidence: A blame row with text measured 18 px. An empty row measured 16 px. The avatar and date cells had 1 px of padding above and below.
- Decision: The two cells get no vertical padding. All rows measure 16 px.
- Evidence: The Activity Logs dialog showed `git diff-tree` with the read only filter on. The command only reads, so the filter missed it.
- Decision: `diff-tree`, `diff-index`, `diff-files`, `name-rev`, `check-ignore` and `worktree list` count as read only.
- Evidence: With the filter on, a failed `git switch -c` shows in red with `exit 128` and no stderr. With Use extended logging on, the dialog shows the read only calls and the stderr line under each failed call.

## D170. GitKraken parity, thirteenth pass: interactive rebase
- Evidence: GitKraken opens a full view from `Interactive Rebase <n> children of <sha>`. The header reads `Rebasing <n> commits onto <sha>` and has Cancel Rebase. Each row has a select with Pick, Reword, Squash and Drop, then the avatar and the subject. The footer lists the shortcuts `Pick Squash Reword Drop`, `Cmd+Up Move Up` and `Cmd+Down Move Down`. The buttons are Reset, Cancel Rebase and Start Rebase.
- Decision: The GitNeat dialog uses the same header text, option labels, footer text and buttons. Reset restores the first list. Cmd or Ctrl with the arrow keys moves a row. Alt with the arrow keys still works.
- Limits: GitNeat keeps a dialog, not a full view. It keeps Fixup, which GitKraken 11.9 does not offer. It keeps the short sha and the move buttons on each row.
- Limits (eighteenth pass): D194 shows the item `Interactive Rebase N children of <sha>` on the first merge commit below HEAD, with a six character sha.
- Limits (twenty-third pass): D251 replaces the rebase dialog with a full view.

## D171. GitKraken parity, thirteenth pass: new branch and tag name
- Evidence: `Create branch here`, `Create tag here` and `Create annotated tag here` open an input in the Branch / Tag column of the selected row. The placeholders are `enter branch name` and `enter tag name`. Escape closes the input. The bundle strings give `Must fill in branch name` and `Spaces are not allowed in branch name`.
- Decision: `ctx.askRefName` shows the same input in the graph row. Enter with an empty name or a name with a space marks the input red and shows the error as a tooltip. Escape and a click elsewhere close it. An annotated tag asks for the message in a dialog after the name.
- Skipped: Entering a name and pressing Enter would create a ref in the repository of the user. The click was not made. The text after Enter in GitKraken for an annotated tag was not captured.
- Limits: If the Branch / Tag column is hidden, the input does not show.
- Limits (fifteenth pass): D182 shows the input over the row when the Branch / Tag column is hidden.
- Limits (sixteenth pass): The branch and tag name input behaves the same in the live app. No new gap.
- Limits (nineteenth pass): D203 fixes the toolbar Branch button and the Create Branch shortcut. They passed the word HEAD to the inline input, so no row showed it. The input now opens on the head commit row, as in GitKraken. The new branch shows the toast Checkout Successful.

## D172. GitKraken parity, thirteenth pass: commit template
- Evidence: The GitKraken Commit page has Push after each commit, Skip git hooks, Merge Behavior with Squash, and Commit Template. Commit Template has Apply this template to commit messages, Remove comments from commit messages, a Summary field with the placeholder 72 and a Description box.
- Decision: GitNeat adds Commit Template with Apply, Summary and Description. A new commit form starts with the template text. A commit resets the form to the template. The template is a global setting.
- Limits: GitNeat omits Remove comments and the Squash merge switch. The template does not read the git setting `commit.template`.
- Limits (fifteenth pass): D182 adds Remove comments, the Squash switch and the `commit.template` setting.
- Limits (sixteenth pass): GitNeat reads `SQUASH_MSG` for a squash merge (D186). The Save Commit Template button stays out. GitKraken has no code for the label Commit and Squash Merge in 11.9.

## D173. GitKraken parity, thirteenth pass: compare view
- Evidence: Two selected commits show `Viewing diff between 2 commits` and a card for each commit. A card holds the avatar, the subject, the date with `by <author>` and the short sha at the right in a monospace font.
- Decision: GitNeat draws the same cards on a lighter background with a 4 px gap.
- Limits: GitKraken sorts the cards newest first. GitNeat keeps the selection order. The Explain commits button stays out (D11).
- Limits (fifteenth pass): D182 sorts the cards newest first.
- Limits (sixteenth pass): No new gap. The Explain commits button stays out (D11).

## D174. GitKraken parity, thirteenth pass: tab menu, tree view, welcome state
- Evidence: The tab menu in GitKraken is Close tab, Close other tabs, Close tabs to the right, Alias repository, a line and Reopen Closed Tab. GitNeat has the same items.
- Skipped: The Path and Tree toggle of the file list is a saved setting. A click would change the setting of the user. The tree view was not compared.
- Skipped: The welcome form needs a sign out or a first run. Both change the account. The form was not captured. Its bundle strings are an account step (Connect Git Provider, Skip this step). GitNeat has no account.

## D175. GitKraken parity, thirteenth pass: worktree browse, rename history, H key
- Decision: The Working directory field of Create Worktree has a Browse button. It opens the folder picker. A text field in a dialog takes `browse: true` for this.
- Decision: `load_file_history_page` adds a `path` to each commit. The value is the file name at that commit, from `git log --follow --name-only`. File View, Blame and Diff View use it. Before, they used the current name and failed on a commit before a rename.
- Decision: H keeps its meaning: it selects the head commit. GitKraken gives the key to Select the Item to the Left, which moves between lanes of the graph. GitNeat has no such move and no other key for the head commit.

## D176. GitKraken parity, thirteenth pass: platforms
- Evidence: No Windows machine or runner exists. No Linux desktop exists. A Linux container runs on the Mac. The GitHub repository has no self hosted runner.
- Decision: The Rust core tests ran in a `rust:1` Linux container (aarch64). Result: 78 tests passed and 1 failed. The failing test `file_history_page_windows_the_scan` needs a history of more than one commit. The container copy had one commit. The failure comes from the test input, not from the platform.
- Limits: The container has no display. The UI, the Electron app and the Tauri bundle did not run on Linux. Windows did not run at all. The gap stays open.

## D177. GitKraken parity, fourteenth pass: Gitflow
- Evidence: GitKraken shows the GITFLOW section in the left panel only when Gitflow is initialized in the repository. The Preferences page Gitflow (repo specific) has Branches (Main/Master, Develop), Prefixes (Feature, Release, Hotfix, Version Tag) and one button. The button reads Initialize Gitflow, or Update Gitflow Config after the first run. The defaults are main, develop, feature/, release/, hotfix/ and an empty Version Tag. The values live in `gitflow.branch.*` and `gitflow.prefix.*` of the git config. A local Gitflow branch has the menu item Finish {branch} after the Pull group. The Start Feature form has the name and the choice Latest {develop} or Current branch. The Finish Feature form has Rebase on {develop} and Delete branch. The Finish Release and Hotfix forms have a tag message and Delete branch.
- Decision: The actions `getConfig`, `setConfig`, `gitflowInit`, `gitflowStart` and `gitflowFinish` are in the Rust core. Gitflow is initialized when master, develop and the three prefixes are set. Init creates the develop branch from master if it is missing. Start checks out `prefix + name` from develop, from master for a hotfix, or from HEAD. Finish merges with `--no-ff`. A release or hotfix also tags the merge and merges it into develop. Delete branch is on by default. The code does not call the git-flow program.
- Decision: The GITFLOW section is the first section of the left panel and shows only after init. It lists main, develop and the branches with a Gitflow prefix. The add button opens a menu with Start Feature, Start Release and Start Hotfix. The row menu is the branch menu.
- Decision: The Rust branch menu adds Finish {branch} for a local branch that has a Gitflow prefix.
- Skipped: A click on Initialize Gitflow in GitKraken writes to the repository. The section, the start forms and the finish forms were not captured. They follow the bundle strings and the bundle code.
- Limits: GitKraken starts and finishes through its own Gitflow library. GitNeat uses plain git commands. A conflict in a finish leaves the merge open and shows the git error. GitKraken has a finish conflict banner. The section lists the branches flat, not in folders. The Gitflow section has no own panel with a Start and Finish button list.
- Limits (fifteenth pass): D181 adds finish errors for a conflict and a missing branch, and folders in the section. The own Gitflow panel and the finish banner of GitKraken stay out.
- Limits (sixteenth pass): D185 gives the finish conflict text of GitKraken: the banner and the graph row. The own Gitflow panel stays out.

## D178. GitKraken parity, fourteenth pass: Git Hooks page
- Evidence: The page Git Hooks (repo specific) has a text, a field Git Hooks directory with a Browse button and the check Skip git hooks by default when committing. The directory is the hooks path for the repository and its linked worktrees.
- Decision: GitNeat has the same page. The directory field reads and writes `core.hooksPath` and saves on blur. The check shares the value of the Commit page.

## D179. GitKraken parity, fourteenth pass: Commit Signing and LFS pages
- Evidence: Commit Signing has GPG Format (OPENPGP or SSH), GPG Program with Browse, Signing Key, a Generate button, Sign Commits by Default and Sign Tags by Default. The LFS page (repo specific) shows Initialize LFS, the line LFS has not been initialized on {repo} and the button Initialize LFS on This Repo.
- Decision: Commit Signing writes `gpg.format`, `gpg.program`, `user.signingkey`, `commit.gpgsign` and `tag.gpgsign` to the repository config. GitNeat has no profiles, so the page is not global. LFS is initialized when `filter.lfs.clean` is set. The button runs `git lfs install --local`.
- Limits: Browse for the GPG Program and the Generate button for a new key are not built. LFS needs the git-lfs program: without it the button shows the git error. GitKraken ships its own copy.
- Skipped: The click on Initialize LFS on This Repo writes to the repository. It was not run in GitKraken.
- Limits (fifteenth pass): D181 adds Browse for the GPG Program. The Generate button stays out.
- Limits (sixteenth pass): No new gap. The Generate button stays out. LFS stays untested on this Mac because git-lfs is not installed.

## D180. GitKraken parity, fourteenth pass: palette and platform
- Decision: The palette has Configure Gitflow and Configure Commit Signing. Each opens its Preferences page.
- Evidence: The Rust core tests ran again in the `rust:1` Linux container with a history of three commits. Result: 84 tests passed, 0 failed. This closes the failure of D176.
- Limits: The Linux UI and Windows did not run. No machine exists for them. The gap stays open.
- Skipped: The Encoding page and the Conflict Prevention page were read only. GitNeat has no feature behind them.

## D181. GitKraken parity, fifteenth pass: Gitflow gaps
- Evidence: The bundle has no banner text for a Gitflow finish conflict. It has the error titles `Failed to finish feature '{0}'` and the messages `{0} branch is required to finish feature` and `{0} and {1} branch required to finish hotfix`. It has the success text `Gitflow has been initialized` and the failure title `Failed initializing Gitflow`.
- Decision: A finish that hits a conflict shows the text `There are merge conflicts that need to be resolved`, as the merge does. The merge stays open and the WIP panel shows it. A failed finish uses the title `Failed to finish <kind> '<name>'`. Finish names the missing develop or main branch before it runs git.
- Decision: The GITFLOW section draws its branches as a tree with folders, like the Local section.
- Decision: The Gitflow Preferences page shows a success toast after Initialize or Update and an error toast on failure.
- Decision: The GPG Program field has a Browse button. The new call `pickFile` opens the file picker in both hosts.
- Limits: GitKraken shows its own finish banner. The bundle gives no text for it, so GitNeat shows the toast and the WIP state.
- Limits (sixteenth pass): D185 replaces the last limit. The finish conflict shows the banner and the graph row of GitKraken.

## D182. GitKraken parity, fifteenth pass: pass 13 leftovers
- Decision: Compare cards sort newest first. The working directory card comes first.
- Decision: If the Branch / Tag column is hidden, the inline name input shows at the left edge of the row.
- Decision: The Commit page gets Remove comments from commit messages. The commit message drops each line that starts with `#`. The setting is global.
- Decision: Merge Behavior has a Squash switch for the repository. A merge from the menu runs `git merge --squash`, stages the result and fills the summary with `Squash merge <branch> into <current>`. The user commits it.
- Decision: A repository with `commit.template` starts a new commit form with the text of that file. The first line is the summary and the rest is the description. The template of the app wins if it is on.
- Limits: The squash switch does not apply to a merge from a drop. GitKraken has the button text Commit and Squash Merge after a squash. GitNeat keeps the normal commit button. GitKraken has a Save Commit Template button that writes the template to git. GitNeat keeps the template in its own settings.
- Limits (sixteenth pass): D186 applies the squash switch to a merge from a drop and fills the form from `SQUASH_MSG`. The button text stays Commit Changes, as in GitKraken 11.9.

## D183. GitKraken parity, fifteenth pass: audit of keyboard shortcuts, Notes, terminal and diff view
- Evidence: The Keyboard Shortcuts modal in GitKraken 11.9 lists 39 rows in four groups. GitNeat has the same rows and keys, with three differences. GitKraken has `→ or L` for Select the Item to the Right. It has the row Select the Item to the Left with `← or H`. It has `Shift↓ or Shift J` and `Shift↑ or Shift K` for the item in the branch.
- Decision: The Right arrow selects the first file, as L does, and the row shows both keys.
- Skipped: The Left row stays out. H selects the head commit in GitNeat (D175). Shift with the arrow keys extends the selection in GitNeat. The row would promise a key that does another thing.
- Evidence: GitKraken has no Notes feature in 11.9. The bundle has only View Release Notes, in the app menu and in the palette. It opens a page from the GitKraken servers in a tab.
- Skipped: GitNeat has no release notes source. The item stays out.
- Evidence: The In-App Terminal page in GitKraken has Font with Show Only Monospace Fonts, Font Size, Line Height, Cursor Style, Autocomplete options with Tab Behavior (Navigation, Enter, Ignore) and Enable Autocomplete Suggestions. GitNeat has Font, Font Size, Line Height and Cursor Style. The panel has no tab strip in both apps (D155). Profiles are an account feature (D179).
- Skipped: Autocomplete suggestions need a suggestion engine (D103). The monospace filter needs a font list that the webview does not give.
- Evidence: The diff toolbar tooltips match again: Hunk View, Inline View, Split View, Ignore Leading/Trailing Whitespace, Word Wrap, Previous Change and Next Change. The toolbar is the same as in D157.
- Skipped: The Staged button and the hunk staging buttons need a dirty repository. The clean repository of the user was left alone.
- Limits (sixteenth pass): D188 settles the Shift arrow keys. The Left row stays out because H selects the head commit in GitNeat. Release notes stay out (D189).
- Limits (eighteenth pass): D197 adds the graph column checks to UI Customization. The monospace font filter still stays out.

## D184. GitKraken parity, fifteenth pass: platforms
- Evidence: No Windows or Linux machine and no self hosted runner exists. The workflow `build.yml` builds for Windows, macOS and Linux on GitHub runners. A run starts on a tag, a manual dispatch or a `/build` comment on a pull request. Each start needs a push.
- Decision: The Rust core tests ran in the `rust:1` Linux container with a history of three commits. Result: 87 passed, 0 failed.
- Limits: The task forbids a push. The CI matrix did not run. The Linux UI and Windows did not run. The gap stays open.

## D185. GitKraken parity, sixteenth pass: Gitflow finish conflict
- Evidence: A finish that hits a conflict shows three texts in GitKraken. The toast matches D181. The right panel banner reads `N file conflict(s) in working directory` with the button `View Conflict(s)`. The graph row reads `N file conflicts were found when attempting to merge into X`.
- Decision: GitNeat shows all three. The texts come from `src/conflictText.ts`. Live check in GitNeat: a finish of `feature/x` with a conflict on `c.txt` showed the toast, the banner `1 file conflict in working directory` with `View Conflict`, and the row `A file conflict was found when attempting to merge into develop`.
- Limits (nineteenth pass): D198 covers a rebase that stops on a conflict. The WIP panel of GitNeat now stays in the rebase view after the last conflict is resolved.

## D186. GitKraken parity, sixteenth pass: squash merge
- Evidence: Live checks in the running app found one bug. The branch menu item `Merge X into Y` ignored the Squash setting. GitKraken fills the commit form from the `SQUASH_MSG` file of git. The summary is `Squashed commit of the following:`. The label `Commit and Squash Merge` exists in the strings but no code uses it in 11.9. The button reads `Commit Changes to 1 File`. A drop onto a non-current branch checks out the target and stays there with the squash staged.
- Decision: The menu merge, the drop merge and the Gitflow-free paths read the Squash setting. GitNeat fills the form from `SQUASH_MSG`. A drop onto a non-current branch does what GitKraken does.
- Evidence: Live check in GitNeat. The menu item `Merge topic into main` with Squash on staged two files and filled the summary with `Squashed commit of the following:`. A drop of `main` onto `topic` checked out `topic` and staged `third.txt`.
- Limits (seventeenth pass): D193 sets the button text to the GitKraken strings, `Commit Changes to N Files`.

## D187. GitKraken parity, sixteenth pass: tag menu, remotes and tag order
- Evidence: GitKraken shows `Push X to origin` as a flat item only when exactly one remote lacks the tag. With two or more remotes that lack it, it shows the submenu `Push tag to remote` with `Push X to R` for each remote, a separator and `Push X to all remotes`. Delete follows the same rule with `Delete X from R` and the submenu `Delete tag from remote`. A tag at HEAD shows only `Rebase X onto tag` in the merge group. A tag behind HEAD adds `Fast-forward X to Y` and `Merge Y into X`. Both items move the tag to HEAD: a run of each moved the local tag and left the remotes alone. A tag ahead of HEAD or on a side branch shows the items GitNeat already had. The TAGS section sorts names that are not versions first, alphabetically, then versions newest first. The key is `compareSemverOrAlpha` in the render bundle.
- Decision: GitNeat follows these rules. The new action `moveTag` runs `git tag -f`. The tag sort is in `src/tagOrder.ts`. A name counts as a version if it is a version or a short range such as `v4` or `1.x`.
- Limits: GitNeat accepts the plain version forms. It does not parse range operators such as `^1.2` or `>=1`. The AI item `Explain Branch Changes` stays out (D11). D192 adds the pending message after `Merge main into v2` on a tag.
- Limits (seventeenth pass): A forced `createTag` on an annotated tag keeps the old message and stays annotated. The tagger and date change to the move.
- Limits (eighteenth pass): D194 adds `Merge X into Y` for a branch that is behind HEAD, and both merge items for a remote ref.
- Limits (nineteenth pass): D202 shows the Create tag items in the left panel branch menu. The tag menu in the left panel and in the graph matched again.

## D188. GitKraken parity, sixteenth pass: Shift arrows
- Evidence: Shift+Down and Shift+J select the parent commit. Shift+Up and Shift+K select the topmost child. Both stay put when no step exists. Neither extends a range.
- Decision: GitNeat does the same. This replaces D60. Live check in GitNeat on a branch: Shift+Down moved to the parent, Shift+Up moved back, Shift+Up at the top stayed, J and K matched.

## D189. GitKraken parity, sixteenth pass: toolbar, stash menus and release notes
- Evidence: The Stash button stashes at once with the message `WIP on <branch>` and shows no prompt. Pop pops stash 0 at once and shows no toast. Fetch shows no toast. Push shows `Pushed Successfully` with `develop to origin`. Pull shows `Pulled Successfully`, plus an info toast `Already Up-to-Date` when nothing moved. The stash row menu has Apply, Pop, Delete, Edit stash message, Share as Cloud Patch (D11), and Hide. The WIP row menu in GitKraken 11.9 holds only the AI item `Explain working changes (Preview)`. The strings have no `Stash all changes`. View Release Notes opens a web page with an `Open in browser` link.
- Decision: GitNeat matches the toolbar and the stash row menu. Live check: Stash left no prompt and made `stash@{0}: WIP on main`. Pop restored the files at once with no toast.
- Skipped: GitNeat keeps `Stash all changes` and `Discard all changes` in the WIP row menu. They do no harm and the buttons exist in both apps. GitNeat keeps no release notes feature.
- Limits (nineteenth pass): D202 and D203 audit the stash row menu and the selected stash panel. The menus match. The panel header and message changed.

## D190. GitKraken parity, sixteenth pass: Encoding and Conflict Prevention pages
- Evidence: GitKraken has two more repo specific pages. Encoding has one list, Default encoding, with Guess encoding, UTF-8, UTF-8 BOM, UTF-16 and UTF-32 forms, the Windows, ISO-8859, Mac Roman, CP, KOI8 and CJK sets. Conflict Prevention has the check `Enable proactive conflict detection with target branch` and a Base branches box with one pattern per line, such as `origin/main`, `origin/**` and `!origin/abc`. GitNeat has the repo pages Gitflow, Git Hooks, Commit and LFS.
- Decision: GitNeat does not build them. No feature reads a file encoding: the diff view and the editor use UTF-8. No feature compares the active branch with a target branch in the background.
- Limits: The gap stays open. Conflict detection would need a background merge check per branch. An encoding list would need a decoder in the Rust core.
- Limits (nineteenth pass): D204 reads SSH, Notifications and Experimental. GitNeat still has no code behind them, so no page was added.

## D191. GitKraken parity, sixteenth pass: platforms
- Evidence: Same as D184. The task forbids a push, so the CI matrix did not run.
- Decision: The Rust core tests ran in the `rust:1` Linux container. The copy needs the package.json file committed, because `file_history_page_windows_the_scan` reads it. Result: 90 passed, 0 failed.
- Limits: The Linux UI and Windows did not run. The gap stays open. 

## D192. GitKraken parity, seventeenth pass: tag merge message
- Evidence: In GitKraken 11.9 the tag menu item `Merge main into v2` moves the tag to HEAD and keeps it annotated with its old message. It also sets the pending commit summary `Squash merge main into v2`. The text shows in the WIP row of the graph and in the summary field once the working tree has a change. The item `Fast-forward v2 to main` sets no message. The text comes from `CommitMessage-SquashMerge`, which GitKraken also uses when `SQUASH_MSG` is missing.
- Decision: The item `Merge X into T` on a tag runs the same move as Fast-forward, then sets the pending summary `Squash merge X into T`. The WIP row of the graph shows the pending summary in place of `// WIP`. Live check in GitNeat: after the item and a new file, the row and the form both read `Squash merge main into v2`.
- Limits: The summary lives in the memory of the app, as in GitKraken. A restart clears it. D187 no longer lists this gap.

## D193. GitKraken parity, seventeenth pass: Commit panel
- Evidence: Live audit of the WIP panel of GitKraken 11.9 on a clone with a modified, a deleted, an untracked and a staged file. The row counts read `2 modified, 1 added, 1 deleted`. The file menus match GitNeat for all four states, except the items in Limits. The form has the tabs Commit, Stash and Cloud Patch. The Commit tab has Amend previous commit, the summary with the counter 72, Description and Commit options with one check, Push after committing. The button text follows `src/strings`: `Stage Changes to Commit` with no staged file, then `Type a Message to Commit` with no message, then `Commit Changes to 1 File` or `Commit Changes to N Files`, or `Amend Previous Commit`. The suffixes are ` and Push` and ` (Skip Hooks)`.
- Evidence: The Stash tab has the placeholders `Stash title` and `Description`, no counter and no Amend or options. The summary text is shared with the Commit tab. The button reads `Stage Changes to Stash`, `Type a Message to Stash` or `Stash Changes to N Files`. N counts staged files. A run on a clone stashed only the staged file. The unstaged and untracked files stayed. The stash message was the title with no `On main:` prefix. The title and the description do not clear until the stash runs.
- Decision: GitNeat uses the same button texts. The panel has the tabs Commit and Stash. The Stash tab runs `git stash push --staged -m <title>` through the new action `stashStaged`. The summary is shared. The tabs hide during a merge or rebase. Live check in GitNeat: a stash of `b.txt` with the title `wip stash` left `a.txt`, `c.txt` and `untracked.txt` as they were.
- Limits: The Cloud Patch tab, the AI sparkle buttons and `Compose commits with AI` stay out (D11). GitKraken stores the stash message without `On main:`. GitNeat keeps the git prefix. The file menu in GitKraken also has `Edit file` and `Delete file` on a modified file and the label `Open in external diff tool` when a tool is set. GitKraken also keeps a different order. These stay as before.
- Limits (eighteenth pass): D196 hides Unstage All Changes when no file is staged. GitKraken also shows `Edit file` and `Delete file` in the menu of a file in a commit. GitNeat still omits both.
- Limits (nineteenth pass): D201 adds Delete file to the menu of a file that exists in the working directory. Edit file stays out. The diff tool label follows the tool setting in both apps.

## D194. GitKraken parity, eighteenth pass: graph branch and commit menus
- Evidence: A live audit of the graph menus in GitKraken 11.9 on a clone with a merge commit, a worktree branch, a remote only branch and a branch with a remote. The row menu of a commit with several refs holds one submenu for each ref group. A submenu has no `this commit` entries, no Rename, no Drop and no rebase items. `Checkout` and `Create worktree from` are flat when the group has one target. The Solo submenu lists the full ref names as checkboxes, such as `refs/heads/side`. The delete items list every ref of the group, also the current branch, then `Delete A and B` for two refs, or `Delete all "A" branches (local && remote)` for more. A delete of the current branch shows the error toast `Delete Failed: refs/heads/main` with `Cannot delete currently checked out branch. Switch branches first.`. The menu of the HEAD branch has `Apply patch` before Rename. A branch that is behind HEAD has `Fast-forward X to Y`, `Merge Y into X` and `Rebase Y onto X`. Remote refs get the same items. The item `Merge Y into X` on a branch checks out X and merges Y into it. A fast-forward of a remote ref checks out the remote ref detached and shows the toast `Merged` with `Y into origin/X`. `Interactive Rebase Y onto X` shows only when the commits of HEAD above X are linear. The branch pill menu ends with the two tag items. A commit row shows `Interactive Rebase N children of <sha>` on the first merge commit below HEAD. `Move commit down` needs a parent and a grandparent with one parent each. The pill order is the current branch, groups with a local and a remote ref, local only refs, remote only refs, then tags.
- Decision: GitNeat follows these rules. `rangeInfo` gets `canMoveDown` and `rebaseOk`. `hasMerges` counts the range after the commit. The ref group submenu is named after the base name. The new handlers are `deleteRef`, `deleteRefs`, `mergeIntoRef` and `applyPatch`. The sha in the rebase label has six characters. Live check: `Delete main` gave the same toast text in both apps. All menus of the audit clone matched in labels, order, separators and submenus, except the items of D11.
- Limits: GitNeat leaves out `Explain Branch Changes`, `Recompose with AI`, `Share commit as Cloud Patch` and `Push X and start a pull request` (D11). The run of `Merge Y into X` used the Squash setting that GitKraken had on in that clone. `Apply patch` opens a native file dialog and was not run. The pill column of GitNeat is narrower than in GitKraken, so a long name truncates sooner.
- Limits (nineteenth pass): D199 covers the branch pill menu with two selected commits. D200 compares the toast, banner, pending message and git state of Merge Y into X, Fast-forward and Delete both. The run of Merge Y into X used the Squash setting of the GitKraken repository, which was off.

## D195. GitKraken parity, eighteenth pass: two selected commits
- Evidence: With two commits selected by Cmd+click, GitKraken shows the full menu of the commit under the cursor. `Cherry pick commit` becomes `Cherry pick N commits`. `Edit commit message` shows only for the HEAD commit. The rebase group has `Interactive Rebase N children of <sha>`, `Squash N commits` when the commits are adjacent, `Drop N commits` when all are droppable, and `Move N commits up` or `Move N commits down`. The copy group has `Copy commit sha` and `Create patch from commits`. A drop asks `Are you sure you want to drop N commits?` in a banner with `Drop commits` and `Cancel`. A squash asks nothing and shows no toast. A squash of `sq-2` and `sq-3` gave the subject `sq-2` and the body `sq-3`.
- Decision: The commit menu takes the list of selected shas. The old short multi menu stays only when the working directory row is in the selection. The action `movePlanMany` moves a block of adjacent commits. The drop uses the banner and the squash asks nothing. Live check: a drop of two commits and a squash of two commits gave the same history and the same message in both apps.
- Limits: `Recompose N commits with AI` stays out (D11). The multi menu of a branch pill with a selection was not captured.
- Limits (nineteenth pass): D199 adds the multi selection to the branch pill menu. Cherry pick and Create patch change their labels. No other item changes.

## D196. GitKraken parity, eighteenth pass: commit panel
- Evidence: The detail panel of a normal commit matches in header, message box, author line, parent link, counts, Path and Tree, View all files and the file row. The merge conflict banner `1 file conflict in working directory` with `View Conflict`, the WIP header `Merge conflicts detected`, the sections Conflicted Files and Resolved Files, and the Amend previous commit state with the message `sq-2` and the description `sq-3` match. With one unstaged file and no staged file GitKraken shows no Unstage All Changes button. The menu of a file in a commit has `Open in external diff tool` in GitKraken and `Open in diff tool` in GitNeat when no tool is set. GitNeat shows the line `Merging X into Y` for a merge that git started outside the app. GitKraken shows no such line there.
- Decision: GitNeat hides Unstage All Changes while no file is staged.
- Limits: A rebase with conflicts was not captured in this pass. D75 and D185 cover it. The Cloud Patch tab and the AI buttons stay out (D11). The Stash tab shows text where GitKraken shows icons.
- Limits (nineteenth pass): D198 captures the rebase with conflicts. D201 settles the Delete file item and the diff tool label of the file menu in a commit.

## D197. GitKraken parity, eighteenth pass: Editor and UI Customization pages
- Evidence: The GitKraken nav has General, SSH, Integrations, GitKraken AI, External Tools, Notifications, UI Customization, Commit Signing, Editor, In-App Terminal, Experimental, then the repo pages Encoding, Gitflow, Git Hooks, Commit, Conflict Prevention and LFS, Issue Tracker and Team. GitNeat has General, External Tools, UI Customization, Commit Signing, Editor and In-App Terminal, then Gitflow, Git Hooks, Commit and LFS. The Editor page has Show Only Monospace Fonts (on), Font (placeholder `Menlo (Default)`), Font Size 12, Tab Size 4, End of Line Character (LF or CRLF, default LF), Syntax Highlighting, Show Line Numbers and Word Wrap. The UI Customization page has Theme, Notification Location (default Bottom Left), Date/Time and locale fields, workspace and group colors, Show toolbar icon labels, Enable spell checking, Display author initials, Show ghost branch/tag, Highlight associated rows, then the graph checks for branches and tags, author, date/time, message, description, sha and tree, then Hide Launchpad. The graph checks default to author off, date off, sha off and the others on.
- Decision: GitNeat adds the graph checks to UI Customization in the same order. They share the saved column state of the graph header menu.
- Limits: GitNeat has no SSH, Notifications, Experimental, Integrations or Issue Tracker pages. Integrations, Issue Tracker and AI are D11 features. The Editor page lacks the monospace filter (D183) and End of Line Character: the editor has no code that writes line endings. UI Customization lacks Theme (GitNeat has one theme), the date and locale fields, the color pickers, spell checking, the initials switch and the row highlight switch.
- Limits (nineteenth pass): D204 compares SSH, Notifications and Experimental. The GitKraken list also has a Profiles page, which is an account feature (D11). GitNeat adds no page.
- Limits (twentieth pass): D216 adds the Date/Time Locale list. Spell checking, initials, row highlight, the format fields and the monospace filter stay out for the reasons in D216.

## D198. GitKraken parity, nineteenth pass: rebase with conflicts
- Evidence: The pill item `Rebase side onto main` on a clone with a conflict on `a.txt` stopped with the toast `Rebase Failed` and the text `There are merge conflicts that need to be resolved`. GitKraken selected the WIP row at once. The right panel read `Rebase conflicts detected`, then `Rebasing side onto main`, then `Conflicted Files (1)` with `Mark All Resolved`, then `Resolved Files (0)`. The form had Amend previous commit and the text `Rebasing commit 1 out of 2`, the subject and a `# Conflicts:` list. The buttons were `Skip Commit` and `Abort Rebase`. After `git add` on the file, the panel stayed in the rebase view with `Conflicted Files (0)`, `Resolved Files (1)` and the buttons `Continue Rebase` and `Abort Rebase`. A click on Continue Rebase gave the toast `Rebase Successful` and the history `side-change`, `side-two` on `main`. The graph row read `A file conflict was found when attempting to merge into HEAD`. GitKraken showed no blue banner on the old commit.
- Decision: The rebase failure toast has the title `Rebase Failed` and the merge conflict text. A rebase that starts selects the WIP row. The WIP panel stays in the rebase or merge view while the operation runs, with the header, the Rebasing line and the Conflicted Files section with a count of 0. Continue Rebase shows the toast `Rebase Successful`. Live check in GitNeat: the same toast, the same panel after resolve, the same history.
- Limits: GitKraken shows the tabs Commit and Cloud Patch in the form during a rebase. GitNeat hides the tabs (D193). A resolved file has a green check in GitKraken and a pencil in GitNeat. Skip Commit and Abort Rebase were not run. The merge view was not re-checked in GitKraken after a full resolve, so it follows the rebase rule.
- Limits (twentieth pass): D206 runs Skip Commit and Abort Rebase. D207 shows that a merge does not follow the rebase rule after a full resolve.
- Limits (twenty-first pass): D219 runs an interactive rebase that stops on a conflict. The toast and the state match the plain rebase.

## D199. GitKraken parity, nineteenth pass: pill menu with two selected commits
- Evidence: Two commits selected by Cmd+click, then a right click on the pill `topic`. The menu has the items of the single menu. `Cherry pick commit` is `Cherry pick 2 commits`. `Create patch from commit` is `Create patch from commits`. `Share commit as Cloud Patch` is `Share commits as Cloud Patch` (D11). No Squash, Drop or Move items show in the pill menu.
- Decision: `refMenu` takes the selected commits when the row of the pill is part of the selection. The Rust `ref_menu` sets the multi info from them. Live check: the menu matches in labels, order, separators and submenus, except the items of D11.
- Limits: A selection that includes the working directory row still uses the short multi menu.

## D200. GitKraken parity, nineteenth pass: Merge, Fast-forward and Delete both
- Evidence: On `/tmp` clones with the Squash setting off (GitKraken Commit page, read only). `Merge topic into main` made a merge commit `Merge branch 'topic'` and showed the toast `Merged` with `topic into main`. `Fast-forward main to topic` moved `main` and showed the same toast. `Delete del and origin/del` showed a banner `This is a destructive operation, are you sure you want to delete "del" at this node, including remotes?` with `Delete` and `Cancel`. The toasts were `Deleted: refs/remotes/origin/del` then `Deleted: refs/heads/del`. The bare remote lost the branch. A single `Delete ff-renamed` showed the banner `...delete "ff-renamed"?` and the toast `Deleted: refs/heads/ff-renamed`. No pending message was set with Squash off.
- Decision: The menu merge, the merge into a branch and the fast-forward show the toast `Merged`. Delete both and a single delete use the banner and the toasts above. Live check: git state, toasts and banner text match.
- Limits: The merge toast also shows for a merge from a drop, because both use one action. The drop toast was not captured. The Squash on path keeps D186 and shows no toast. A delete of an unmerged branch keeps the Force delete dialog of GitNeat. (Twentieth pass: D211 removes the dialog.)
- Limits (twentieth pass): D207 captures the merge from a drop with no conflict: the toast is `Merged`, as for the menu item.

## D201. GitKraken parity, nineteenth pass: commit file menu
- Evidence: A file in a commit that exists in the working directory has the menu File History, File Blame, Open in diff tool, Open in external editor, Open file in default program, Show in Finder, Copy file path, then a group with `Edit file` and `Delete file`. A file that is gone from the working directory has only the first, third and Copy file path groups. The bundle shows the rule: both items need `fileExists`, and Edit file also needs a file that is not open for editing. The label is `Open in diff tool` when no tool is set and `Open in <tool label>` when a tool is set. The GitKraken profile had a tool, so it read `Open in external diff tool`. `Delete file` shows the banner `Are you sure you want to delete 't3.txt'?` and the toast `Deleted 't3.txt'` of kind info.
- Decision: GitNeat adds `Delete file` to the menu of a file in a commit and to the menu of every single file in the WIP panel, as a last group. The confirm is a banner with the same text. The toast has the kind info. The label rule was already the same, so it did not change.
- Limits: `Edit file` stays out. It opens the file in an editable in-app editor, and the file view of GitNeat is read only. A deleted file in the WIP panel still shows the open items, because the missing check needs the history flag.

## D202. GitKraken parity, nineteenth pass: left panel menus
- Evidence: The header menus of Local, Remote, Worktrees, Stashes, Tags and Submodules match: Hide all and Show all, Maximize this section and the section checks. GitKraken adds the sections of D11. The row menus of a stash, a tag and a submodule match, except D11 items. The worktree row of the current worktree has no actions in both apps. The row menu of a local or remote branch ends with `Create tag here` and `Create annotated tag here` in GitKraken. The remote header menu has no `Copy link to remote` for a remote with a local path.
- Decision: The left panel branch menu ends with the two tag items. The remote menu shows `Copy link to remote` only if the remote has a web address.
- Limits: GitKraken uses a globe icon for a remote and a home icon for the current worktree. GitNeat shows a cloud and a tree. GitNeat shows the folder name at the right of the worktree row. GitKraken shows the path in a tooltip. A GitHub remote was not available, so the item text for it is unchecked. (Twentieth pass: D212 checks it.)

## D203. GitKraken parity, nineteenth pass: dialogs, stash panel and toolbar
- Evidence: The Branch button opens the input `enter branch name` on the head row and shows the toast `Checkout Successful` with `refs/heads/<name>` after Enter. A checkout from the menu shows the same toast. Rename shows a banner `Rename 'ff-target' to:` with the name, `Submit` and `Cancel`. Enter submits and the toast reads `Rename Successful` with `ff-target to ff-renamed`. The discard button of the WIP panel shows a banner with `Reset All`. The text is `This will discard all staged and unstaged changes, including new untracked files. Are you sure you want to discard all changes?` A single unstaged file shows `This will permanently discard unstaged changes to "a.txt". Are you sure you want to continue?` with the button `Discard Unstaged Changes`. The bundle gives the reset text and the buttons `Reset File` and `Reset Files` for staged and untracked files. Discard shows no toast. The panel of a selected stash has the header `commit: <sha>`, no Apply, Pop or Delete buttons and the message without the `WIP on <branch>:` prefix. The graph node of a stash has an inbox icon. The Pull dropdown has the same title and four choices.
- Decision: GitNeat uses the same banners, texts, buttons and toasts. The Branch button and the palette command pass the head sha. The stash panel and the node follow GitKraken.
- Limits: The Pull dropdown is a native menu in GitNeat and a page popup in GitKraken. The palette has no collapse arrow. The recent list of the repository dropdown was empty because the test profile is new. A stash message edit now starts from the text without the prefix. The keyboard shortcuts, Cmd+F search and Escape behave the same. Cmd+K, the tab menu and Undo and Redo were not re-run. (Twentieth pass: D214 runs Undo and Redo for a checkout.)
- Limits (twenty-first pass): D228 reads the Repository dropdown: the header has a clock icon.

## D204. GitKraken parity, nineteenth pass: Preferences SSH, Notifications and Experimental
- Evidence: The nav of GitKraken is General, Profiles, SSH, Integrations, GitKraken AI, External Tools, Notifications, UI Customization, Commit Signing, Editor, In-App Terminal and Experimental, then Encoding, Gitflow, Git Hooks, Commit, Conflict Prevention, LFS, Issue Tracker and Team. The nav of GitNeat is General, External Tools, UI Customization, Commit Signing, Editor and In-App Terminal, then Gitflow, Git Hooks, Commit and LFS. SSH has Use local SSH agent, a private key path with Browse, a public key path with Browse, Generate new Private/Public key with Generate, and Use default Git Credential Manager. Notifications has Enable Desktop Notifications (off) and Receive Marketing Notifications (on). Experimental has the text about experimental features, a feedback link, the check Use Git Executable (on), the list Git Executable with the bundled and system git, and the Cloud Patches text.
- Decision: GitNeat adds none of these pages. GitNeat runs the git on its path and the system ssh with an askpass helper (D90). It has no key store, no desktop notification code and no choice of git program. A field without code would mislead.
- Limits: The gap stays open. A git executable setting needs a path in the runner of the core. SSH keys need a key generator. Desktop notifications need a host call in both hosts. The values read from the SSH page include home folder paths, so none are recorded here.
- Limits (twenty-second pass): D241 lists what each missing page needs.

## D205. GitKraken parity, nineteenth pass: platforms
- Evidence: No Windows or Linux machine and no self hosted runner exists. The task forbids a push, so the CI matrix did not run.
- Decision: The Rust core tests ran in the `rust:1` Linux container (aarch64) on a copy with three commits. Result: 92 passed, 0 failed.
- Limits: The Linux UI and Windows did not run. The gap stays open.

## D206
. GitKraken parity, twentieth pass: rebase skip, abort and toast lifetime
- Evidence: On a `/tmp` clone with a conflict on `a.txt`, `Rebase side onto main` stopped on commit 1 of 2. A click on `Skip Commit` dropped `side-change`, applied `side-two` and gave the green toast `Rebase Successful` with no text. `Abort Rebase` gave no toast. It restored the old `side` commits and selected the commit panel of the HEAD commit. The red toast `Rebase Failed` closed by itself after about 10 seconds.
- Decision: `skipOperation` shows the toast `Rebase Successful` when the skip succeeds. An error toast closes after 10 seconds, a success or info toast after 3.5 seconds. Live check in GitNeat: same toast, same history after Skip Commit, same state after Abort Rebase.
- Limits: A skip that stops on a second conflict shows the error toast of GitNeat, which was not compared. D143 and D73 said an error toast stays open: it closes after 10 seconds. The close button stays.

## D207. GitKraken parity, twentieth pass: merge with conflicts
- Evidence: `Merge topic into main` with a conflict showed the red toast `Merge Failed` with `There are merge conflicts that need to be resolved`. GitKraken selected the WIP row at once, as for a rebase. The panel read `Merge conflicts detected`, `Merging topic into main`, `Conflicted Files (1)` with `Mark All Resolved`, and the buttons `No Changes to Merge` and `Abort Merge`. After `Mark All Resolved` the panel changed to the normal WIP panel: the header `1 file change on main` with the trash button, `Unstaged Files (0)`, `Staged Files (1)` with `Unstage All Changes`. The graph row showed the summary `Merge branch 'topic'` and a pencil with 1. The form kept the merge summary and the buttons `Commit and Merge` and `Abort Merge`. `Commit and Merge` gave the toast `Merged` with `topic into main` and a merge commit with two parents. A merge from a drop with no conflict gave the same toast as the menu item.
- Decision: A merge that starts selects the WIP row. When no conflicted file is left, a merge shows the normal WIP header and file sections. A rebase keeps the rebase view (D198). Live check in GitNeat: same panel, same buttons, same toast and the same merge commit.
- Limits: GitKraken dims the graph rows that are not part of the merge while the conflict stands. GitNeat does not. D198 assumed the rebase rule for a merge: the merge rule is different, as above. A merge from a drop with a conflict was not run.
- Limits (twenty-first pass): D221 finds no dimmed rows in a second capture.

## D208. GitKraken parity, twentieth pass: cherry-pick with conflicts
- Evidence: `Cherry pick commit` on `topic-change` showed the banner `Do you want to immediately commit the cherry picked changes?` with `Yes`, `No` and `Cancel`. A `Yes` that conflicted gave the red toast `Cherry pick Failed` with `There are merge conflicts that need to be resolved`. GitKraken selected the WIP row. The panel read `Merge conflicts detected` with no `Merging X into Y` line, then `Conflicted Files (1)` with `Mark All Resolved` and `Resolved Files (0)`. The summary held `topic-change`, the description was empty, and the button read `Stage Changes to Commit`. GitKraken showed no top bar for the cherry-pick and no Abort button. `Cancel` left the tree clean.
- Decision: Any operation that starts selects the WIP row. During a cherry-pick the summary starts with the subject of the picked commit. Live check in GitNeat: same toast, same panel, same button text, same summary.
- Limits: GitNeat keeps the top bar `A cherry-pick is in progress` with Continue and Abort. GitKraken has no such bar and no Abort button, so the user has no way out in the app. GitNeat keeps it as a safe exit. A revert with conflicts and a stash apply with conflicts were not captured in this pass.
- Limits (twenty-first pass): D219 runs a revert with conflicts. It matches the cherry-pick panel. D220 removes the top bar.

## D209. Banner clicks lost in a wide window
- Evidence: A user report: the push banner with the remote, the branch name, Submit and Cancel shows but no control reacts. It happens in a full screen window and not in a small one. The banner is `position: fixed` at the top. The tab bar below it has `-webkit-app-region: drag`. The tabs have `no-drag`. A banner control over a free part of the tab bar takes the drag region, and macOS uses the click to move the window. A small window has tabs under the controls, so they work. CDP mouse events skip this rule, so the harness could not show it.
- Decision: `.confirm-banner` has `-webkit-app-region: no-drag`. All banners (push upstream, rename, discard, drop confirm) use the same class.
- Limits: D210 covers the narrow layout of the same banner. A real mouse test in a full screen window was not possible here. The computed style was checked over CDP. D203 and D200 describe banners that the harness answered over CDP only.
- Limits (twenty-first pass): D230 repeats the check with a real mouse at 1500, 2294 and 900 px. The click works.

## D210. Banner layout in a narrow window
- Evidence: A user report: the force push banner has dead buttons and its text runs out of the buttons in a small window. The banner had a fixed height of 44 px with no wrap. Dead buttons have the cause in D209.
- Decision: `.confirm-banner` wraps its items and has a minimum height in place of a fixed height. Buttons keep their text on one line and do not shrink.
- Limits: Not compared with GitKraken at a narrow width. A real mouse test in a narrow and a full screen window was not possible here.
- Limits (twenty-first pass): D230 repeats the check with a real mouse at 900 px. The click works. The window cannot go below 900 px.

## D211. GitKraken parity, twentieth pass: delete of an unmerged branch
- Evidence: `Delete unm` on a branch with a commit that no other branch holds showed the banner `This is a destructive operation, are you sure you want to delete "unm"?` with `Delete` and `Cancel`. A click on Delete removed the branch and showed the toast `Deleted: refs/heads/unm`. GitKraken showed no second prompt and no force text. GitNeat showed the same banner, then a dialog `Branch not merged` with `unm is not fully merged. Delete anyway?` and `Force delete`.
- Decision: The delete of a local branch forces the delete after the banner. The dialog is gone. The tests and golden files follow.
- Limits: The reflog of the GitKraken clone shows the branch tip, so a restore by sha works in both apps. D200 lists the dialog as a limit: it no longer applies.

## D212. GitKraken parity, twentieth pass: GitHub remote and worktree panel
- Evidence: A remote with the URL `https://github.com/example/example.git` and no fetch. The row has a GitHub mark in GitKraken. The row menu is `Fetch gh`, `Edit gh`, `Remove gh`, `View gh on GitHub.com`, `Hide`, `Solo` and `Copy link to remote: gh`. The service name comes from `nameLabel` in the bundle: GitHub.com, GitLab.com, Bitbucket.org, Azure DevOps, and others for self managed hosts. The header menu has the section checks and no item for the remote. The worktree row menu is `Open this worktree`, `Remove this worktree`, a separator and `Lock this worktree`. The row tooltip shows `Working directory:` and the path. The Worktrees header has a refresh button and a plus button. The plus button opens the panel `Create Worktree` with `Reference to checkout` (a list with a chevron, empty), `Worktree branch to create`, `Working directory` with `Browse`, and a disabled button `Create Worktree`.
- Decision: The `View on` item uses the service name of GitKraken for the four known hosts and keeps the lower case host for others. The row of a GitHub remote shows the GitHub mark. The button of the Create Worktree panel stays disabled while the reference or the directory is empty. Live check in GitNeat: same item text, same icon, same disabled state. The worktree row menu already matched.
- Limits: GitNeat shows the reference as a text field and not as a list with a chevron. GitKraken shows the home icon on the main worktree row and the path in a tooltip. GitNeat shows the tree icon and the folder name at the right. GitNeat has no refresh button in the Worktrees header. GitKraken has no `Stashes` item in the header menu of this repository. GitNeat lists it. The GitLab, Bitbucket and Azure icons and the deep link text for them were not captured. The remote was never fetched.
- Limits (twenty-first pass): D224 adds the list and the refresh button.

## D213. GitKraken parity, twentieth pass: stash apply with conflicts
- Evidence: `Apply Stash` on a stash that conflicts with HEAD showed the red toast `Error Applying Stash` with `There are merge conflicts that need to be resolved`. The stash stayed in the list. GitKraken selected the WIP row. The panel read `Merge conflicts detected`, `Conflicted Files (1)` with `Mark All Resolved` and `Resolved Files (0)`. The summary held the stash text with no `WIP on` prefix, for example `375036a main-change`. The button read `Stage Changes to Commit`. The graph row read `A file conflict was found when attempting to merge into main`. No top bar and no Abort button showed.
- Decision: The WIP row is selected when conflicted files appear, also with no merge, rebase or pick state. Live check in GitNeat: same toast, same panel, same button text, same stash list.
- Limits: GitNeat leaves the summary empty. Git writes no message file for a stash apply, so the text needs the stash subject from the stash list. A pop with conflicts was not run. GitNeat has no way to abort a stash apply in the app, as in GitKraken.
- Limits (twenty-first pass): D219 runs a pop with conflicts. D222 fills the summary.
- Limits (twenty-first pass): D222 fills the summary.

## D214. GitKraken parity, twentieth pass: Undo, Redo and Push toasts
- Evidence: Undo and Redo show a green toast with the title `Undo Successful` or `Redo Successful`. The text is the friendly reflog message of the original action: `Checkout from "topic" to "main"` for a checkout and `Commit "topic-change"` for a commit. The strings in `en-us.json` are Commit, Commit amend, Checkout from, Reset to, Rebase from, Discard and Delete branch. A failed run shows `Undo Failed` or `Redo Failed`. The toolbar tooltip uses the same text: `Undo Commit "topic-change"`. A first push of `main` to a bare remote in `/tmp` showed the banner `What remote/branch should "main" push to and pull from?`, then the green toast `Pushed Successfully` with `main to origin`. The banner in GitKraken matches GitNeat in text, fields and buttons.
- Decision: GitNeat shows the toasts `Undo Successful` and `Redo Successful`. A checkout entry reads `Checkout from "A" to "B"`. Other entries show their label. Live check: Undo and Redo of a checkout gave the same toast text in both apps. The push toast matched with no change.
- Limits: A commit entry has the label `Commit` and no message in GitNeat, so its text differs from `Commit "message"`. Reset, rebase and discard entries were not compared. The Pull toasts and a rejected push against the bare remote were not run in this pass. D203 lists Undo and Redo as not re-run: this entry covers the checkout case only.
- Limits (twenty-first pass): D223 adds the commit message to the label.
- Limits (twenty-first pass): D225 runs the Pull toasts and the push banners against a bare remote. Only one text differed.
- Limits (twenty-second pass): D235 compares the reset, rebase and discard entries.
- Limits (twenty-third pass): D243 shows that a click on an item runs it once and keeps the default.

## D215. GitKraken parity, twentieth pass: create tag flow
- Evidence: `Create tag here` and `Create annotated tag here` in the row menu of a commit open an input `enter tag name` at the branch column. A plain tag is created on Enter and shows the green toast `Created Successfully` with `refs/tags/v8`. An annotated tag shows a banner after the name: `Message:` with the input `Annotation message`, a `Submit` button that is dim while the input is empty, and `Cancel`. Enter in the input submits. The toast is `Annotated Successfully` with `refs/tags/v9`. The tag message in git is the text of the input.
- Decision: GitNeat uses the banner for the annotation message in place of the dialog `Create annotated tag`. Submit stays disabled while the message is empty and Enter does nothing then. Both tag flows show the GitKraken toasts. The golden test for an annotated tag with an empty message is gone, because the form blocks it.
- Limits: The Create Tag dialog of the Actions menu (not the row menu) was not compared. Escape in the banner was not compared.
- Limits (twenty-first pass): D226 compares Create Tag from the palette and Escape in the input. Both match.

## D216. GitKraken parity, twentieth pass: UI Customization date locale and open gaps
- Evidence: The GitKraken page UI Customization, read only, lists these fields in order: Theme (default GitKraken Dark), Notification Location (Bottom Left), Date/Time with a link to the format help and the text `Restart GitKraken Desktop for changes to take effect.`, Date/Time Locale, the formats Date Format, Date word Format, Date/Time Format and Date verbose Format, Default Workspace Color, Default color for default groups, then the checks. Date/Time Locale is a list that starts with `System [system]` and then holds 136 entries of the form `Afrikaans [af]: 17 Desember 2026`, with a sample of today. The defaults of the checks: toolbar icon labels on, spell checking on, `Display author initials and generic remote icons instead of avatars` off, ghost branch on, highlight associated rows on, branches and tags on, author off, date off, message on, description Always, sha off, tree on, Hide Launchpad off.
- Decision: GitNeat adds the list Date/Time Locale with the same entries, the same label form and the default `System [system]`. The commit panel dates, the graph date column and the blame and history dates use the chosen locale. The commit panel keeps the form `12/17/2026 @ 1:54 PM` for the English locale.
- Limits: The four format fields stay out: they take a moment.js pattern and GitNeat has no formatter for it. Spell checking needs a new host call in Electron and Tauri. The initials switch has nothing to switch: GitNeat always shows initials and has no avatar images. Highlight associated rows needs a hover link between a pill and its rows that the graph does not have. The Editor page Show Only Monospace Fonts needs a font list from the host (D183). Theme and the color fields stay out (D197). The locale change was checked in the English default only. Other locales were not run in the app.
- Limits (twenty-second pass): D241 lists what each missing field needs.

## D217. GitKraken parity, twentieth pass: tab menu, Escape and Cmd+K
- Evidence: The tab menu of GitKraken is `Close tab`, `Close other tabs`, `Close tabs to the right`, `Alias repository`, a separator and `Reopen Closed Tab`. The enabled states depend on the tab count. GitNeat has the same items in the same order. Escape in the push banner (`What remote/branch should "x" push to and pull from?`) does not close it in GitKraken. It does not close it in GitNeat. Cmd+K opens nothing in both apps.
- Decision: No change. The menus, the Escape rule and the Cmd+K rule match.
- Limits: Tab drag, the Repository dropdown with recent repositories, the Clone and Init dialogs, hunk and line staging, blame and file history toolbar, and Pull and Push error toasts against a bare remote were not compared in this pass. Escape in the other dialogs was not compared.
- Limits (twenty-first pass): D225 covers Pull and Push against a bare remote.
- Limits (twenty-first pass): D226 compares Escape in the Clone and Init dialogs and the tag input. All close with no change.
- Limits (twenty-first pass): D227 compares the diff toolbar and the blame view.
- Limits (twenty-first pass): D228 compares tab drag, the Repository dropdown and Escape in the dialogs and the discard banner.

## D218. GitKraken parity, twentieth pass: platforms
- Evidence: No Windows or Linux machine and no self hosted runner exists. The task forbids a push, so the CI matrix did not run.
- Decision: The Rust core tests ran in the `rust:1` Linux container (aarch64) on a copy with three commits. Result: 92 passed, 0 failed.
- Limits: The Linux UI and Windows did not run. The gap stays open.
- Limits (twenty-first pass): D231 repeats the Linux core test run: 92 passed.

## D219. GitKraken parity, twenty-first pass: conflicts in interactive rebase, revert and stash pop
- Evidence: On `/tmp` clones with a conflict on `a.txt`. `Interactive Rebase side onto main` opens a full view in GitKraken: the header `Interactive Rebase`, `Rebasing side onto main`, one row per commit with a Pick list, and the buttons `Reset`, `Cancel Rebase` and `Start Rebase` over the commit panel. `Start Rebase` stopped on the conflict with the red toast `Rebase Failed` and `There are merge conflicts that need to be resolved`. The graph row read `A file conflict was found when attempting to merge into HEAD`. State: detached HEAD, `UU a.txt`, `rebase-merge` folder. `Revert commit` on a commit that conflicts showed the banner `Do you want to immediately commit the reverted changes?` with `Yes`, `No` and `Cancel`. `Yes` gave the red toast `Revert Failed` with the merge conflict text. The panel read `Merge conflicts detected`, `Conflicted Files (1)` with `Mark All Resolved`, `Resolved Files (0)` and the button `Stage Changes to Commit`. The summary was `Revert "topic-change"` and the description was `This reverts commit <sha>.`. `Pop` with a conflict gave the red toast `Error Applying Stash`, the same as Apply. The stash stayed in the list. The GitKraken panel showed a stale `Merging side into <sha>` line from the earlier rebase, so that line is not evidence for a revert.
- Decision: Revert asks the commit question first, with the same banner. `No` runs `git revert -n`. A revert that conflicts shows the GitKraken toast text. During a revert the summary and description come from the git message file. Live check in GitNeat: interactive rebase gave the same toast and state, revert gave the same toast, panel, summary, description and button, pop gave the same toast and kept the stash.
- Limits: GitNeat opens the interactive rebase as a dialog and not as a full view with the commit panel. A full view needs a new layout state in the repository view. Cancel and Reset of the GitKraken view were not run. GitKraken has the Show Commit Details Panel check in the View menu: a click on the WIP row toggled it off in this session, and the check was clicked back on.
- Limits (twenty-second pass): D232 runs Reset and Cancel Rebase in both apps. The dialog stays.
- Limits (twenty-third pass): D251 replaces the rebase dialog with a full view.

## D220. GitKraken parity, twenty-first pass: no top bar for cherry-pick and revert
- Evidence: GitKraken shows no bar and no Abort button during a cherry-pick or a revert with conflicts (D208, D219). The graph and the commit panel hold the whole state.
- Decision: GitNeat removes the bar `A cherry-pick is in progress` with Continue and Abort. The commit form continues the operation: the summary starts from the git message and the commit button commits.
- Limits: The user has no Abort button in the app, as in GitKraken. A user can run `git cherry-pick --abort` or `git revert --abort` in the in-app terminal. GitNeat has no safe exit in the form. A hook for it would need a new item in the WIP panel that GitKraken does not have.

## D221. GitKraken parity, twenty-first pass: graph rows during a merge conflict
- Evidence: D207 said GitKraken dims graph rows outside a merge. A merge of `topic` into `main` with a conflict was captured again. The computed color of every row text is `rgba(255, 255, 255, 0.75)` and every opacity on the path is 1. The lanes and the rows looked the same as before the merge.
- Decision: No change. GitNeat does not dim rows.
- Limits: The claim of D207 does not hold in the build 11.9. If a dim exists, it is a lane color change that the DOM check does not show.

## D222. GitKraken parity, twenty-first pass: stash apply summary
- Evidence: After a stash apply or pop that conflicts, the GitKraken summary holds the stash text without the `WIP on` prefix, for example `7e211ff side-two` (D213). A summary the user typed before stays.
- Decision: A failed apply or pop sets the summary to the stash text when no summary exists. Live check in GitNeat: the summary read `7e211ff side-two`.
- Limits: GitNeat sets the summary on any failed apply, also when the failure is not a conflict. The renderer cannot tell the reason without a new status call.
- Limits (twenty-second pass): D240 fills the summary only for a conflict.

## D223. GitKraken parity, twenty-first pass: Undo toast text for a commit
- Evidence: GitKraken shows `Commit "topic-change"` in the Undo toast and in the tooltip (D214).
- Decision: A commit made in GitNeat records `Commit "<subject>"` and an amend records `Commit amend "<subject>"`. The Undo and Redo toasts and the tooltip use it. A commit made outside GitNeat already had the text.
- Limits: Reset, rebase and discard entries were not compared.
- Limits (twenty-second pass): D235 compares the reset, rebase and discard entries.

## D224. GitKraken parity, twenty-first pass: Create Worktree reference list and refresh button
- Evidence: The Create Worktree panel of GitKraken has a list for the reference (D212). The Worktrees header has a refresh button and a plus button.
- Decision: The reference is a list of the branches and tags of the repository with an empty first entry. The button stays disabled while it is empty. The Worktrees header has a refresh button before the plus button. Live check in GitNeat: the list shows and the button is disabled.
- Limits: The GitKraken list may hold remote branches and commits. GitNeat lists the names in `refs`. A free sha cannot be typed any more. The GitKraken refresh tooltip text was not captured.

## D225. GitKraken parity, twenty-first pass: Pull and Push toasts and banners against a bare remote
- Evidence: Remote is a bare folder in `/tmp`, a second clone moves it. A Pull with the remote ahead gave the green toast `Pulled Successfully` with no text. Fetch All gave no toast. A Pull with local and remote commits made a merge commit `Merge remote-tracking branch 'origin/main'` and the same toast. Pull (fast-forward only) on a diverged branch gave the red toast `Pull Failed` with `Branch cannot be fast-forwarded`. A Push with the remote changed since the last fetch showed the banner `WARNING! 'refs/heads/main' has changed on the remote since the last fetch.` with `Fetch`, `Force Push Anyway` and `Cancel`. `Fetch` updated the remote ref and closed the banner with no push. The next Push showed `'refs/heads/main' is behind 'refs/remotes/origin/main'. Update your branch by doing a Pull.` with `Pull (fast-forward if possible)`, `Force Push` and `Cancel`. `Force Push` showed `Force push is a destructive action and cannot be undone. Are you sure?`.
- Decision: The banner text with the changed remote uses the full ref name. All other texts and toasts already matched. Live check in GitNeat: the behind banner, the Pull toast and the push toast after Pull match.
- Limits: A push that the remote rejects after the fetch check passes (a race) was not run. The Force Push confirm was cancelled and the force path was not run to the end in GitKraken.
- Limits (twenty-second pass): D236 runs Pull (rebase) and the Pull of a non-current branch. D237 runs a push that the remote rejects after the check.

## D226. GitKraken parity, twenty-first pass: Create Tag from the Actions menu, Clone and Init dialogs
- Evidence: The Actions button opens the command palette. `Create Tag` and `Create Annotated Tag` open the same inline input `enter tag name` on the head row as the row menu (D215). Escape closes the input and creates nothing. Repo Management has the buttons `Browse`, `Clone` and `Init`. `Clone` opens the dialog `Clone a Repository` with a left list (Clone with URL, GitHub.com, GitHub Enterprise Server, GitLab.com, GitLab (Self-Managed), Bitbucket.org, Bitbucket Data Center, Azure DevOps) and the form `Clone a Repo`: `Where to clone to` with `Browse`, `URL`, `Shallow Clone` and the button `Clone the repo!`. `Init` opens `Initialize a Repository` with the list `Local Only` and the hosts, and the form `Initialize a Repo`: `Name`, `Initialize in` with `Browse`, `Full path`, `Default branch name` (placeholder `main`), `.gitignore Template (optional)`, `License (optional)`, `Initialize with LFS` and `Create Repository`. Escape closes both dialogs.
- Decision: No change. The palette commands, the tag input, the Escape rule, the field labels, the button texts and the dialog titles of GitNeat already match. Live check in GitNeat: the palette opens the tag input and Escape closes it.
- Limits: GitKraken has one dialog for each action with a left list of hosting services. GitNeat shows Clone and Init as two tabs in one dialog. The host entries need integrations that GitNeat does not have (D11). The Create Tag flow in GitKraken has no dialog. The earlier note about a dialog in the Actions menu was wrong.

## D227. GitKraken parity, twenty-first pass: diff toolbar, hunk and line staging, blame view
- Evidence: The file view of an unstaged file in GitKraken has the toolbar `Edit This File`, `Unstaged`, `File View`, `Diff View`, then at the right `Blame`, `History`, `Previous Change`, `Next Change`, `Hunk View`, `Inline View`, `Split View`, `Ignore Leading/Trailing Whitespace` and `Word Wrap`. A capture during the load showed a shorter toolbar: do not use it. The bundle shows the rules: Blame and History show unless that view is open, `Edit This File` shows when the file matches the working directory, and the buttons `Unstaged` and `Staged` show when both versions exist. The label is `Edit in Working Directory` in the staged view. Each hunk has `Discard Hunk` in red and `Stage Hunk` in green. `Stage Hunk` on the first of two hunks staged only that hunk, showed no toast and kept the second hunk in the view. The button `Staged` then showed. The staged view has `Unstage Hunk` in red. A right click on a changed line shows the menu `Discard this line`, `Stage this line`, `Copy` and `Command Palette F1`, and a hover on the gutter shows a green plus. `Blame` opens `File History: many.txt` with the commit list at the left (subject, short sha, age and author, then the status `ADDED` and the file name), the buttons `File View` and `Diff View`, a wrap button and the button `Blame` switched on. The commit panel is hidden in that view.
- Decision: GitNeat adds the buttons `Blame` and `History` to the file view toolbar. The buttons `Unstaged` and `Staged` replace the tag when the file has both versions, and a click switches the view. `Discard Hunk` and `Unstage Hunk` are red. The line menu lists Discard before Stage. Live check in GitNeat: Stage Hunk staged the first hunk, the Staged button showed and switched the view, and the Blame button opened the blame view.
- Limits: GitNeat keeps the commit panel open in the blame view. The commit list of GitNeat has no status and file line. The line menu of GitNeat has no Copy and Command Palette items and no gutter plus: GitKraken uses the Monaco menu, and GitNeat draws the hunk view itself. Stage this line was not run in GitKraken, to keep the clone as it was. The Inline and Split views were not compared.
- Limits (twenty-second pass): D233 hides the commit panel in the blame view and adds the status line. D234 compares the Inline and Split views.
- Limits (twenty-third pass): D247 adds Copy and Command Palette to the hunk view menu. D246 ran Stage this line.

## D228. GitKraken parity, twenty-first pass: tab drag, Repository dropdown and Escape
- Evidence: A mouse drag of a tab onto its neighbour swaps the two tabs in GitKraken. The tab bar uses mouse events, not the browser drag and drop, so the drag helper for native drags found no drag. The dragged tab becomes the active tab. The Repository dropdown has a search box, the header `Recently opened` with a clock icon, up to four recent repositories without the current one, and the link `View all repositories`. In GitKraken Escape closes the Clone dialog, the Init dialog and the tag name input. Escape does not close the discard banner (`This will discard all staged and unstaged changes...` with `Reset All` and `Cancel`). Escape closes an open file view in both apps.
- Decision: GitNeat already reorders tabs by drag and drop, makes the dragged tab active, keeps the discard banner on Escape and closes the file view on Escape. The Recently opened header gets the clock icon. Live check in GitNeat: a drag of the second tab onto the first swapped them, and Escape left the discard banner open.
- Limits: GitNeat uses the browser drag and drop for tabs. A real mouse drag in the window was not run: the drag helper sends drag events over CDP. The recent list of GitNeat was empty in the test profile, so the rows were not compared. Escape in the rename banner and in Preferences was not compared.
- Limits (twenty-second pass): D238 compares Escape in the rename banner and in Preferences. D239 compares the Recent rows.

## D229. GitKraken parity, twenty-first pass: Close other tabs and Worktrees refresh
- Evidence: GitKraken keeps the opened tabs of the user in the same window as the test tabs. A click on `Close other tabs` closes every tab but one, so a run would close the tabs of the user and fill Closed Recently.
- Decision: The click was skipped. GitNeat keeps the item and its enabled rule from D217. The Worktrees header of GitNeat has a refresh button (D224).
- Limits: The result of Close other tabs in GitKraken (which tab stays active, the Closed Recently list) was not compared.

## D230. GitKraken parity, twenty-first pass: real mouse check of the banner clicks
- Evidence: A small script posts a real left click with `CGEventPost` (the `osascript -l JavaScript` bridge), and a page listener logs each `mousedown`. A click at a screen point landed at the same client point, so the window offset is known. A window of 1500, 2294 and 900 CSS px width was checked with the Cancel button of the push banner (`What remote/branch should "main" push to and pull from?`) and of the discard banner (`Reset All` and `Cancel`). The banner covers the tab bar at the top of the window. Each real click on `Cancel` reached the button (the listener logged a `BUTTON` with the text `Cancel`) and the banner closed. The computed `-webkit-app-region` of the buttons is `no-drag`. The 2294 px window is the full width of the screen. The macOS full screen mode was not used.
- Decision: No change. D209 and D210 hold with a real mouse in the three widths.
- Limits: The Electron window has a minimum width of 900 px, so the banner stayed on one line and the wrap of D210 was not seen at this width. The longer force push banner was not shown in the narrow window. A Windows and a Linux window were not checked. The macOS full screen mode (a separate space) was not checked.

## D231. GitKraken parity, twenty-first pass: platforms
- Evidence: No Windows or Linux machine and no self hosted runner exists. The task forbids a push, so the CI matrix did not run.
- Decision: The Rust core tests ran in the `rust:1` Linux container (aarch64) on a copy with three commits. Result: 92 passed, 0 failed.
- Limits: The Linux UI, the TypeScript tests on Linux and Windows did not run. The gap stays open.
- Limits (twenty-second pass): D242 repeats the Linux core test run.

## D232. GitKraken parity, twenty-second pass: interactive rebase view, Reset and Cancel Rebase
- Evidence: On a `/tmp` clone, `Interactive Rebase side onto main` opens a full view in GitKraken with the commit panel visible. The header reads `Interactive Rebase` and `Rebasing side onto main`, with the two names as colored pills. A red `Cancel Rebase` button sits at the top right. Each commit has a list with Pick, Reword, Squash and Drop, and no Fixup. A Drop row shows a red list border and a struck subject. The footer has the line `shortcuts: Pick Squash Reword Drop`, then `Reset`, `Cancel Rebase` and `Start Rebase`. The toolbar buttons are dim. No sha and no move buttons show. `Reset` sets every list back to Pick and gives no toast. `Cancel Rebase` returns to the graph, selects the commit that was selected in the view, gives no toast and leaves git unchanged (no `rebase-merge` folder, same log).
- Decision: The GitNeat dialog shows `Rebasing <branch> onto <base>` with two ref pills, no sha column and no Fixup choice. A Pick list has a green border and a Drop list has a red border. Live check in GitNeat: Reset sets the lists back to Pick with no toast. Cancel Rebase closes the dialog with no toast and no git change.
- Limits: The dialog stays a dialog. The GitKraken view replaces the graph, so it needs a new layout state in the repository view. GitNeat keeps the move buttons because it has no drag of rows. The Fixup key `f` still works on a focused row, but the list no longer offers it. The pills have no branch color.
- Limits (twenty-third pass): D251 builds the full view.

## D233. GitKraken parity, twenty-second pass: blame and file history view
- Evidence: The `Blame` and `History` buttons of GitKraken open `File History: <file>` with no left panel and no commit panel. A commit row that adds, deletes or renames the file has a status line under it: a colored top border, then `ADDED`, `DELETED` or `RENAMED` and the file name (`from <old name>` for a rename). The bundle gives the rule: the colors are green, red and blue, the font is 10px, and the row is 22px higher. A plain change has no status line. The list ends with `End of History`.
- Decision: The toolbar buttons Blame and History set the view of the open file, so the left rail and the commit panel hide as for the context menu entries. The file history loader returns `status` and `from` for each commit (from `git log --name-status`). The row shows the status line with the same colors. Live check in GitNeat: `ADDED h.txt` shows under the first commit, and the panels are hidden.
- Limits: The live check of a rename was not run: the test clone has no rename. The `from` text shows only for the commit that renamed the file.
- Limits (twenty-third pass): D246 runs a rename live and adds the link.

## D234. GitKraken parity, twenty-second pass: Inline and Split views
- Evidence: Hunk View, Inline View and Split View keep the same toolbar in GitKraken (tag, File View, Diff View, Blame, History, the two change arrows, the three view buttons, whitespace, wrap). Inline and Split are Monaco editors with the whole file: the `Discard Hunk` and `Stage Hunk` buttons are gone. A right click on a changed line shows `Discard this line`, `Stage this line`, a separator, `Copy`, a separator and `Command Palette` with `F1`. The click was run in the Split view. A hover on the gutter shows a green plus. The setting was set back to Hunk View after the capture.
- Decision: The Monaco editors of GitNeat load the clipboard and the command palette contributions. The line actions have the labels `this line` for a cursor or one line and `selected lines` for a longer selection, with Discard before Stage. Live check in GitNeat: the Split view menu matches in labels, order and separators.
- Limits: The Stage this line action was not run in GitKraken, to keep the clone as it was. GitNeat does not draw the green plus in the gutter. The hunk view of GitNeat is a drawn table: its menu has no Copy and no Command Palette entry (D227).
- Limits (twenty-third pass): D246 ran Stage this line in both apps. D247 could not reproduce the gutter plus.

## D235. GitKraken parity, twenty-second pass: Undo and Redo of a reset, a rebase and a discard
- Evidence: A Mixed reset from the commit menu gives no toast. `Undo` then gives the toast `Undo Successful` with `Reset to "main-two"`, where the text is the subject of the target commit. The tooltip of Redo reads `Redo Reset to "main-two"`. Undo moves HEAD back and keeps the index: `git status` showed a staged delete and the untracked file. A rebase from the menu gives `Rebase Successful`. Its reflog has `rebase: [<old sha>]`. Undo gives `Rebase from "<full old sha>"`, and Redo gives the same text. A discard of all changes gives no toast. Its reflog has `discard: [<sha>]`. Undo gives `Discard "t.txt"` and restores the file as a staged change. The strings file has `Discard "{0}" and {1} other file(s)` for more files.
- Decision: GitNeat reads `reset: moving to` from the reflog as `Reset to "<subject>"`, and a rebase from the `rebase (finish)` entry with the sha before `rebase (start)`. A reset and a commit undo move HEAD only (`reset --soft`). A rebase undo uses `reset --keep`. An entry made in the app uses the same text through one function for the toast and for the tooltip. A discard entry reads `Discard "<file>"` or `Discard "<file>" and N other file(s)`. Live check in GitNeat: the toasts, the staged result after the Undo of a Mixed reset and the Redo match.
- Limits: A Hard reset was not undone in GitKraken, because it would discard work in the test clone. GitNeat treats the Undo of a Hard reset as a soft move too: the discarded changes do not come back. The test `undo-dirty` no longer expects an error. The rebase text relies on the git reflog, so a pruned reflog gives no entry. The `Delete branch` entries of the strings file were not compared.
- Limits (twenty-third pass): D244 runs the Hard reset Undo in GitKraken and restores the changes. D245 compares the Delete branch and Remove remote entries.

## D236. GitKraken parity, twenty-second pass: Pull (rebase) and Pull of a non-current branch
- Evidence: With a local commit and a remote commit, `Pull (rebase)` from the dropdown gives the green toast `Pulled Successfully` and a linear history. The reflog gets the entry `rebase: [<old sha>]`, so Undo gives the rebase toast of D235. The branch menu of a non-current branch with an upstream starts with `Pull (fast-forward if possible)`. The item moves the local branch to the remote tip, keeps the current branch and gives `Pulled Successfully`.
- Decision: The Pull of a non-current branch from the menu gives the toast `Pulled Successfully`. The Pull (rebase) toast already matched. The Undo of a pull rebase reads the git reflog (`pull ... --rebase (finish)`).
- Limits: A pull of a non-current branch that cannot fast-forward was not run in GitKraken. The GitNeat Pull dropdown choice sets the default. GitKraken runs the item once and keeps the default (D214).
- Limits (twenty-third pass): D243 replaces the default rule of the Pull dropdown. D248 runs the pull of a diverged non-current branch.

## D237. GitKraken parity, twenty-second pass: push that the remote rejects after the check
- Evidence: The bare remote in `/tmp` has a `pre-receive` hook. A flag file arms it. The hook moves `refs/heads/main` to another commit, so the push passes the changed-remote check and fails at the update. Git says `[remote rejected] main -> main (failed to update ref)`. GitKraken shows the red toast `Push Failed: main` with `error: failed to push some refs to '<remote>'`. A line `remote: ...` shows as a separate blue toast with the title `Remote: origin` (the bundle splits the stderr lines that start with `remote:`). No banner shows.
- Decision: GitNeat uses the title `Push Failed: <branch>` and shows only the `error:` lines in the red toast. The `remote:` lines go to an info toast `Remote: <remote>`. The banner for a push that is behind opens only for the text `non-fast-forward`, `fetch first` or `Updates were rejected`, and no longer for any text with `rejected`. Live check in GitNeat: the two toasts show, and no banner.
- Limits: The first hook version printed `fatal: ... quarantine environment` and GitKraken showed it in the blue toast. The blue toast closes by itself after a few seconds in both apps. A real race (the remote moves between the check and the push) was not built: the hook gives the same git error. The `Push tag` failure title was not compared.
- Limits (twenty-third pass): D248 compares the Push tag failure title.

## D238. GitKraken parity, twenty-second pass: Escape in the rename banner and in Preferences
- Evidence: Escape does not close the rename banner (`Rename 'unm' to:` with Submit and Cancel) in GitKraken. Escape closes Preferences and returns to the repository view. GitNeat kept the rename banner on Escape and kept Preferences open.
- Decision: Escape in GitNeat Preferences runs Exit Preferences. The banner already matched. Live check in GitNeat: Escape closes Preferences and leaves the rename banner.
- Limits: Escape in a Preferences field with an open list was not compared. The key handler skips an event that another handler already used.

## D239. GitKraken parity, twenty-second pass: Recent rows of the Repository dropdown
- Evidence: Three clones in `/tmp` were opened in GitKraken with `-p`. The dropdown of the third lists `Recently opened` with a clock icon, the two earlier clones and two older repositories, newest first, and the link `View all repositories`. A row shows only the name. A hover on the repository name shows the full path.
- Decision: No change to the rows. GitNeat lists the recent paths by name in the same order, with the header, the clock icon and the link. Live check in GitNeat with a state file that held four recent paths: four rows and the link.
- Limits: The recent list of GitNeat came from the state file and not from opening clones in the window. The GitKraken test added these clones to the recent list of the GitKraken profile in use. The path tooltip of the repository name was not compared in GitNeat.
- Limits (twenty-third pass): D249 compares the path tooltips.

## D240. GitKraken parity, twenty-second pass: stash apply summary only for a conflict
- Evidence: The error text of a stash apply or pop with a conflict is `There are merge conflicts that need to be resolved`. A failure with no conflict (an untracked file that already exists) has the text `u.txt already exists, no checkout`.
- Decision: GitNeat fills the summary only when the error text is the conflict text. The renderer reads the error that it already gets, so no host call is new. Live check in GitNeat: a conflict filled `5a0a827 stash-base`. The failure with the existing untracked file left the summary empty.
- Limits: The rule needs the exact conflict text of the Rust core (`actions/index.rs`). A change of that text breaks it. GitKraken was not run with a failure that has no conflict.

## D241. GitKraken parity, twenty-second pass: Preferences gaps, read only
- Evidence: Pages read in GitKraken without a change: Encoding (a list `Default encoding` with `GUESS ENCODING`, UTF-8, UTF-8 BOM, the UTF-16 and UTF-32 forms, the Windows, ISO-8859, Mac, CP, KOI8 and East Asian sets, value UTF-8), Conflict Prevention (a check `Enable proactive conflict detection with target branch` that is on, a text area `Base branches` with one pattern per line) and Issue Tracker (an empty text box and a disabled check `Use this as the default for all repositories`). The pages of D204 and D216 were not read again.
- Decision: No page or field is added. Feasibility, by need: Encoding is feasible in the Rust core with an encoding library (a new crate) and a value per repository in the state file. The Experimental page and the git executable choice need a path in the runner of the core: feasible, with no host call. Conflict Prevention is feasible with `git merge-tree --write-tree` for each base branch, plus a toolbar warning icon: a larger task. SSH keys need a key generator: feasible only with a new crate or the system `ssh-keygen`. Desktop notifications and spell checking need a new host call in Electron and Tauri. The four date format fields need a moment.js style formatter: feasible as a small formatter in TypeScript. The initials switch has nothing to switch. Highlight associated rows needs a hover link in the graph. Show Only Monospace Fonts needs a font list from the host. Issue Tracker, Integrations, Profiles, GitKraken AI and Team are out of scope (D11).
- Limits: Every value of these pages stayed as it was. The Profiles and General pages show the name and the organization of the account: they were not read and are not recorded.
- Limits (twenty-third pass): D250 adds the Encoding page with a stored value and no decoder.

## D242. GitKraken parity, twenty-second pass: platforms
- Evidence: No Windows or Linux machine and no self hosted runner exists. The task forbids a push, so the CI matrix did not run.
- Decision: The Rust core tests ran in the `rust:1` Linux container (aarch64) on a copy with three commits. Result: 92 passed, 0 failed.
- Limits: The Linux UI, the TypeScript tests on Linux and Windows did not run. The gap stays open.

## D243. GitKraken parity, twenty-third pass: Pull dropdown runs an item once
- Evidence: In the Pull dropdown of GitKraken, a click on the text of an item runs that mode once and keeps the default. The default changes only when you click the radio circle of an item (tooltip `Set as Default`, no toast, the menu stays open). The bundle shows two handlers: `onSelect` runs the pull and `onSetDefault` writes the profile setting `pullType`. The click on the text of `Pull (fast-forward only)` gave the toast `Pulled Successfully` and the radio stayed on `Pull (fast-forward if possible)`. The default was set back after the test.
- Decision: A pick in the GitNeat Pull dropdown runs that mode once. The default stays. A new submenu `Set as Default` at the end of the menu lists the four modes with a check and sets the default. The submenu and the run-once pick were not clicked in a live GitNeat window: the native menu cannot be driven under CDP, so only the code path was checked.
- Limits: A native menu cannot hold a radio circle next to the text, so the submenu replaces the circle. The label `Set as Default` is not a GitKraken string. The older decisions D214 and D236 said that a pick sets the default: D243 replaces that rule.

## D244. GitKraken parity, twenty-third pass: Undo of a Hard reset
- Evidence: On a `/tmp` clone with a modified tracked file and an untracked file, `Reset main to this commit` then `Hard - discard all changes` ran with no banner and no toast. The reflog entry is `reset: moving to <sha> [<snapshot sha>]`: GitKraken stores a snapshot commit of the work tree in the message. The tracked change was gone and the untracked file stayed. `Undo` gave the toast `Undo Successful` with `Reset to "<subject>"`. It moved HEAD back and put the modified file back as a staged change (`M  a.txt`). The reflog got `undo: reset: moving to ...`.
- Decision: The Rust core runs `git stash create` before a hard reset and puts the snapshot sha in the undo record. Undo moves HEAD back (soft) and restores the snapshot with `git restore --source=<snapshot> --staged --worktree :/`. Redo moves forward and runs `reset --hard HEAD`. The Hard reset confirm dialog is gone, because GitKraken has none and the Undo brings the changes back. Test `undo-reset-hard-dirty`: the Undo gives `M  a.txt`, the Redo gives a clean tree.
- Limits: The snapshot sha lives in the undo record, not in the reflog message, so a restart of the app loses it. Git writes the reflog text itself and cannot add the sha. An untracked file is not part of the snapshot, as in GitKraken. D235 said that the Undo of a Hard reset is a soft move: D244 replaces that.

## D245. GitKraken parity, twenty-third pass: Undo of Delete branch, Delete branch with tracking and Remove remote
- Evidence: `Delete side` in the left panel shows the banner `This is a destructive operation, are you sure you want to delete "side"?` with Delete and Cancel, then the toast `Deleted: refs/heads/side`. The reflog gets `delete_branch: side origin/side [<sha>]` (the bundle regex: name, optional upstream, then the sha in brackets). The Undo tooltip reads `Undo Delete branch "side" tracking "origin/side"`. Undo gives the toast `Undo Successful` with the same text and brings the branch back with its upstream. `Remove tmprem` gives no banner and no toast. The reflog gets `remove_remote: tmprem <pull url> <push url>`. The tooltip reads `Undo Remove remote "tmprem"`, and Undo gives the toast `Undo Successful` with that text and adds the remote again. The strings are `ReflogActionDeleteBranch`, `ReflogActionDeleteBranchTracking` and `ReflogActionRemoveRemote`.
- Decision: GitNeat writes the same two reflog entries (`git update-ref -m ... HEAD <head>`) and puts a `branch` or `remote` field in the undo record. Undo creates the branch at the saved sha and sets the upstream when the remote tracking ref exists. Undo of a remote runs `git remote add` and sets the push url when it differs. Redo deletes again. The last-commit reader parses both entries, so an entry made outside the app (or by GitKraken) also shows in the toolbar. Tests `undo-delete-branch` and `undo-remove-remote`.
- Limits: The multi branch delete and the delete of a remote branch still give no undo entry. A branch deleted together with its remote branch comes back only locally. The remote tracking refs of a removed remote do not come back until a fetch.

## D246. GitKraken parity, twenty-third pass: file history of a rename, Stage this line
- Evidence: After `git mv b.txt c.txt` and a commit, `File History: c.txt` lists only the rename commit with the status line `RENAMED` and a link `from b.txt` (link color rgb(64,197,236), tag `a.btn-link`, title `b.txt`, underline on hover). GitKraken does not follow the rename in the c.txt history. A click on the link opens `File History: b.txt`. That view lists the rename commit with `RENAMED` and a link `to c.txt`, then the older commit with `ADDED b.txt`. The diff of the rename commit reads `Binary file` for b.txt and `File contents are unchanged.` for c.txt. In the Inline view, a right click on a changed line then `Stage this line` staged the change of that line (the removed and the added line of the pair) and left the second change unstaged. A first try with no click before the right click staged both changes.
- Decision: GitNeat lists the history without `--follow`. The status of each commit comes from `git log --no-walk --name-status -M` for the commits of the page. A rename row shows `from <old>` or `to <new>` as a link that opens the history of that path. Live check: the c.txt view shows one commit, the b.txt view shows two, and the link switches between them. In GitNeat the Inline view `Stage this line` staged the same single change.
- Limits: The right panel of the b.txt view in GitNeat is empty for the rename commit (GitKraken shows `Binary file`). GitNeat opens the File View first and GitKraken showed the Diff View. The first try that staged both changes was not repeated, so its cause is not known. The Go Deeper footer of GitNeat has no GitKraken twin. D233 said that the rename was not run live: D246 replaces that.

## D247. GitKraken parity, twenty-third pass: gutter and hunk view menu
- Evidence: A hover on the gutter of the Inline and Split views gave no green plus under the CDP mouse. The DOM shows the Monaco classes `gutter-insert`, `gutter-delete` and `insert-sign` (a grey `+` or `-` sign, always visible) and, in the Inline view, a Monaco light bulb glyph at x 102 to 118 on a hovered changed line. The style sheet has no hover rule for them. GitNeat shows the same light bulb glyph in its Inline view, because both apps load Monaco. The line menu of the hunk view needs `Copy` and `Command Palette` (F1).
- Decision: No new gutter code: the glyph comes from Monaco in both apps. The GitNeat hunk view menu now lists the stage items, a separator, `Copy`, a separator and `Command Palette` with `F1`, also on a context line. `Copy` writes the selected text, or the text of the selected rows. `Command Palette` calls the `onPalette` prop of the repository view. No new editor hook was needed. Live check: the menu items and the palette opened.
- Limits: The green plus of D234 was not reproduced: it may need a real mouse event. The Copy item copies row text and not a Monaco selection range. Commit diffs in the file history view give no Command Palette item.

## D248. GitKraken parity, twenty-third pass: Pull of a diverged non-current branch, Push tag failure
- Evidence: The branch menu `Pull (fast-forward if possible)` on a non-current branch that cannot fast-forward ran a merge. With a clean tree, the reflog shows `reset: moving to HEAD`, `checkout: moving from main to side`, `merge origin/side: Merge made by the 'ort' strategy.` and `checkout: moving from side to main`. The new commit is `Merge remote-tracking branch 'origin/side' into side`, and the toast is `Pulled Successfully`. With a dirty tree, GitKraken made the stash `Auto stash before merge of "side" and "origin/side"`, then showed two red toasts: `Pull Failed` with `Could not apply stash` and `Error Applying Stash` with `Could not find stash`. The stash stayed in the list and the merge was done. A push of a tag to a bare remote with a `pre-receive` hook that rejects tags gave the red toast `Push Failed: t2` with `error: failed to push some refs to '<remote>'` and a blue toast `Remote: tmprem` with `remote: tags are not allowed`.
- Decision: The Rust `pullBranch` runs the fetch with the branch refspec. If git refuses (not a fast-forward), it stashes a dirty tree (with untracked files and the GitKraken message), checks out the branch, runs `merge --no-edit <upstream>`, checks out the first branch and pops the stash. A conflict aborts the merge and returns the git error. The Push tag action has the label `Push <tag>`, so the failure title is `Push Failed: <tag>`. Tests `pullBranch-other-diverged`, `-dirty` and `-conflict`.
- Limits: The GitKraken stash pop error in the dirty case looks like a fault of GitKraken, so GitNeat pops the stash and shows no error when the pop works. No Undo entry exists for the merge. The `rebase` and `ff-only` modes still refuse a diverged branch.

## D249. GitKraken parity, twenty-third pass: path tooltips
- Evidence: A hover on the repository name shows the full path with a trailing slash (`/private/tmp/gkc/`). A hover on a tab shows a popover with the repository name in bold and, under a folder icon, the parent folders without the leading slash (`private/tmp/`).
- Decision: The repository name has the title `<path>/`. The tab title has the name, a new line and the parent folders with a trailing slash. Live check in GitNeat: the title attribute of the repository name reads `/tmp/gnc/`.
- Limits: GitNeat uses the native title attribute: no bold name and no folder icon. The Recent list of GitNeat comes from `openTab`, not from the restored tabs, so a state file with tabs and no recent list shows an empty `Recently opened` header. The tooltip is not visible in a CDP screenshot, so only the attribute was checked.

## D250. GitKraken parity, twenty-third pass: Encoding page
- Evidence: The Encoding page of GitKraken has one row `Default encoding` with the help `Default encoding when reading or writing files in this repo.` and a list of 50 values, from `GUESS ENCODING` and `UTF-8` to `EUC-KR`. The repository pages in the list start with Encoding, then Gitflow, Git Hooks, Commit, Conflict Prevention and LFS. No value was changed.
- Decision: GitNeat has an Encoding page first in the repository pages, with the same label, help and values. The value is `encoding` in the repository entry of the state file only (checked: `Big5` was written). The default is `UTF-8`.
- Limits: GitNeat does not decode or encode with the value: the Rust core has no encoding crate. The diff and the file view still assume UTF-8. Conflict Prevention, SSH, Notifications and Experimental stay open as in D241.

## D251. GitKraken parity, twenty-third pass: interactive rebase as a full view
- Evidence: `Interactive Rebase 1 children of <sha>` replaces the graph with a view. The left panel is hidden and the commit panel stays at the right with the selected commit. The toolbar buttons from Undo to Search are dim. The header has `Interactive Rebase` in bold, `Rebasing 1 commits onto` and a purple pill with the six character base sha, and a red `Cancel Rebase` button at the top right. Each row has a green bordered `Pick` list, the avatar and the subject on a purple row. The footer has `shortcuts:` with `Pick Squash Reword Drop` and the two move keys at the left, and `Reset`, `Cancel Rebase`, `Start Rebase` at the right. Cancel Rebase returned to the graph with no change.
- Decision: The repository view has the same swap as for the merge and file views: `rebase` replaces `GraphView` in the center and hides the left panel (`fullView`), and the detail panel stays. `RebaseView` replaces the modal: header, pills, the red button at the top right, the list with the selected row and the footer buttons. The toolbar gets the class `dim` (opacity 0.4, no clicks) for the tool and search groups. The newest commit is selected when the view opens. The base shows six characters for a sha. Live check in GitNeat: layout, the commit panel, Cancel Rebase with no change.
- Limits: The pill has no branch color. GitNeat keeps the move buttons, and the Fixup key `f` still works but the list has no Fixup. The keyboard shortcuts line has no keyboard icon. The row highlight is blue and not the branch color. Start Rebase was not run again in this pass: the action code is the same as for the modal. D232 said the view needs a new layout state: D251 adds it.

## D252. GitKraken parity, twenty-third pass: platforms
- Evidence: No Windows or Linux machine and no runner exists. The task forbids a push.
- Decision: The Rust core tests ran in the `rust:1` Linux container (aarch64). Result: 92 passed, 0 failed.
- Limits: The Linux UI, the TypeScript tests on Linux and all runs on Windows did not happen.
- Limits (twenty-fourth pass): The core tests ran again on Linux aarch64 in the rust:1 container and passed (93). The Linux UI and Windows never ran.

## D253. GitKraken parity, twenty-fourth pass: checkout with local changes

- Evidence: GitKraken 11.9 in a /tmp clone. A modified tracked file and an untracked file that do not conflict: a double click on the branch checks out with no stash. The toast reads "Checkout Successful" and "refs/heads/other". Undo reads "Undo Successful" and `Checkout from "main" to "other"`, and the tree keeps both changes.
- Evidence: A tracked file that the target branch also changes: the toast reads "Checkout Failed", "1 conflict prevents checkout." and "Commit, stash, or discard your changes first." No stash, no change to the tree. An untracked file that the target branch adds: the toast reads "Checkout Failed" and only the first git line, "error: The following untracked working tree files would be overwritten by checkout:". The render bundle uses `error.message` for the content.
- Evidence: Checkout this commit with a dirty tree writes the stash `Auto stash before checking out "HEAD"` and shows "Checkout Successful" with the full sha.
- Decision: `checkout_error` in `rust/core/src/actions/refs.rs` keeps only the first line of the untracked-files error. GitNeat showed the full git text.
- Decision: `checkoutCommit` in `src/actions.ts` shows the toast "Checkout Successful" with the full sha. GitNeat showed no toast.
- Limits: A submodule conflict and the checkout of a remote branch with a dirty tree were not run live. The conflict count and the autostash already matched.

## D254. GitKraken parity, twenty-fourth pass: NEW tab page structure

- Evidence: No new GitKraken tab was opened. The render bundle component `NewTabView` renders the heading "Repositories", then the buttons Open (folder-open icon), Clone (cloud-download icon) and Create (plus-square icon). The search input shows only if the recent list plus the first 8 favorites hold more than 10 entries. The sections are "Favorite" (first 8, shown if any match) and "Recent". A widget column holds the promo cards: Connect Integrations, Refer a Friend, AI Features, Explore Dev Tools with Resources, and Join your team.
- Decision: `src/components/NewTab.tsx` shows the search field only if the recent list plus at most 8 favorites hold more than 10 entries. GitNeat showed it always.
- Limits: The promo column and the Resources links stay out (D11). The Resources entries are Intro Tutorials, Release Notes and Documentation. GitKraken filters favorites with a case sensitive match. GitNeat matches without case for both lists. Pixel layout and spacing were not compared.

## D255. GitKraken parity, twenty-fourth pass: image diff

- Evidence: GitKraken 11.9 in a /tmp clone with a changed and an added PNG. The diff has no side-by-side, swipe or onion mode and no size label. It stacks "New image" with a toggle button (tooltip "Diff overlay old image") over "Old image". The render bundle scales both images to the panel width. The toggle shows the old image as a draggable overlay on the new image. GitNeat already drew this (D91).
- Evidence: The path bar shows `BINARY` where a text file shows `UTF-8`. The toolbar of a changed image holds Unstaged, File View, Diff View and History. File View and Diff View are enabled. Blame is absent. The arrows and the mode buttons are disabled. File View shows only the current image with no header.
- Evidence: A new file, image or text, staged or unstaged, shows no Blame and no History button. The toolbar of a new text file is Edit This File, Unstaged, File View and Diff View.
- Decision: `src/components/DiffView.tsx` shows `BINARY` in the path bar of a binary file. It enables File View and Diff View for an image. File View shows one image. Blame is hidden for an image. Blame and History are hidden for a new file.
- Limits: The overlay icon differs from the GitKraken glyph. A deleted image, a renamed image and a non-image binary file were not run in GitKraken. Corner radius and spacing of the File View image were not compared.

## D256. GitKraken parity, twenty-fourth pass: graph lanes and width

- Evidence: A /tmp repo built with `git commit-tree`: main, four side branches, a merge, an octopus merge of three branches, and a branch that stays open over 8 rows. GitKraken and GitNeat show the same row order, the same arc shape (radius 8 and a horizontal run at the row middle), the same node sizes (22 px ring, 12 px merge dot) and the same lane colors. Lane 0 is cyan, then blue, purple, magenta, pink and red. The octopus horizontal takes the color of its first side lane.
- Evidence: GitKraken lane centers sit at 35 px + 22 px per lane from the left edge of the Graph column. The lane band ends at the column width. For 2 lanes the column is 82 px wide and for 6 lanes it is 170 px, so the width is 22 px per lane plus 38 px. GitNeat used 28 px (39 px to the first center) and 62 px per column.
- Decision: `GUTTER` in `src/components/GraphView.tsx` is 24 px. The automatic width is `lanes * 22 + 24 + 14`, capped at 360. The first lane center moves to 35 px. The column is 24 px narrower.
- Limits: The lane color rule for a reused column after a lane ends was not built in a test repo, and the render bundle holds no color table (the graph colors live in the shared graph package). Avatars differ (D12). The stored user width is not converted.

## D257. GitKraken parity, twenty-fourth pass: lazy loading trigger

- Evidence: A /tmp repo with 2500 commits built with `git fast-import`. Both apps load 2000 commits first, with no footer and no WIP row on a clean tree. Both load the next 200 when the scroll nears the bottom, and the scroll position stays where it was. GitKraken rebuilds the list and GitNeat appends (D81), with no visible jump in either.
- Evidence: The render bundle function `loadMoreCommitsIfNecessary` fires when `scrollTop + height > rows * 28 - 1400`. That is 50 rows from the bottom. A 250 ms timer and the last height stop a second call. GitNeat fired at 20 rows.
- Decision: `LOAD_MORE_ROWS` in `src/components/GraphView.tsx` is 50.
- Limits: The trigger of GitKraken was read from the bundle. The live trigger point was not timed, because the profile of GitKraken keeps the loaded count per tab after the first scroll. The footer with lazy loading off needs a Preferences change and was not run.

## D258. GitKraken parity, twenty-fourth pass: commit panel date and tooltips

- Evidence: GitKraken 11.9 shows `authored 12/08/2025 @ 1:25 AM` in the commit panel. The month and the day have two digits (the moment format `MM/DD/YYYY`). GitNeat showed `12/8/2025`. A click on the sha shows a black "Copied!" bubble under it in GitKraken. A hover on the author name shows a black bubble with the email and an arrow.
- Decision: `formatDateTime` and `formatDay` in `src/dateLocale.ts` use a 2-digit month and day. The commit panel and the blame gutter use them.
- Limits: GitNeat shows the author email as a native `title`, not a bubble (D249). The "Copied!" bubble needs the clipboard: the CDP click did not show it in GitNeat, so the sha click was read from the code only. The graph date column (`formatGraphDate`) was not compared: the profile column layout is saved state and was not changed.

## D259. GitKraken parity, twenty-fourth pass: summary counter and commit options

- Evidence: A summary of 87 characters shows `-15` in orange at the right edge of the summary field in both apps. The "Commit options" row opens with the chevron and holds "Push after committing" in both apps. The commit button reads "Stage Changes to Commit" while nothing is staged.
- Evidence: GitKraken shows a "Skip hooks" check only in a repository with hooks. The /tmp clone has none, so that check was not run.
- Limits: The summary box of GitKraken fills the panel width and has a tab bar with icons (stash, cloud patch). GitNeat has the tabs Commit and Stash. The fields show no difference in text. The draft text was cleared in both apps.
