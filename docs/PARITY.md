# Parity matrix

This file lists each surface of GitKraken 11.9 and the state of GitNeat against it. It exists so that a pass does not check the same surface twice.

## How to use this file

1. Before a task, search this file for the surface. If the row says `match` and has a decision, do not check it again. If the row says `open`, start there.
2. After a task, change the row and add the new decision ID. Add a row for a new surface.
3. Keep one row for each surface. Do not add a row for each pass.
4. Record the details in `docs/DECISIONS.md`. This file holds only the state and the IDs.

## Build note

The rows come from the Limits lines of D1 to D259 and from the evidence lines of D198 to D252. The entries D1 to D111 describe the Source reference and the Rust port. They were not compared live with GitKraken, so their rows say `not compared`. The entries without a Limits line were not read in full. Check the decision before you trust a `match`.

## Status values

| Status | Meaning |
|---|---|
| match | Compared live in both apps. No known difference. |
| differs | Compared live. A known difference stays, with the reason in the decision. |
| open | A known gap that a task can close. |
| not compared | Never compared live with GitKraken. |
| out | Out of scope (D11): accounts, Cloud Patches, Pull Requests, Issues, Teams, GitHub Actions, AI, Launchpad. |

## Graph and panels

| Surface | Status | Decisions | Note |
|---|---|---|---|
| Graph lanes, geometry, colors | match | D6, D20, D57, D256 | Reused column colors not built. |
| Date break pills | match | D129 | |
| Graph columns and column menu | differs | D77, D197 | No Changes column, fixed order. |
| Avatars in the graph | differs | D12, D68, D115, D128 | Initials, not photos. |
| Ref pills, remote part, worktree pill | differs | D94, D119, D124 | Cloud icon instead of the avatar. |
| Detached HEAD row and pill | differs | D135, D149 | No Rename, Delete, Pull or Push for HEAD. |
| Stash rows in the graph | differs | D10, D127 | Message instead of the base sha. |
| Rows during a merge conflict | match | D207, D221 | GitKraken does not dim rows. |
| Search and counter | match | D62, D79 | Author filter is out. |
| Graph keyboard navigation | differs | D60, D188 | Left row stays out. |
| Lazy loading, commit pages | match | D7, D78, D81, D257 | Footer with lazy loading off not run (needs a Preferences change). |
| Commit panel (summary, description, tabs) | differs | D193, D196, D258 | Cloud Patch and AI tabs are out. Tooltips are native titles. |
| Commit panel hidden in blame and history | match | D233 | |
| Commit box counter and options | match | D61, D86, D259 | Skip hooks not run. |
| Commit box during a conflict | differs | D125, D132 | Amend and options shown but off. |
| WIP panel (header, sections, Mark All Resolved) | match | D196, D207, D213 | |
| Squash merge pending message | match | D186, D193 | |
| Stash panel and stash row menu | match | D189, D203 | |
| Compare view (two commits) | differs | D93, D99, D173 | Explain commits is out. |

## Menus

| Surface | Status | Decisions | Note |
|---|---|---|---|
| Commit row menu | match | D194, D195 | AI and Cloud Patch items are out. |
| Branch pill menu, one and two selected commits | match | D194, D199 | |
| Left panel branch menu | match | D202 | |
| Left panel headers and rows (stash, tag, submodule, worktree) | match | D202, D212 | |
| Remote row menu, GitHub remote | match | D212 | GitLab, Bitbucket, Azure text not captured. |
| Tag menu, tag order | match | D187 | |
| WIP file menu, commit file menu | differs | D117, D193, D201 | Edit file stays out. |
| WIP row menu | differs | D114 | GitKraken holds only an AI item. |
| Drag and drop menus | match | D116, D136, D137 | |
| Tab menu | match | D217 | Close other tabs not run (D229). |
| Tab drag | match | D228 | |
| App menu (native) | differs | D83, D102, D163 | Updater and account items are out. |
| Pull dropdown | differs | D63, D203, D236, D243 | A pick runs once. A submenu sets the default: GitKraken uses a radio circle. |
| Hunk view line menu | match | D227, D234, D247 | Copy and Command Palette added. |
| Inline and Split line menu | match | D234 | |

## Dialogs, banners and toasts

