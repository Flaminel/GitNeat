mod branch;
mod tag;

use crate::actions::{self, Res};
use crate::menu::MenuSpec;
use repo::port::{paths_equal, web_base};
use serde::Deserialize;
use serde_json::{Value, json};

#[derive(Deserialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum MenuKind {
    Commit,
    Ref,
    Wip,
    Stash,
    Tag,
    Remote,
    Worktree,
    Submodule,
    File,
    Drop,
    Multi,
    Refs,
    Folder,
}

#[derive(Deserialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum RefKind {
    Local,
    Remote,
    Tag,
}

#[derive(Deserialize, Clone, Debug)]
pub struct RefIn {
    kind: RefKind,
    name: String,
    full: String,
    #[serde(default)]
    sha: String,
    upstream: Option<String>,
    current: Option<bool>,
    worktree: Option<String>,
}

#[derive(Deserialize, Debug)]
pub struct RemoteIn {
    name: String,
    url: String,
}

#[derive(Deserialize, Debug)]
pub struct CommitRow {
    sha: String,
    parents: usize,
    #[serde(default = "yes", rename = "onRemote")]
    on_remote: bool,
}

fn yes() -> bool {
    true
}

#[derive(Deserialize, Debug)]
pub struct WorktreeIn {
    path: String,
    main: bool,
    locked: bool,
    prunable: bool,
}

#[derive(Deserialize, Debug)]
struct WipIn {
    staged: bool,
    #[serde(default)]
    stash: bool,
    #[serde(default)]
    count: usize,
    #[serde(default)]
    panel: bool,
    #[serde(default)]
    ignore: bool,
    #[serde(default)]
    untracked: bool,
    conflict: Option<ConflictIn>,
}

#[derive(Deserialize, Debug)]
struct ConflictIn {
    current: String,
    incoming: String,
}

