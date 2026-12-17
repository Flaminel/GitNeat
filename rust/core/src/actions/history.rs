use super::refs::conflict_error;
use super::{HeadState, Res, env, git, git_env, head_state, parse, raw, run};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

#[derive(Deserialize)]
struct Name {
    name: String,
}

#[derive(Deserialize)]
struct Sha {
    sha: String,
}

#[derive(Deserialize)]
struct Pick {
    sha: String,
    parents: usize,
    #[serde(default = "commit_by_default")]
    commit: bool,
}

fn commit_by_default() -> bool {
    true
}

#[derive(Deserialize)]
struct Shas {
    shas: Vec<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Merge {
    name: String,
    no_ff: bool,
    #[serde(default)]
    squash: bool,
}

#[derive(Deserialize)]
struct Back {
    back: String,
}

#[derive(Deserialize)]
struct MergeInto {
    name: String,
    target: String,
    back: String,
    #[serde(default)]
    stash: bool,
    #[serde(default)]
    squash: bool,
}

#[derive(Deserialize)]
struct RebaseBranch {
    name: String,
    onto: String,
    stash: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Commit {
    message: String,
    amend: bool,
    #[serde(default)]
    no_verify: bool,
}

#[derive(Deserialize, Clone, Copy)]
#[serde(rename_all = "kebab-case")]
pub enum Operation {
    Merge,
    Rebase,
    CherryPick,
    Revert,
}

impl Operation {
    pub fn word(self) -> &'static str {
        match self {
            Operation::Merge => "merge",
            Operation::Rebase => "rebase",
            Operation::CherryPick => "cherry-pick",
            Operation::Revert => "revert",
        }
    }
}

#[derive(Deserialize)]
struct Op {
    op: Operation,
    message: Option<String>,
}

#[derive(Deserialize)]
struct UndoEntry {
    label: String,
    before: HeadState,
    after: HeadState,
    discard: Option<super::discard::Discarded>,
    restore: Option<String>,
    branch: Option<BranchOp>,
    remote: Option<RemoteOp>,
}

#[derive(Deserialize, Serialize, Clone)]
pub struct BranchOp {
    pub name: String,
    pub sha: String,
    pub upstream: Option<String>,
}

#[derive(Deserialize, Serialize, Clone)]
pub struct RemoteOp {
    pub name: String,
    pub pull: String,
    pub push: String,
}

#[derive(Deserialize)]
struct Entry {
    entry: UndoEntry,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RangeInfo {
    ancestor: bool,
    is_head: bool,
    children: u64,
    has_merges: bool,
    descendant: bool,
    can_move_down: bool,
    rebase_ok: bool,
}

pub async fn call(cwd: &str, name: &str, args: &Value) -> Option<Res<Value>> {
    Some(match name {
        "headState" => Ok(json!(head_state(cwd).await)),
        "lastCommit" => last_commit(cwd).await,
        "rangeInfo" => range_info(cwd, args).await,
        "undo" => undo(cwd, args).await,
        "redo" => redo(cwd, args).await,
        "cherryPick" => cherry_pick(cwd, args).await,
        "revert" => revert(cwd, args).await,
        "cherryPickMany" => cherry_pick_many(cwd, args).await,
        "merge" => merge(cwd, args).await,
        "mergeInto" => merge_into(cwd, args).await,
        "abortMergeInto" => abort_merge_into(cwd, args).await,
        "mergeInProgress" => Ok(json!(
            raw(
                cwd,
                &["rev-parse", "-q", "--verify", "MERGE_HEAD"],
                None,
                None
            )
            .await
            .code
                == 0
        )),
        "rebaseBranch" => rebase_branch(cwd, args).await,
        "rebaseOnto" => rebase_onto(cwd, args).await,
        "commit" => commit(cwd, args).await,
        "continueOperation" => continue_operation(cwd, args).await,
        "abortOperation" => abort_operation(cwd, args).await,
        "skipOperation" => skip_operation(cwd).await,
        "markResolved" => mark_resolved(cwd, args).await,
        _ => return None,
    })
}

async fn last_commit(cwd: &str) -> Res<Value> {
    let note = git(cwd, &["reflog", "-1", "--format=%gs", "HEAD"])
        .await
        .unwrap_or_default();
    let note = note.trim();
    let after = head_state(cwd).await;
    let Some(head) = after.head.clone() else {
        return Ok(Value::Null);
    };
    let subject = git(cwd, &["log", "-1", "--format=%s", &head])
        .await
        .unwrap_or_default();
    let subject = subject.trim();
    let previous = git(cwd, &["rev-parse", "--verify", "-q", "HEAD@{1}"])
        .await
        .map(|sha| sha.trim().to_string())
        .ok();
    if let Some(rest) = note.strip_prefix("delete_branch: ") {
        let words: Vec<&str> = rest.split_whitespace().collect();
        let sha = words
            .last()
            .map(|w| w.trim_matches(|c| c == '[' || c == ']'))
            .unwrap_or_default();
        let upstream = words.get(1).filter(|w| !w.starts_with('[') && words.len() > 2);
        let (Some(name), false) = (words.first(), sha.is_empty()) else {
            return Ok(Value::Null);
        };
        let detail = match upstream {
            Some(up) => format!("Delete branch \"{name}\" tracking \"{up}\""),
            None => format!("Delete branch \"{name}\""),
        };
        return Ok(json!({
            "label": "Delete branch",
            "detail": detail,
            "before": after,
            "after": after,
            "branch": BranchOp {
                name: name.to_string(),
                sha: sha.to_string(),
                upstream: upstream.map(|u| u.to_string()),
            },
        }));
    }
    if let Some(rest) = note.strip_prefix("remove_remote: ") {
        let words: Vec<&str> = rest.split_whitespace().collect();
        if words.len() < 3 {
            return Ok(Value::Null);
        }
        return Ok(json!({
            "label": "Remove remote",
            "detail": format!("Remove remote \"{}\"", words[0]),
            "before": after,
            "after": after,
            "remote": RemoteOp {
                name: words[0].to_string(),
                pull: words[1].to_string(),
                push: words[2].to_string(),
            },
        }));
    }
    let mut before = HeadState {
        head: previous.clone(),
        branch: after.branch.clone(),
    };
    let (label, detail) = if note.starts_with("commit: ") {
        let parent = git(cwd, &["rev-parse", "--verify", "-q", &format!("{head}^")]).await;
        let Ok(parent) = parent else {
            return Ok(Value::Null);
        };
        before.head = Some(parent.trim().to_string());
        ("Commit", format!("Commit \"{subject}\""))
    } else if note.starts_with("commit (amend): ") {
        if previous.is_none() {
            return Ok(Value::Null);
        }
        ("Commit amend", format!("Commit amend \"{subject}\""))
    } else if let Some((from, to)) = note
        .strip_prefix("checkout: moving from ")
        .and_then(|rest| rest.split_once(" to "))
    {
        if previous.is_none() {
            return Ok(Value::Null);
        }
        let is_branch = git(
            cwd,
            &["rev-parse", "--verify", "-q", &format!("refs/heads/{from}")],
        )
        .await
        .is_ok();
        before.branch = is_branch.then(|| from.to_string());
        ("Checkout", format!("Checkout from \"{from}\" to \"{to}\""))
    } else if note.contains("rebase") && note.contains("(finish): returning to") {
        let log = git(cwd, &["reflog", "-n", "500", "--format=%H\t%gs", "HEAD"])
            .await
            .unwrap_or_default();
        let lines: Vec<&str> = log.lines().collect();
        let start = lines
            .iter()
            .position(|l| l.contains("rebase") && l.contains("(start)"));
        let Some(old) = start
            .and_then(|i| lines.get(i + 1))
            .and_then(|l| l.split('\t').next())
        else {
            return Ok(Value::Null);
        };
        before.head = Some(old.to_string());
        ("Rebase", format!("Rebase from \"{old}\""))
    } else if note.starts_with("reset: moving to ") {
        if previous.is_none() {
            return Ok(Value::Null);
        }
        if subject.is_empty() {
            ("Action", format!("Action with reflog message \"{note}\""))
        } else {
            ("Reset", format!("Reset to \"{subject}\""))
        }
    } else {
        if note.is_empty() {
            return Ok(Value::Null);
        }
        return Ok(json!({
            "unsupported": format!(
                "Cannot undo Action with reflog message \"{note}\". Only commit (with a parent), checkout, and some discard operations are currently supported."
            ),
        }));
    };
    Ok(json!({
        "label": label,
        "detail": detail,
        "before": before,
        "after": after,
    }))
}

async fn move_to(cwd: &str, from: &HeadState, to: &HeadState, soft: bool) -> Res<Value> {
    let now = head_state(cwd).await;
    if now != *from {
        return Err("The repository changed since this action. GitNeat cannot undo it.".into());
    }
    let target = to.head.as_deref().unwrap_or_default();
    if from.branch != to.branch {
        match to.branch.as_deref() {
            Some(branch) => super::refs::switch(cwd, &[branch]).await,
            None => super::refs::switch(cwd, &["--detach", target]).await,
        }
        .map_err(|e| conflict_error(e, "undo checkout"))?;
        return Ok(Value::Null);
    }
    let mode = if soft { "--soft" } else { "--keep" };
    git(cwd, &["reset", mode, target]).await?;
    Ok(Value::Null)
}

fn soft_move(label: &str) -> bool {
    label.starts_with("Commit") || label.starts_with("Reset")
}

async fn restore_branch(cwd: &str, b: &BranchOp) -> Res<Value> {
    git(cwd, &["branch", &b.name, &b.sha]).await?;
    if let Some(upstream) = &b.upstream {
        let tracking = format!("refs/remotes/{upstream}");
        if raw(cwd, &["rev-parse", "--verify", "-q", &tracking], None, None)
            .await
            .code
            == 0
        {
            let flag = format!("--set-upstream-to={upstream}");
            git(cwd, &["branch", &flag, &b.name]).await?;
        }
    }
    Ok(Value::Null)
}

async fn restore_remote(cwd: &str, r: &RemoteOp) -> Res<Value> {
    git(cwd, &["remote", "add", &r.name, &r.pull]).await?;
    if r.push != r.pull {
        git(cwd, &["remote", "set-url", "--push", &r.name, &r.push]).await?;
    }
    Ok(Value::Null)
}

pub async fn log_note(cwd: &str, note: &str) {
    let head = head_state(cwd).await;
    if let Some(sha) = head.head {
        let _ = git(cwd, &["update-ref", "-m", note, "HEAD", &sha]).await;
    }
}

async fn undo(cwd: &str, args: &Value) -> Res<Value> {
    let a: Entry = parse(args)?;
    let e = a.entry;
    if let Some(d) = &e.discard {
        return super::discard::undo(cwd, d).await;
    }
    if let Some(b) = &e.branch {
        return restore_branch(cwd, b).await;
    }
    if let Some(r) = &e.remote {
        return restore_remote(cwd, r).await;
    }
    move_to(cwd, &e.after, &e.before, soft_move(&e.label)).await?;
    if let Some(sha) = &e.restore {
        git(cwd, &["restore", &format!("--source={sha}"), "--staged", "--worktree", ":/"]).await?;
    }
    Ok(Value::Null)
}

async fn redo(cwd: &str, args: &Value) -> Res<Value> {
    let a: Entry = parse(args)?;
    let e = a.entry;
    if let Some(d) = &e.discard {
        return super::discard::redo(cwd, d).await;
    }
    if let Some(b) = &e.branch {
        git(cwd, &["branch", "-D", &b.name]).await?;
        return Ok(Value::Null);
    }
    if let Some(r) = &e.remote {
        git(cwd, &["remote", "remove", &r.name]).await?;
        return Ok(Value::Null);
    }
    move_to(cwd, &e.before, &e.after, soft_move(&e.label)).await?;
    if e.restore.is_some() {
        git(cwd, &["reset", "-q", "--hard", "HEAD"]).await?;
    }
    Ok(Value::Null)
}

fn number(out: &str) -> u64 {
    out.trim().parse().unwrap_or(0)
}

async fn parent_count(cwd: &str, rev: &str) -> usize {
    let out = raw(cwd, &["show", "-s", "--format=%P", rev], None, None).await;
    if out.code != 0 {
        return 0;
    }
    out.stdout.split_whitespace().count()
}

async fn linear_range(cwd: &str, sha: &str) -> bool {
    let range = format!("{sha}..HEAD");
    let out = raw(cwd, &["rev-list", "--parents", &range], None, None).await;
    if out.code != 0 {
        return false;
    }
    let lines: Vec<&str> = out.stdout.lines().collect();
    !lines.is_empty() && lines.iter().all(|l| l.split_whitespace().count() == 2)
}

async fn range_info(cwd: &str, args: &Value) -> Res<Value> {
    let a: Sha = parse(args)?;
    let rebase_ok = linear_range(cwd, &a.sha).await;
    let anc = raw(
        cwd,
        &["merge-base", "--is-ancestor", &a.sha, "HEAD"],
        None,
        None,
    )
    .await;
    let head = raw(cwd, &["rev-parse", "-q", "--verify", "HEAD"], None, None)
        .await
        .stdout
        .trim()
        .to_string();
    if anc.code != 0 {
        let descendant = !head.is_empty()
            && raw(
                cwd,
                &["merge-base", "--is-ancestor", "HEAD", &a.sha],
                None,
                None,
            )
            .await
            .code
                == 0;
        return Ok(json!(RangeInfo {
            ancestor: false,
            is_head: false,
            children: 0,
            has_merges: false,
            descendant,
            can_move_down: false,
            rebase_ok,
        }));
    }
    let range = format!("{}..HEAD", a.sha);
    let count = git(cwd, &["rev-list", "--count", &range]).await?;
    let merges = git(cwd, &["rev-list", "--count", "--merges", &range]).await?;
    let parent = format!("{}~1", a.sha);
    let can_move_down =
        parent_count(cwd, &a.sha).await == 1 && parent_count(cwd, &parent).await == 1;
    Ok(json!(RangeInfo {
        ancestor: true,
        is_head: head == a.sha,
        children: number(&count),
        has_merges: number(&merges) > 0,
        descendant: head == a.sha,
        can_move_down,
        rebase_ok,
    }))
}

async fn cherry_pick(cwd: &str, args: &Value) -> Res<Value> {
    let a: Pick = parse(args)?;
    let mut list = vec!["cherry-pick"];
    if !a.commit {
        list.push("-n");
    }
    if a.parents > 1 {
        list.extend(["-m", "1"]);
    }
    list.push(&a.sha);
    if a.parents > 1 {
        return run(cwd, true, git(cwd, &list)).await;
    }
    let result = run(cwd, true, git(cwd, &list)).await;
    match result {
        Err(error) if error.contains("now empty") => {
            git(cwd, &["cherry-pick", "--abort"]).await?;
            Ok(
                json!({ "record": Value::Null, "notice": "The cherry pick changed nothing: the commit is already applied." }),
            )
        }
        other => other,
    }
}

async fn revert(cwd: &str, args: &Value) -> Res<Value> {
    let a: Pick = parse(args)?;
    let mut list = vec!["revert", "--no-edit"];
    if !a.commit {
        list.push("-n");
    }
    if a.parents > 1 {
        list.extend(["-m", "1"]);
    }
    list.push(&a.sha);
    run(cwd, true, git(cwd, &list)).await
}

async fn cherry_pick_many(cwd: &str, args: &Value) -> Res<Value> {
    let a: Shas = parse(args)?;
    let mut list = vec!["cherry-pick"];
    list.extend(a.shas.iter().rev().map(String::as_str));
    run(cwd, true, git(cwd, &list)).await
}

async fn merge(cwd: &str, args: &Value) -> Res<Value> {
    let a: Merge = parse(args)?;
    let mut list = vec!["merge"];
    if a.squash {
        list.push("--squash");
    } else if a.no_ff {
        list.push("--no-ff");
    }
    list.extend(["--no-edit", &a.name]);
    let mut done = run(cwd, true, git(cwd, &list)).await?;
    if a.squash {
        attach_squash_message(cwd, &mut done).await;
    }
    Ok(done)
}

async fn merge_into(cwd: &str, args: &Value) -> Res<Value> {
    let a: MergeInto = parse(args)?;
    let mut done = run(cwd, true, async {
        if a.stash {
            let message = format!(
                "Auto stash before merge of \"{}\" and \"{}\"",
                a.target, a.name
            );
            git(cwd, &["stash", "push", "-u", "-m", &message]).await?;
        }
        git(cwd, &["checkout", &a.target]).await?;
        if a.squash {
            return git(cwd, &["merge", "--squash", "--no-edit", &a.name])
                .await
                .map(|_| ());
        }
        git(cwd, &["merge", "--no-edit", &a.name]).await?;
        git(cwd, &["checkout", &a.back]).await.map(|_| ())
    })
    .await?;
    if a.squash {
        attach_squash_message(cwd, &mut done).await;
    }
    Ok(done)
}

async fn attach_squash_message(cwd: &str, done: &mut Value) {
    if let Some(text) = crate::loaders::git_path_text(cwd, "SQUASH_MSG").await {
        let (summary, description) = crate::loaders::message_parts(&text);
        done["message"] = json!({ "summary": summary, "description": description });
    }
}

async fn abort_merge_into(cwd: &str, args: &Value) -> Res<Value> {
    let a: Back = parse(args)?;
    run(cwd, true, async {
        git(cwd, &["merge", "--abort"]).await?;
        git(cwd, &["checkout", &a.back]).await
    })
    .await
}

async fn rebase_branch(cwd: &str, args: &Value) -> Res<Value> {
    let a: RebaseBranch = parse(args)?;
    run(cwd, true, async {
        if a.stash {
            let message = format!(
                "Auto stash before rebase of \"{}\" onto \"{}\"",
                a.name, a.onto
            );
            git(cwd, &["stash", "push", "-u", "-m", &message]).await?;
        }
        git_env(
            cwd,
            &["rebase", &a.onto, &a.name],
            env(&[("GIT_EDITOR", ":")]),
        )
        .await
    })
    .await
}

async fn rebase_onto(cwd: &str, args: &Value) -> Res<Value> {
    let a: Name = parse(args)?;
    run(
        cwd,
        true,
        git_env(
            cwd,
            &["rebase", "--autostash", &a.name],
            env(&[("GIT_EDITOR", ":")]),
        ),
    )
    .await
}

async fn commit(cwd: &str, args: &Value) -> Res<Value> {
    let a: Commit = parse(args)?;
    let mut list = vec!["commit"];
    if a.amend {
        list.push("--amend");
    }
    if a.no_verify {
        list.push("--no-verify");
    }
    list.extend(["-m", &a.message]);
    run(cwd, true, git(cwd, &list)).await
}

async fn continue_operation(cwd: &str, args: &Value) -> Res<Value> {
    let a: Op = parse(args)?;
    let editor = env(&[("GIT_EDITOR", ":")]);
    if let Operation::Merge = a.op {
        let message = a
            .message
            .as_deref()
            .map(str::trim)
            .filter(|m| !m.is_empty());
        let args: Vec<&str> = match message {
            Some(m) => vec!["commit", "-m", m],
            None => vec!["commit", "--no-edit"],
        };
        return run(cwd, true, git_env(cwd, &args, editor)).await;
    }
    if let Operation::Rebase = a.op {
        return run(cwd, false, rebase_step(cwd, "--continue")).await;
    }
    run(
        cwd,
        true,
        git_env(cwd, &[a.op.word(), "--continue"], editor),
    )
    .await
}

async fn rebase_step(cwd: &str, flag: &str) -> Res<String> {
    let editor = env(&[("GIT_EDITOR", ":")]);
    let result = git_env(cwd, &["rebase", flag], editor).await;
    if result.is_err() && rebase_conflicted(cwd).await {
        return Ok(String::new());
    }
    result
}

async fn rebase_conflicted(cwd: &str) -> bool {
    let head = raw(
        cwd,
        &["rev-parse", "-q", "--verify", "REBASE_HEAD"],
        None,
        None,
    )
    .await;
    let unmerged = raw(cwd, &["ls-files", "-u"], None, None).await;
    head.code == 0 && !unmerged.stdout.trim().is_empty()
}

async fn abort_operation(cwd: &str, args: &Value) -> Res<Value> {
    let a: Op = parse(args)?;
    run(cwd, false, git(cwd, &[a.op.word(), "--abort"])).await
}

async fn skip_operation(cwd: &str) -> Res<Value> {
    run(cwd, false, rebase_step(cwd, "--skip")).await
}

#[derive(Deserialize)]
struct Paths {
    paths: Vec<String>,
}

async fn mark_resolved(cwd: &str, args: &Value) -> Res<Value> {
    let a: Paths = parse(args)?;
    let mut list = vec!["add", "--"];
    list.extend(a.paths.iter().map(String::as_str));
    run(cwd, true, git(cwd, &list)).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    fn sh(dir: &Path, args: &[&str]) {
        let out = std::process::Command::new("git")
            .args(args)
            .current_dir(dir)
            .env("GIT_AUTHOR_NAME", "t")
            .env("GIT_AUTHOR_EMAIL", "t@t")
            .env("GIT_COMMITTER_NAME", "t")
            .env("GIT_COMMITTER_EMAIL", "t@t")
            .output()
            .unwrap();
        let _ = out;
    }

    fn write_commit(dir: &Path, file: &str, text: &str, message: &str) {
        std::fs::write(dir.join(file), text).unwrap();
        sh(dir, &["add", "."]);
        sh(dir, &["commit", "-q", "-m", message]);
    }

    #[tokio::test]
    async fn squash_merge_stages_the_changes_without_a_commit() {
        let dir = std::env::temp_dir().join(format!("gitneat-squash-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let cwd = dir.to_str().unwrap();
        sh(&dir, &["init", "-q", "-b", "main"]);
        write_commit(&dir, "f", "a\n", "base");
        sh(&dir, &["checkout", "-q", "-b", "topic"]);
        write_commit(&dir, "g", "b\n", "topic work");
        sh(&dir, &["checkout", "-q", "main"]);
        let done = merge(
            cwd,
            &json!({"name": "topic", "noFf": false, "squash": true}),
        )
        .await
        .unwrap();
        assert_eq!(
            done["message"]["summary"],
            "Squashed commit of the following:"
        );
        assert!(
            done["message"]["description"]
                .as_str()
                .unwrap()
                .contains("topic work")
        );
        let head = git(cwd, &["log", "--format=%s", "-1"]).await.unwrap();
        assert_eq!(head.trim(), "base");
        let staged = git(cwd, &["diff", "--cached", "--name-only"])
            .await
            .unwrap();
        assert_eq!(staged.trim(), "g");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[tokio::test]
    async fn rebase_continue_and_skip_stop_on_conflicts_without_undo_record() {
        let dir = std::env::temp_dir().join(format!("gitneat-step-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let cwd = dir.to_str().unwrap();
        sh(&dir, &["init", "-q", "-b", "main"]);
        write_commit(&dir, "f", "a\n", "base");
        write_commit(&dir, "g", "a\n", "base2");
        sh(&dir, &["checkout", "-q", "-b", "side"]);
        write_commit(&dir, "f", "side\n", "side1");
        write_commit(&dir, "g", "side\n", "side2");
        sh(&dir, &["checkout", "-q", "main"]);
        write_commit(&dir, "f", "main\n", "main1");
        write_commit(&dir, "g", "main\n", "main2");
        sh(&dir, &["checkout", "-q", "side"]);
        sh(&dir, &["rebase", "main"]);
        std::fs::write(dir.join("f"), "fixed\n").unwrap();
        sh(&dir, &["add", "f"]);
        let step = continue_operation(cwd, &json!({ "op": "rebase" })).await;
        assert_eq!(step, Ok(json!({ "record": null })));
        assert!(rebase_conflicted(cwd).await);
        let step = skip_operation(cwd).await;
        assert_eq!(step, Ok(json!({ "record": null })));
        assert!(!rebase_conflicted(cwd).await);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn last_commit_reads_commit_amend_checkout_and_reset_from_the_reflog() {
        let dir = std::env::temp_dir().join(format!("gitneat-reflog-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let cwd = dir.to_str().unwrap();
        sh(&dir, &["init", "-q", "-b", "main"]);
        write_commit(&dir, "f", "a\n", "base");
        write_commit(&dir, "g", "a\n", "second");
        let detail = |v: Value| v["detail"].as_str().unwrap_or_default().to_string();
        assert_eq!(detail(last_commit(cwd).await.unwrap()), "Commit \"second\"");
        sh(&dir, &["commit", "-q", "--amend", "-m", "second b"]);
        assert_eq!(
            detail(last_commit(cwd).await.unwrap()),
            "Commit amend \"second b\""
        );
        sh(&dir, &["checkout", "-q", "-b", "side"]);
        let found = last_commit(cwd).await.unwrap();
        assert_eq!(detail(found.clone()), "Checkout from \"main\" to \"side\"");
        assert_eq!(found["before"]["branch"], "main");
        sh(&dir, &["reset", "-q", "--soft", "HEAD~1"]);
        assert_eq!(
            detail(last_commit(cwd).await.unwrap()),
            "Reset to \"base\""
        );
        write_commit(&dir, "h", "a\n", "on side");
        sh(&dir, &["checkout", "-q", "main"]);
        write_commit(&dir, "i", "a\n", "on main");
        sh(&dir, &["merge", "-q", "--no-edit", "side"]);
        let merged = last_commit(cwd).await.unwrap();
        assert!(
            merged["unsupported"]
                .as_str()
                .unwrap()
                .starts_with("Cannot undo Action with reflog message \"merge side")
        );
        let _ = std::fs::remove_dir_all(&dir);
    }
}