| Surface | Status | Decisions | Note |
|---|---|---|---|
| Banner clicks in wide and narrow windows | match | D209, D210, D230 | Full screen mode not checked. |
| Push banners (behind, remote changed, force) | match | D74, D143, D225 | |
| Rename, discard, rebase, drop banners | match | D126, D138, D203, D228 | |
| Escape in banners and dialogs | match | D107, D217, D226, D228, D238 | |
| Create tag flow and toasts | match | D215, D226 | |
| Create branch input and toast | match | D171, D203 | |
| Checkout with local changes | match | D76, D253 | Submodule conflict and remote checkout with a dirty tree not run. |
| Merge, fast-forward, delete toasts | match | D200, D211 | |
| Merge, rebase, cherry-pick, revert, stash conflicts | match | D198, D206, D207, D208, D213, D219 | |
| Interactive rebase view | differs | D170, D219, D232, D251 | Full view built. No branch color on pills, no Fixup list item. |
| Undo and Redo toasts (checkout, commit, reset, rebase, discard) | match | D214, D223, D235, D244 | Hard reset Undo restores the changes. Snapshot is lost after a restart. |
| Undo and Redo toasts (delete branch, remove remote) | match | D235, D245 | Multi delete and remote branch delete have no entry. |
| Pull toasts | match | D144, D225, D236, D248 | Diverged non-current pull merges. GitKraken dirty-tree stash pop error not copied. |
| Push toasts and errors | match | D214, D225, D237, D248 | Real race not built. Push tag title matches. |
| Stash apply summary | match | D222, D240 | |
| Clone and Init dialogs | differs | D96, D153, D226 | One dialog, two tabs. |
| Gitflow panel and finish banner | differs | D177, D181, D185 | No own panel. |
| Credential and SSH passphrase prompts | differs | D90 | Remember me is not saved. |

## Diff, blame and history

| Surface | Status | Decisions | Note |
|---|---|---|---|
| Diff toolbar | match | D157, D227 | |
| Hunk and line staging buttons | match | D161, D227, D246 | Stage this line run in both apps. |
| Inline and Split views | match | D234, D247 | Gutter plus not reproduced under CDP. Monaco glyphs are shared. |
| Blame and file history view | match | D160, D175, D233, D246 | Rename run live. Right panel of the b.txt rename row is empty. |
| Image diff | match | D91, D255 | Overlay icon differs. Deleted and renamed images not run. |
| Merge conflict editor | differs | D27, D140, D148 | Check marks and Output gate differ. |

## Repository tabs, management and Preferences

| Surface | Status | Decisions | Note |
|---|---|---|---|
| Repository dropdown, Recent rows | match | D228, D239, D249 | Path tooltips use the native title. Tab tooltip has no bold name or icon. |
| Repo Management tab | differs | D100, D152 | Cloud workspaces are out. |
| NEW tab page | differs | D159, D174, D254 | Structure from the bundle, no live capture. Promo column out. |
| Command palette | differs | D95, D154, D180 | Account and theme rows stay out. |
| Keyboard shortcuts modal | match | D156, D165 | |
| Terminal panel | differs | D103, D155 | No suggestions, no Tab Behavior. |
| Activity log, status bar | differs | D164 | |
| Worktree panel | match | D166, D212, D224 | |
| Preferences: General, External Tools, Editor, In-App Terminal | differs | D151, D162, D197 | Monospace filter and End of Line are out. |
| Preferences: UI Customization | differs | D197, D216 | Format fields, spell check, theme, initials, row highlight stay out. |
| Preferences: Commit Signing, Gitflow, Git Hooks, Commit, LFS | differs | D177, D178, D179 | Generate key is out. |
| Preferences: Encoding | differs | D151, D190, D241, D250 | Page and stored value added. No decoder. |
| Preferences: Conflict Prevention | open | D151, D190, D241 | Needs a background merge check. |
| Preferences: SSH, Notifications, Experimental | open | D204, D241 | Need a key generator, a host call, a git path. |
| Preferences: Profiles, Integrations, AI, Issue Tracker, Team | out | D11, D204, D241 | |
| Shell and platforms (Linux UI, Windows) | open | D205, D218, D231, D242, D252 | Core tests ran on Linux in a container. UI and Windows never ran. |