#[derive(Deserialize, Debug)]
pub struct Env {
    head: Option<String>,
    branch: Option<String>,
    operation: Option<String>,
    #[serde(default)]
    refs: Vec<RefIn>,
    #[serde(default)]
    remotes: Vec<RemoteIn>,
    #[serde(default)]
    hidden: Vec<String>,
    #[serde(default)]
    solo: Vec<String>,
    #[serde(default)]
    commits: Vec<CommitRow>,
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct RangeInfo {
    ancestor: bool,
    is_head: bool,
    children: u64,
    has_merges: bool,
    descendant: bool,
    can_move_down: bool,
    rebase_ok: bool,
    #[serde(default)]
    multi: Option<Multi>,
}

#[derive(Deserialize, Debug, Clone)]
pub struct Multi {
    n: usize,
    squash: bool,
    drop: bool,
    up: bool,
    down: bool,
}

#[derive(Deserialize)]
struct CommitArgs {
    #[serde(flatten)]
    env: Env,
    commit: CommitRow,
    #[serde(default)]
    wip: bool,
    #[serde(default)]
    selected: Vec<String>,
}

#[derive(Deserialize)]
struct RefArgs {
    #[serde(flatten)]
    env: Env,
    #[serde(rename = "ref")]
    reference: RefIn,
    #[serde(default)]
    panel: bool,
    #[serde(default)]
    selected: Vec<String>,
    #[serde(default)]
    wip: bool,
}

#[derive(Deserialize)]
struct RemoteArgs {
    #[serde(flatten)]
    env: Env,
    name: String,
    url: String,
}

#[derive(Deserialize)]
struct StashArgs {
    #[serde(default)]
    hidden: Vec<String>,
}

#[derive(Deserialize)]
struct SubmoduleArgs {
    sm: actions::submodule::Submodule,
}

#[derive(Deserialize)]
struct WorktreeArgs {
    wt: WorktreeIn,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct FileArgs {
    platform: String,
    #[serde(default)]
    path: String,
    wip: Option<WipIn>,
    #[serde(default)]
    stash_apply: usize,
    #[serde(default)]
    history: bool,
    #[serde(skip)]
    missing: bool,
    #[serde(skip)]
    diff_tool: bool,
    #[serde(skip)]
    merge_tool: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DropArgs {
    #[serde(flatten)]
    env: Env,
    source_full: String,
    target: RefIn,
}

#[derive(Deserialize)]
struct MultiArgs {
    #[serde(flatten)]
    env: Env,
    shas: Vec<String>,
    #[serde(default)]
    wip: bool,
}

#[derive(Deserialize)]
struct RefsArgs {
    #[serde(flatten)]
    env: Env,
    fulls: Vec<String>,
}

#[derive(Deserialize)]
struct FolderArgs {
    name: String,
    count: usize,
}

fn has(value: &Option<String>) -> bool {
    value.as_deref().is_some_and(|s| !s.is_empty())
}

fn short(sha: &str) -> String {
    sha.chars().take(6).collect()
}

fn item(id: impl Into<String>, label: impl Into<String>) -> MenuSpec {
    MenuSpec {
        label: Some(label.into()),
        id: Some(id.into()),
        kind: None,
        enabled: None,
        submenu: None,
        accelerator: None,
        checked: None,
    }
}

fn check(id: impl Into<String>, label: impl Into<String>, checked: bool) -> MenuSpec {
    MenuSpec {
        checked: Some(checked),
        ..item(id, label)
    }
}

fn sep() -> MenuSpec {
    MenuSpec {
        label: None,
        id: None,
        kind: Some("separator".into()),
        enabled: None,
        submenu: None,
        accelerator: None,
        checked: None,
    }
}

fn is_sep(spec: &MenuSpec) -> bool {
    spec.kind.as_deref() == Some("separator")
}

fn tidy(items: Vec<MenuSpec>) -> Vec<MenuSpec> {
    let mut out: Vec<MenuSpec> = Vec::new();
    for spec in items {
        if is_sep(&spec) && out.last().is_none_or(is_sep) {
            continue;
        }
        out.push(spec);
    }
    while out.last().is_some_and(is_sep) {
        out.pop();
    }
    out
}

fn sub(label: impl Into<String>, children: Vec<MenuSpec>) -> MenuSpec {
    MenuSpec {
        label: Some(label.into()),
        id: None,
        kind: None,
        enabled: None,
        submenu: Some(tidy(children)),
        accelerator: None,
        checked: None,
    }
}

fn groups(list: Vec<Vec<MenuSpec>>) -> Vec<MenuSpec> {
    list.into_iter()
        .flat_map(|g| std::iter::once(sep()).chain(g))
        .collect()
}

fn flat(items: Vec<Option<MenuSpec>>) -> Vec<MenuSpec> {
    items.into_iter().flatten().collect()
}

fn scoped(items: Vec<MenuSpec>, prefix: &str) -> Vec<MenuSpec> {
    items
        .into_iter()
        .map(|mut spec| {
            spec.id = spec.id.map(|id| format!("{prefix}{id}"));
            spec.submenu = spec.submenu.map(|list| scoped(list, prefix));
            spec
        })
        .collect()
}

fn tag_actions() -> Vec<MenuSpec> {
    vec![
        item("createTag", "Create tag here"),
        item("createAnnotatedTag", "Create annotated tag here"),
    ]
}

fn reveal_label(platform: &str) -> &'static str {
    if platform == "darwin" {
        "Show in Finder"
    } else {
        "Show in Explorer"
    }
}

async fn range_info(cwd: &str, sha: &str) -> Res<RangeInfo> {
    let value = actions::dispatch(cwd, "rangeInfo", json!({ "sha": sha })).await?;
    serde_json::from_value(value).map_err(|e| e.to_string())
}

fn current_name(env: &Env) -> &str {
    env.branch.as_deref().unwrap_or("HEAD")
}

fn wip_menu() -> Vec<MenuSpec> {
    vec![
        item("stashAll", "Stash all changes"),
        sep(),
        item("discardAll", "Discard all changes"),
    ]
}

fn stash_menu(hidden: &[String]) -> Vec<MenuSpec> {
    let is_hidden = hidden.iter().any(|h| h == "refs/stash");
    groups(vec![
        vec![
            item("stashApply", "Apply Stash"),
            item("stashPop", "Pop Stash"),
            item("stashDrop", "Delete Stash"),
        ],
        vec![item("stashEdit", "Edit stash message")],
        vec![check("toggleHidden", "Hide", is_hidden)],
    ])
}

fn host(web: &str) -> String {
    web.strip_prefix("https://")
        .unwrap_or(web)
        .split('/')
        .next()
        .unwrap_or_default()
        .to_ascii_lowercase()
}

fn service_name(web: &str) -> String {
    let h = host(web);
    match h.as_str() {
        "github.com" => "GitHub.com".to_string(),
        "gitlab.com" => "GitLab.com".to_string(),
        "bitbucket.org" => "Bitbucket.org".to_string(),
        "dev.azure.com" => "Azure DevOps".to_string(),
        _ => h,
    }
}

fn remote_menu(env: &Env, name: &str, url: &str) -> Vec<MenuSpec> {
    let web = web_base(url);
    let marker = format!("refs/remotes/{name}/");
    let all_hidden = env.hidden.contains(&marker);
    let all_solo = env.solo.contains(&marker);
    groups(vec![
        vec![item("fetchRemote", format!("Fetch {name}"))],
        vec![
            item("editRemote", format!("Edit {name}")),
            item("removeRemote", format!("Remove {name}")),
        ],
        flat(vec![web.as_ref().map(|w| {
            item("openRemoteWeb", format!("View {name} on {}", service_name(w)))
        })]),
        vec![
            check("toggleHidden", "Hide", all_hidden),
            check("solo", "Solo", all_solo),
        ],
        if web.is_some() {
            vec![item(
                "copyRemoteUrl",
                format!("Copy link to remote: {name}"),
            )]
        } else {
            Vec::new()
        },
    ])
}

fn worktree_menu(cwd: &str, wt: &WorktreeIn) -> Vec<MenuSpec> {
    let is_self = paths_equal(&wt.path, cwd);
    let list = tidy(groups(vec![
        flat(vec![
            (!wt.locked && !wt.prunable && !is_self)
                .then(|| item("openWorktree", "Open this worktree")),
            (!wt.main && !is_self).then(|| item("removeWorktree", "Remove this worktree")),
        ]),
        flat(vec![
            (!wt.main && !wt.locked).then(|| item("lockWorktree", "Lock this worktree")),
            wt.locked
                .then(|| item("unlockWorktree", "Unlock this worktree")),
        ]),
        flat(vec![
            wt.prunable
                .then(|| item("pruneWorktrees", "Prune worktrees")),
        ]),
    ]));
    if list.is_empty() {
        vec![item("noAction", "(no actions)")]
    } else {
        list
    }
}

fn submodule_menu(sm: &actions::submodule::Submodule) -> Vec<MenuSpec> {
    let can = sm.available();
    groups(vec![
        flat(vec![
            can.reset
                .then(|| item("submoduleReset", "Discard Submodule Changes")),
            can.commit
                .then(|| item("submoduleCommit", "Commit Changes")),
        ]),
        flat(vec![
            can.initialize
                .then(|| item("submoduleInit", format!("Initialize {}", sm.name))),
            (!sm.deleted).then(|| item("submoduleUpdate", format!("Update {}", sm.name))),
        ]),
        flat(vec![
            (!sm.deleted).then(|| item("submoduleEdit", format!("Edit {}", sm.name))),
            (!sm.deleted && !sm.uninitialized)
                .then(|| item("submoduleOpen", "Open this submodule")),
        ]),
        flat(vec![
            (!sm.deleted).then(|| item("submoduleRemove", "Delete this submodule")),
        ]),
    ])
}

fn plural(count: usize, one: &str, many: &str) -> String {
    if count == 1 {
        one.to_string()
    } else {
        many.replace("{}", &count.to_string())
    }
}

fn ignore_items(path: &str, w: &WipIn) -> Vec<MenuSpec> {
    let name = path.rsplit('/').next().unwrap_or(path);
    let extension = name.rfind('.').map(|i| &name[i..]).filter(|e| e.len() > 1);
    let folder = path
        .rsplit_once('/')
        .map(|(dir, _)| dir.rsplit('/').next().unwrap_or(dir));
    if w.count > 1 {
        return vec![item("ignoreFile", format!("Ignore {} files", w.count))];
    }
    let mut children = vec![item("ignoreFile", format!("Ignore '{name}'"))];
    if let Some(e) = extension {
        children.push(item(
            "ignoreExtension",
            format!("All files with the extension '{e}'"),
        ));
    }
    if let Some(f) = folder {
        children.push(item("ignoreFolder", format!("All files in '{f}/'")));
    }
    vec![sub("Ignore", children)]
}

fn tool_label(configured: bool, kind: &str) -> String {
    if configured {
        format!("Open in external {kind} tool")
    } else {
        format!("Open in {kind} tool")
    }
}

fn conflict_items(a: &FileArgs, c: &ConflictIn) -> Vec<MenuSpec> {
    vec![
        item("openMergeTool", tool_label(a.merge_tool, "merge")),
        item("takeCurrent", format!("Take current ({})", c.current)),
        item("takeIncoming", format!("Take incoming ({})", c.incoming)),
        item("markResolved", "Mark resolved"),
    ]
}

fn file_menu(a: &FileArgs) -> Vec<MenuSpec> {
    let conflict = a.wip.as_ref().and_then(|w| w.conflict.as_ref());
    let mut open = Vec::new();
    if conflict.is_none() {
        open.push(item("openDiffTool", tool_label(a.diff_tool, "diff")));
    }
    if !a.missing {
        open.push(item("openEditor", "Open in external editor"));
        open.push(item("openFile", "Open file in default program"));
        open.push(item("showItem", reveal_label(&a.platform)));
    }
    let history = if a.history {
        vec![
            item("fileHistory", "File History"),
            item("fileBlame", "File Blame"),
        ]
    } else {
        Vec::new()
    };
    if a.stash_apply > 0 {
        return groups(vec![
            vec![item(
                "applyStashed",
                plural(
                    a.stash_apply,
                    "Apply stashed file",
                    "Apply {} files from stash",
                ),
            )],
            history,
            open,
            vec![item("copyFilePath", "Copy file path")],
        ]);
    }
    let Some(w) = a.wip.as_ref() else {
        let remove = if a.missing || !a.history {
            Vec::new()
        } else {
            vec![item("deleteFile", "Delete file")]
        };
        return groups(vec![
            history,
            open,
            vec![item("copyFilePath", "Copy file path")],
            remove,
        ]);
    };
    if !w.panel {
        let mut stage = match conflict {
            Some(c) => conflict_items(a, c),
            None => flat(vec![
                (!w.staged).then(|| item("stage", "Stage")),
                w.staged.then(|| item("unstage", "Unstage")),
            ]),
        };
        stage.extend(flat(vec![
            (!w.staged).then(|| item("discard", "Discard changes")),
            w.stash.then(|| item("stashFile", "Stash file")),
        ]));
        return groups(vec![
            stage,
            history,
            open,
            vec![item("copyFilePath", "Copy file path")],
        ]);
    }
    let many = w.count > 1;
    let stage = if many {
        if w.staged {
            plural(w.count, "Unstage", "Unstage {} files")
        } else {
            plural(w.count, "Stage", "Stage {} files")
        }
    } else if w.staged {
        "Unstage".to_string()
    } else {
        "Stage".to_string()
    };
    let discard = if many {
        format!("Discard {} files", w.count)
    } else {
        "Discard changes".to_string()
    };
    let stash = if many {
        format!("Stash {} files", w.count)
    } else {
        "Stash file".to_string()
    };
    let removable = w.untracked && !many;
    let changes = flat(vec![
        Some(item(if w.staged { "unstage" } else { "stage" }, stage)),
        (!removable).then(|| item("discard", discard)),
    ]);
    let mut changes = changes;
    if w.ignore {
        changes.extend(ignore_items(&a.path, w));
    }
    if w.stash {
        changes.push(item("stashFile", stash));
    }
    let patch = if many {
        format!("Create patch from changes in {} files", w.count)
    } else {
        "Create patch from file changes".to_string()
    };
    let mut last = Vec::new();
    if !many {
        last.push(item("copyFilePath", "Copy file path"));
    }
    last.push(item("exportPatch", patch));
    let remove = if many || a.missing {
        Vec::new()
    } else {
        vec![item("deleteFile", "Delete file")]
    };
    groups(vec![
        changes,
        if many { Vec::new() } else { history },
        open,
        last,
        remove,
    ])
}

#[derive(Clone, Copy, PartialEq)]
enum Rel {
    Diverged,
    SourceBehind,
    TargetBehind,
}

async fn drop_rel(cwd: &str, source: &str, target: &str) -> Rel {
    let behind = |old: String, new: String| async move {
        actions::git(cwd, &["merge-base", "--is-ancestor", &old, &new])
            .await
            .is_ok()
    };
    if behind(source.to_string(), target.to_string()).await {
        Rel::SourceBehind
    } else if behind(target.to_string(), source.to_string()).await {
        Rel::TargetBehind
    } else {
        Rel::Diverged
    }
}

fn drop_menu(env: &Env, source_full: &str, target: &RefIn, rel: Rel) -> Option<Vec<MenuSpec>> {
    let source = env.refs.iter().find(|r| r.full == source_full)?;
    if source.sha == target.sha {
        return None;
    }
    let source_is_current = source.current == Some(true);
    let local = |r: &RefIn| r.kind == RefKind::Local;
    let (ff_id, ff_behind, ff_ahead) = match rel {
        Rel::SourceBehind => ("ffSource", Some(source), target),
        Rel::TargetBehind => ("ffTarget", Some(target), source),
        Rel::Diverged => ("", None, source),
    };
    let fast_forward = ff_behind.filter(|b| local(b)).map(|b| {
        item(
            ff_id,
            format!("Fast-forward {} to {}", b.name, ff_ahead.name),
        )
    });
    let (merge_id, merge_into, merge_from) = match rel {
        Rel::SourceBehind => ("mergeTarget", source, target),
        _ => ("mergeSource", target, source),
    };
    let merge = local(merge_into).then(|| {
        item(
            merge_id,
            format!("Merge {} into {}", merge_from.name, merge_into.name),
        )
    });
    let rebase = local(source).then(|| {
        item(
            "rebaseOntoTarget",
            format!("Rebase {} onto {}", source.name, target.name),
        )
    });
    let interactive = (local(source) && rel != Rel::SourceBehind).then(|| {
        item(
            "rebaseInteractiveTarget",
            format!("Interactive Rebase {} onto {}", source.name, target.name),
        )
    });
    let push = (local(source) && target.kind == RefKind::Remote)
        .then(|| item("pushTo", format!("Push {} to {}", source.name, target.name)));
    let reset = source_is_current.then(|| branch::reset_item(env)).flatten();
    let first = flat(vec![fast_forward, merge, rebase, interactive]);
    let second = flat(vec![push, reset]);
    let items = groups(vec![
        first,
        second,
        branch::drop_pr_items(env, source, target),
    ]);
    items.iter().any(|i| !is_sep(i)).then_some(items)
}

pub(super) async fn multi_info(
    cwd: &str,
    env: &Env,
    shas: &[String],
    wip: bool,
) -> Res<Multi> {
    let n = shas.len();
    let mut all_in_history = !wip && env.operation.as_deref() != Some("rebase");
    let mut all_down = true;
    let mut any_head = false;
    for sha in shas {
        let info = range_info(cwd, sha).await?;
        let parents = env
            .commits
            .iter()
            .find(|c| c.sha == *sha)
            .map_or(0, |c| c.parents);
        if !info.ancestor || info.has_merges || parents != 1 {
            all_in_history = false;
        }
        all_down &= info.can_move_down;
        any_head |= info.is_head;
    }
    let adjacent = all_in_history && {
        let chain = actions::git(cwd, &["rev-list", "--first-parent", "HEAD"]).await?;
        let positions: Vec<usize> = shas
            .iter()
            .filter_map(|sha| chain.lines().position(|line| line == sha))
            .collect();
        positions.len() == n
            && positions
                .iter()
                .max()
                .zip(positions.iter().min())
                .is_some_and(|(hi, lo)| hi - lo + 1 == n)
    };
    Ok(Multi {
        n,
        squash: adjacent,
        drop: all_in_history,
        up: adjacent && !any_head,
        down: adjacent && all_down,
    })
}

async fn multi_menu(cwd: &str, env: &Env, shas: &[String], wip: bool) -> Res<Vec<MenuSpec>> {
    let multi = multi_info(cwd, env, shas, wip).await?;
    let n = multi.n;
    let mut rewrite = Vec::new();
    if multi.squash {
        rewrite.push(item("squash", format!("Squash {n} commits")));
    }
    if multi.drop {
        rewrite.push(item("drop", format!("Drop {n} commits")));
    }
    Ok(groups(vec![
        vec![item("cherryPickMany", format!("Cherry pick {n} commits"))],
        rewrite,
        vec![
            item("copyShas", "Copy commit shas"),
            item("savePatches", "Create patch from commits"),
        ],
    ]))
}

async fn remote_tag_names(cwd: &str, remotes: &[RemoteIn]) -> Vec<Option<Vec<String>>> {
    let mut found = Vec::new();
    for remote in remotes {
        let listing = tokio::time::timeout(
            std::time::Duration::from_secs(2),
            actions::raw(
                cwd,
                &["ls-remote", "--tags", "--refs", &remote.name],
                Some(actions::env(&[
                    ("GIT_TERMINAL_PROMPT", "0"),
                    ("GIT_ASKPASS", "true"),
                    ("GIT_SSH_COMMAND", "ssh -o BatchMode=yes"),
                ])),
                None,
            ),
        )
        .await;
        found.push(match listing {
            Ok(r) if r.code == 0 => Some(
                r.stdout
                    .lines()
                    .filter_map(|l| l.split_once("refs/tags/").map(|(_, n)| n.trim().to_string()))
                    .collect(),
            ),
            _ => None,
        });
    }
    found
}

pub async fn build(cwd: &str, kind: MenuKind, args: &Value) -> Res<Option<Vec<MenuSpec>>> {
    let items = match kind {
        MenuKind::Commit => {
            let a: CommitArgs = actions::parse(args)?;
            branch::commit_menu(cwd, &a.env, &a.commit, a.wip, &a.selected).await?
        }
        MenuKind::Ref => {
            let a: RefArgs = actions::parse(args)?;
            if a.reference.kind == RefKind::Tag {
                let info = range_info(cwd, &a.reference.sha).await?;
                let on_remote = remote_tag_names(cwd, &a.env.remotes).await;
                tag::tag_menu(&a.env, &a.reference, &info, a.panel, &on_remote)
            } else {
                branch::ref_menu(cwd, &a.env, &a.reference, a.panel, &a.selected, a.wip).await?
            }
        }
        MenuKind::Wip => wip_menu(),
        MenuKind::Stash => {
            let a: StashArgs = actions::parse(args)?;
            stash_menu(&a.hidden)
        }
        MenuKind::Tag => {
            let a: RefArgs = actions::parse(args)?;
            let info = range_info(cwd, &a.reference.sha).await?;
            let on_remote = remote_tag_names(cwd, &a.env.remotes).await;
            tag::tag_menu(&a.env, &a.reference, &info, a.panel, &on_remote)
        }
        MenuKind::Remote => {
            let a: RemoteArgs = actions::parse(args)?;
            remote_menu(&a.env, &a.name, &a.url)
        }
        MenuKind::Worktree => {
            let a: WorktreeArgs = actions::parse(args)?;
            worktree_menu(cwd, &a.wt)
        }
        MenuKind::Submodule => {
            let a: SubmoduleArgs = actions::parse(args)?;
            submodule_menu(&a.sm)
        }
        MenuKind::File => {
            let mut a: FileArgs = actions::parse(args)?;
            a.missing = a.history && !std::path::Path::new(cwd).join(&a.path).exists();
            a.diff_tool = actions::tools::diff_tool_configured(cwd).await;
            a.merge_tool = actions::tools::configured(cwd, "merge.tool").await;
            file_menu(&a)
        }
        MenuKind::Drop => {
            let a: DropArgs = actions::parse(args)?;
            let sha = |full: &str| {
                a.env
                    .refs
                    .iter()
                    .find(|r| r.full == full)
                    .map(|r| r.sha.clone())
            };
            let rel = match sha(&a.source_full) {
                Some(source) => drop_rel(cwd, &source, &a.target.sha).await,
                None => Rel::Diverged,
            };
            match drop_menu(&a.env, &a.source_full, &a.target, rel) {
                Some(items) => items,
                None => return Ok(None),
            }
        }
        MenuKind::Multi => {
            let a: MultiArgs = actions::parse(args)?;
            multi_menu(cwd, &a.env, &a.shas, a.wip).await?
        }
        MenuKind::Refs => {
            let a: RefsArgs = actions::parse(args)?;
            branch::refs_menu(&a.env, &a.fulls)
        }
        MenuKind::Folder => {
            let a: FolderArgs = actions::parse(args)?;
            branch::folder_menu(&a.name, a.count)
        }
    };
    Ok(Some(tidy(items)))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn labels(items: &[MenuSpec]) -> Vec<String> {
        items
            .iter()
            .map(|i| {
                if is_sep(i) {
                    "-".to_string()
                } else {
                    i.label.clone().unwrap_or_default()
                }
            })
            .collect()
    }

    fn tag_labels(head: &str, on_remote: &[Option<Vec<String>>]) -> Vec<String> {
        let env: Env = serde_json::from_value(json!({
            "head": head, "branch": "develop",
            "remotes": [{"name": "origin", "url": "u"}],
        }))
        .unwrap();
        let tag: RefIn = serde_json::from_value(json!({
            "kind": "tag", "name": "v1", "full": "refs/tags/v1", "sha": "aaa",
        }))
        .unwrap();
        let info: RangeInfo = serde_json::from_value(json!({
            "ancestor": true, "isHead": false, "children": 1, "hasMerges": false, "descendant": false, "canMoveDown": false, "rebaseOk": false,
        }))
        .unwrap();
        labels(&tidy(tag::tag_menu(&env, &tag, &info, true, on_remote)))
    }

    #[test]
    fn tag_menu_offers_push_only_for_a_tag_missing_on_the_remote() {
        let local = tag_labels("bbb", &[Some(vec![])]);
        assert!(local.contains(&"Push v1 to origin".to_string()));
        assert!(!local.iter().any(|l| l == "Delete v1 from origin"));
        let pushed = tag_labels("bbb", &[Some(vec!["v1".to_string()])]);
        assert!(!pushed.iter().any(|l| l.starts_with("Push v1")));
        assert!(pushed.contains(&"Delete v1 from origin".to_string()));
        assert!(!pushed.contains(&"Delete tag from remote".to_string()));
        let unknown = tag_labels("bbb", &[None]);
        assert!(unknown.contains(&"Push v1 to origin".to_string()));
        assert!(unknown.contains(&"Delete v1 from origin".to_string()));
    }

    #[test]
    fn tag_menu_with_two_remotes_follows_the_source() {
        let env: Env = serde_json::from_value(json!({
            "head": "bbb", "branch": "main",
            "remotes": [{"name": "origin", "url": "u"}, {"name": "other", "url": "u"}],
        }))
        .unwrap();
        let tag: RefIn = serde_json::from_value(json!({
            "kind": "tag", "name": "v1", "full": "refs/tags/v1", "sha": "aaa",
        }))
        .unwrap();
        let info: RangeInfo = serde_json::from_value(json!({
            "ancestor": true, "isHead": false, "children": 1, "hasMerges": false, "descendant": false, "canMoveDown": false, "rebaseOk": false,
        }))
        .unwrap();
        let spec = |on: &[Option<Vec<String>>]| tag::tag_menu(&env, &tag, &info, true, on);
        let none = spec(&[Some(vec![]), Some(vec![])]);
        let sub_labels = |menu: &[MenuSpec], title: &str| -> Vec<String> {
            menu.iter()
                .find(|m| m.label.as_deref() == Some(title))
                .map(|m| m.submenu.iter().flatten().filter_map(|c| c.label.clone()).collect())
                .unwrap_or_default()
        };
        assert_eq!(
            sub_labels(&none, "Push tag to remote"),
            ["Push v1 to origin", "Push v1 to other", "Push v1 to all remotes"]
        );
        let one = labels(&tidy(spec(&[Some(vec!["v1".to_string()]), Some(vec![])])));
        assert!(one.contains(&"Push v1 to other".to_string()));
        assert!(one.contains(&"Delete v1 from origin".to_string()));
        assert!(one.contains(&"Fast-forward v1 to main".to_string()));
        assert!(one.contains(&"Merge main into v1".to_string()));
        let both = spec(&[Some(vec!["v1".to_string()]), Some(vec!["v1".to_string()])]);
        assert_eq!(
            sub_labels(&both, "Delete tag from remote"),
            ["Delete v1 from origin", "Delete v1 from other", "Delete v1 from all remotes"]
        );
    }

    #[test]
    fn tag_menu_at_head_keeps_only_the_rebase_item() {
        let at_head = tag_labels("aaa", &[Some(vec![])]);
        assert!(at_head.contains(&"Rebase develop onto v1".to_string()));
        assert!(!at_head.iter().any(|l| l.starts_with("Interactive Rebase")));
        assert!(!at_head.iter().any(|l| l.starts_with("Fast-forward")));
    }

    #[test]
    fn submodule_menu_follows_the_source_groups() {
        use crate::actions::submodule::Submodule;
        let base = Submodule {
            name: "lib".into(),
            path: "lib".into(),
            ..Submodule::default()
        };
        let synced = Submodule {
            out_of_sync: true,
            ..base.clone()
        };
        assert_eq!(
            labels(&tidy(submodule_menu(&synced))),
            [
                "Discard Submodule Changes",
                "Commit Changes",
                "-",
                "Update lib",
                "-",
                "Edit lib",
                "Open this submodule",
                "-",
                "Delete this submodule"
            ]
        );
        let uninit = Submodule {
            uninitialized: true,
            ..base.clone()
        };
        assert_eq!(
            labels(&tidy(submodule_menu(&uninit))),
            [
                "Initialize lib",
                "Update lib",
                "-",
                "Edit lib",
                "-",
                "Delete this submodule"
            ]
        );
        let gone = Submodule {
            uninitialized: true,
            deleted: true,
            ..base
        };
        assert_eq!(
            labels(&tidy(submodule_menu(&gone))),
            ["Discard Submodule Changes", "Commit Changes"]
        );
    }

    #[test]
    fn tidy_drops_leading_repeated_and_trailing_separators() {
        let items = vec![sep(), item("a", "A"), sep(), sep(), item("b", "B"), sep()];
        assert_eq!(labels(&tidy(items)), ["A", "-", "B"]);
    }

    #[test]
    fn scoped_prefixes_nested_ids() {
        let items = vec![sub("S", vec![item("x", "X")]), item("y", "Y")];
        let out = scoped(items, "g0:");
        assert_eq!(
            out[0].submenu.as_ref().and_then(|s| s[0].id.as_deref()),
            Some("g0:x")
        );
        assert_eq!(out[1].id.as_deref(), Some("g0:y"));
    }

    fn file_labels(args: serde_json::Value, diff_tool: bool, merge_tool: bool) -> Vec<String> {
        let mut a: FileArgs = serde_json::from_value(args).unwrap();
        a.diff_tool = diff_tool;
        a.merge_tool = merge_tool;
        labels(&tidy(file_menu(&a)))
    }

    #[test]
    fn file_menu_opens_the_diff_tool_before_the_open_items() {
        let args = serde_json::json!({"platform": "darwin", "path": "a.txt"});
        assert_eq!(
            file_labels(args.clone(), false, false),
            [
                "Open in diff tool",
                "Open in external editor",
                "Open file in default program",
                "Show in Finder",
                "-",
                "Copy file path"
            ]
        );
        assert_eq!(
            file_labels(args, true, false)[0],
            "Open in external diff tool"
        );
    }

    #[test]
    fn conflicted_file_menu_has_merge_tool_and_take_items() {
        let args = serde_json::json!({
            "platform": "darwin",
            "path": "a.txt",
            "wip": {"staged": false, "conflict": {"current": "main", "incoming": "topic"}}
        });
        assert_eq!(
            file_labels(args.clone(), true, true),
            [
                "Open in external merge tool",
                "Take current (main)",
                "Take incoming (topic)",
                "Mark resolved",
                "Discard changes",
                "-",
                "Open in external editor",
                "Open file in default program",
                "Show in Finder",
                "-",
                "Copy file path"
            ]
        );
        assert_eq!(file_labels(args, false, false)[0], "Open in merge tool");
    }

    #[test]
    fn untracked_panel_file_menu_has_delete_file_and_no_discard() {
        let args = serde_json::json!({
            "platform": "darwin",
            "path": "a.txt",
            "wip": {"staged": false, "panel": true, "count": 1, "untracked": true}
        });
        let out = file_labels(args, false, false);
        assert!(!out.contains(&"Discard changes".to_string()));
        assert_eq!(out.last().unwrap(), "Delete file");
    }

    #[test]
    fn wip_menu_has_two_items() {
        assert_eq!(
            labels(&wip_menu()),
            ["Stash all changes", "-", "Discard all changes"]
        );
    }
    fn refs_labels(hidden: &[&str], solo: &[&str], current: &str) -> Vec<String> {
        let refs: Vec<Value> = ["a", "b", "c"]
            .iter()
            .map(|n| {
                json!({"kind": "local", "name": n, "full": format!("refs/heads/{n}"), "sha": "1", "current": *n == current})
            })
            .collect();
        let env: Env = serde_json::from_value(json!({
            "head": "1", "branch": "x", "refs": refs, "hidden": hidden, "solo": solo
        }))
        .unwrap();
        let fulls: Vec<String> = ["a", "b"]
            .iter()
            .map(|n| format!("refs/heads/{n}"))
            .collect();
        labels(&tidy(branch::refs_menu(&env, &fulls)))
    }

    #[test]
    fn multi_ref_menu_follows_the_source_rules() {
        assert_eq!(
            refs_labels(&[], &[], ""),
            [
                "Delete 2 local branches",
                "-",
                "Hide 2 branches",
                "Solo 2 branches"
            ]
        );
        assert_eq!(
            refs_labels(&["refs/heads/a"], &["refs/heads/b"], ""),
            [
                "Delete 2 local branches",
                "-",
                "Show 2 branches",
                "Hide 2 branches",
                "Solo 2 branches",
                "Stop soloing 2 branches"
            ]
        );
        assert_eq!(
            refs_labels(&["refs/heads/a", "refs/heads/b"], &[], "a"),
            ["Show 2 branches", "Solo 2 branches"]
        );
    }

    #[test]
    fn folder_menu_counts_branches() {
        assert_eq!(
            labels(&branch::folder_menu("feat", 1)),
            ["Delete 1 branch in folder \"feat\""]
        );
        assert_eq!(
            labels(&branch::folder_menu("feat/x", 3)),
            ["Delete 3 branches in folder \"feat/x\""]
        );
    }
    fn drop_env(upstream: Option<&str>) -> Env {
        serde_json::from_value(json!({
            "head": "1", "branch": "main",
            "remotes": [
                {"name": "origin", "url": "https://github.com/a/b.git"},
                {"name": "fork", "url": "https://github.com/c/b.git"}
            ],
            "refs": [
                {"kind": "local", "name": "feat", "full": "refs/heads/feat", "sha": "1", "upstream": upstream},
                {"kind": "remote", "name": "origin/feat", "full": "refs/remotes/origin/feat", "sha": "1"},
                {"kind": "remote", "name": "origin/main", "full": "refs/remotes/origin/main", "sha": "2"},
                {"kind": "remote", "name": "fork/main", "full": "refs/remotes/fork/main", "sha": "3"}
            ]
        }))
        .unwrap()
    }

    fn drop_labels(env: &Env, source: &str, target: &str) -> Vec<String> {
        let target = env.refs.iter().find(|r| r.full == target).unwrap();
        drop_menu(env, source, target, Rel::Diverged)
            .map_or_else(Vec::new, |items| labels(&tidy(items)))
    }

    #[test]
    fn drop_menu_has_pull_request_items() {
        let env = drop_env(Some("origin/feat"));
        assert_eq!(
            drop_labels(&env, "refs/remotes/origin/feat", "refs/remotes/origin/main"),
            ["Start a pull request to origin/main from origin/feat"]
        );
        let out = drop_labels(&env, "refs/remotes/origin/feat", "refs/remotes/fork/main");
        assert_eq!(out, ["Start a pull request to fork/main from origin/feat"]);
        assert!(drop_labels(&env, "refs/heads/feat", "refs/heads/feat").is_empty());
    }

    fn rel_labels(source: &str, target: &str, rel: Rel) -> Vec<String> {
        let env: Env = serde_json::from_value(json!({
            "head": "1", "branch": "cur",
            "refs": [
                {"kind": "local", "name": "cur", "full": "refs/heads/cur", "sha": "1", "current": true},
                {"kind": "local", "name": "old", "full": "refs/heads/old", "sha": "2"},
                {"kind": "remote", "name": "origin/r", "full": "refs/remotes/origin/r", "sha": "3"}
            ]
        }))
        .unwrap();
        let target = env.refs.iter().find(|r| r.full == target).unwrap();
        drop_menu(&env, source, target, rel).map_or_else(Vec::new, |items| labels(&tidy(items)))
    }

    #[test]
    fn drop_menu_follows_the_ancestry_of_the_two_refs() {
        assert_eq!(
            rel_labels("refs/heads/cur", "refs/heads/old", Rel::TargetBehind),
            [
                "Fast-forward old to cur",
                "Merge cur into old",
                "Rebase cur onto old",
                "Interactive Rebase cur onto old",
                "-",
                "Reset cur to this commit",
            ]
        );
        assert_eq!(
            rel_labels("refs/heads/old", "refs/heads/cur", Rel::SourceBehind),
            [
                "Fast-forward old to cur",
                "Merge cur into old",
                "Rebase old onto cur",
            ]
        );
        assert_eq!(
            rel_labels("refs/heads/old", "refs/heads/cur", Rel::Diverged),
            [
                "Merge old into cur",
                "Rebase old onto cur",
                "Interactive Rebase old onto cur",
            ]
        );
        assert_eq!(
            rel_labels("refs/heads/cur", "refs/heads/old", Rel::Diverged),
            [
                "Merge cur into old",
                "Rebase cur onto old",
                "Interactive Rebase cur onto old",
                "-",
                "Reset cur to this commit",
            ]
        );
        assert_eq!(
            rel_labels("refs/heads/cur", "refs/remotes/origin/r", Rel::Diverged),
            [
                "Rebase cur onto origin/r",
                "Interactive Rebase cur onto origin/r",
                "-",
                "Push cur to origin/r",
                "Reset cur to this commit",
            ]
        );
        assert_eq!(
            rel_labels("refs/remotes/origin/r", "refs/heads/old", Rel::Diverged),
            ["Merge origin/r into old"]
        );
    }

    #[test]
    fn drop_menu_on_the_same_commit_has_no_menu() {
        let env = drop_env(None);
        assert!(drop_labels(&env, "refs/heads/feat", "refs/remotes/origin/feat").is_empty());
    }
}
