use super::{Res, git, needs_confirm, parse, run, split_remote};
use serde::Deserialize;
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
#[serde(rename_all = "camelCase")]
struct CheckoutRemote {
    remote_branch: String,
    local_exists: bool,
    #[serde(default)]
    in_worktree: bool,
    mode: Option<String>,
    new_name: Option<String>,
}

#[derive(Deserialize)]
struct CreateBranch {
    name: String,
    from: String,
}

#[derive(Deserialize)]
struct CreateWorktree {
    dir: String,
    name: Option<String>,
    branch: Option<String>,
    from: String,
}

#[derive(Deserialize, Clone, Copy)]
#[serde(rename_all = "lowercase")]
enum ResetMode {
    Soft,
    Mixed,
    Hard,
}

impl ResetMode {
    fn flag(self) -> &'static str {
        match self {
            ResetMode::Soft => "--soft",
            ResetMode::Mixed => "--mixed",
            ResetMode::Hard => "--hard",
        }
    }
}

#[derive(Deserialize)]
struct Reset {
    mode: ResetMode,
    sha: String,
    #[serde(default)]
    recurse: bool,
}

#[derive(Deserialize)]
struct CreateTag {
    sha: String,
    annotated: bool,
    name: String,
    message: Option<String>,
    #[serde(default)]
    force: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DeleteBranch {
    name: String,
    upstream: Option<String>,
    also_remote: bool,
    force: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RemoteBranch {
    remote_branch: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RenameBranch {
    name: String,
    new_name: String,
}

#[derive(Deserialize)]
struct DeleteTag {
    tag: String,
    remote: Option<String>,
}

#[derive(Deserialize)]
struct RemoveWorktree {
    path: String,
    #[serde(default)]
    force: bool,
}

#[derive(Deserialize)]
struct LockWorktree {
    path: String,
    lock: bool,
}

pub async fn call(cwd: &str, name: &str, args: &Value) -> Option<Res<Value>> {
    Some(match name {
        "checkoutRef" => checkout_ref(cwd, args).await,
        "checkoutCommit" => checkout_commit(cwd, args).await,
        "checkoutRemote" => checkout_remote(cwd, args).await,
        "createBranch" => create_branch(cwd, args).await,
        "createWorktree" => create_worktree(cwd, args).await,
        "reset" => reset(cwd, args).await,
        "createTag" => create_tag(cwd, args).await,
        "deleteBranch" => delete_branch(cwd, args).await,
        "deleteRemoteBranch" => delete_remote_branch(cwd, args).await,
        "renameBranch" => rename_branch(cwd, args).await,
        "deleteTag" => delete_tag(cwd, args).await,
        "removeWorktree" => remove_worktree(cwd, args).await,
        "lockWorktree" => lock_worktree(cwd, args).await,
        "pruneWorktrees" => run(cwd, true, git(cwd, &["worktree", "prune"])).await,
        _ => return None,
    })
}

const LOCAL_CHANGES: &str =
    "Your local changes to the following files would be overwritten by checkout";

pub fn conflict_error(error: String, action: &str) -> String {
    if !error.contains(LOCAL_CHANGES) {
        return error;
    }
    match error.lines().filter(|l| l.starts_with('\t')).count() {
        0 => error,
        1 => format!("1 conflict prevents {action}."),
        n => format!("{n} conflicts prevent {action}."),
    }
}

const SUBMODULE_BLOCK: &str = "Cannot update submodule";
const SUBMODULE_TAIL: &str = "Commit, stash, or discard your changes first";

pub fn submodule_error(error: String) -> String {
    if let Some(at) = error.find(SUBMODULE_BLOCK) {
        let names: Vec<String> = error[at..]
            .lines()
            .skip(1)
            .take_while(|l| l.starts_with(char::is_whitespace) && !l.trim().is_empty())
            .map(|l| format!("'{}'", l.trim()))
            .collect();
        match names.len() {
            0 => {}
            1 => {
                return format!(
                    "Submodule {} has changes that prevent checkout. {SUBMODULE_TAIL}",
                    names[0]
                );
            }
            n => {
                return format!(
                    "{n} submodules have changes that prevent checkout. {SUBMODULE_TAIL} in:\n{}",
                    names.join("\n")
                );
            }
        }
    }
    if error.contains("not a git repository") && error.contains("git/modules/") {
        let name = error
            .split_once(".git/modules/")
            .map(|(_, rest)| {
                rest.split(|c: char| c == '/' || c == '\\' || c.is_whitespace())
                    .next()
                    .unwrap_or_default()
            })
            .unwrap_or_default();
        return format!(
            "Submodule '{name}' seems to have been checked out also inside a worktree, which is not currently supported by git. See https://git-scm.com/docs/git-worktree#_bugs"
        );
    }
    error
}

pub async fn switch(cwd: &str, rest: &[&str]) -> Res<String> {
    let mut argv = vec!["switch", "--recurse-submodules"];
    argv.extend_from_slice(rest);
    git(cwd, &argv).await.map_err(submodule_error)
}

fn checkout_error(error: String) -> String {
    let tail = "\nCommit, stash, or discard your changes first.";
    let message = conflict_error(error.clone(), "checkout");
    if message == error {
        if error.contains("untracked working tree files would be overwritten by checkout") {
            return error.lines().next().unwrap_or_default().to_string();
        }
        error
    } else {
        message + tail
    }
}

async fn auto_stash(cwd: &str, target: &str) -> Res<()> {
    if git(cwd, &["status", "--porcelain"])
        .await?
        .trim()
        .is_empty()
    {
        return Ok(());
    }
    let message = format!("Auto stash before checking out \"{target}\"");
    git(
        cwd,
        &["stash", "push", "--include-untracked", "-m", &message],
    )
    .await?;
    Ok(())
}

async fn checkout_ref(cwd: &str, args: &Value) -> Res<Value> {
    let a: Name = parse(args)?;
    run(cwd, true, async {
        switch(cwd, &[&a.name]).await.map_err(checkout_error)
    })
    .await
}

async fn checkout_commit(cwd: &str, args: &Value) -> Res<Value> {
    let a: Sha = parse(args)?;
    run(cwd, true, async {
        auto_stash(cwd, "HEAD").await?;
        switch(cwd, &["--detach", &a.sha]).await
    })
    .await
}

async fn reset_local(cwd: &str, local: &str, remote: &str) -> Res<String> {
    auto_stash(cwd, remote).await?;
    switch(cwd, &["-C", local, remote])
        .await
        .map_err(checkout_error)
}

async fn same_commit(cwd: &str, local: &str, remote: &str) -> bool {
    let a = git(cwd, &["rev-parse", local]).await;
    let b = git(cwd, &["rev-parse", remote]).await;
    a.is_ok() && a == b
}

async fn can_reset_local(cwd: &str, local: &str, remote: &str) -> bool {
    let upstream = format!("{local}@{{upstream}}");
    let tracks = git(cwd, &["rev-parse", "--abbrev-ref", &upstream]).await;
    tracks.is_ok_and(|t| t.trim() == remote)
        && git(cwd, &["merge-base", "--is-ancestor", local, remote])
            .await
            .is_ok()
}

async fn checkout_remote(cwd: &str, args: &Value) -> Res<Value> {
    let a: CheckoutRemote = parse(args)?;
    let (_, local) = split_remote(&a.remote_branch);
    let remote = a.remote_branch.as_str();
    if !a.local_exists {
        return run(cwd, true, switch(cwd, &["-c", local, "--track", remote])).await;
    }
    run(cwd, true, async {
        match a.mode.as_deref() {
            Some("reset") => return reset_local(cwd, local, remote).await,
            Some("create") => {
                let name = a.new_name.as_deref().unwrap_or_default().trim();
                return switch(cwd, &["-c", name, "--track", remote]).await;
            }
            _ => {}
        }
        if !a.in_worktree && same_commit(cwd, local, remote).await {
            return switch(cwd, &[local]).await.map_err(checkout_error);
        }
        if can_reset_local(cwd, local, remote).await {
            return reset_local(cwd, local, remote).await;
        }
        Err(needs_confirm("remote-diverged", local))
    })
    .await
}

async fn create_branch(cwd: &str, args: &Value) -> Res<Value> {
    let a: CreateBranch = parse(args)?;
    run(cwd, true, switch(cwd, &["-c", a.name.trim(), &a.from])).await
}

async fn create_worktree(cwd: &str, args: &Value) -> Res<Value> {
    let a: CreateWorktree = parse(args)?;
    let mut list = vec!["worktree", "add"];
    if let Some(name) = a.name.as_deref().map(str::trim).filter(|n| !n.is_empty()) {
        list.extend(["-b", name]);
    }
    list.push(&a.dir);
    list.push(a.branch.as_deref().unwrap_or(&a.from));
    run(cwd, true, git(cwd, &list)).await
}

async fn reset(cwd: &str, args: &Value) -> Res<Value> {
    let a: Reset = parse(args)?;
    let mut argv = vec!["reset", a.mode.flag()];
    if a.recurse {
        argv.push("--recurse-submodules");
    }
    argv.push(&a.sha);
    let hard = matches!(a.mode, ResetMode::Hard);
    let snapshot = if hard {
        git(cwd, &["stash", "create"])
            .await
            .ok()
            .map(|sha| sha.trim().to_string())
            .filter(|sha| !sha.is_empty())
    } else {
        None
    };
    let mut done = run(cwd, true, git(cwd, &argv)).await?;
    if let (Some(sha), Some(record)) = (snapshot, done["record"].as_object_mut()) {
        record.insert("restore".into(), json!(sha));
    }
    Ok(done)
}

async fn create_tag(cwd: &str, args: &Value) -> Res<Value> {
    let a: CreateTag = parse(args)?;
    let name = a.name.trim();
    if a.annotated {
        let message = a
            .message
            .as_deref()
            .filter(|m| !m.is_empty())
            .unwrap_or(name);
        let mut args = vec!["tag"];
        if a.force {
            args.push("-f");
        }
        args.extend(["-a", name, "-m", message, &a.sha]);
        return run(cwd, true, git(cwd, &args)).await;
    }
    if a.force {
        let old = format!("refs/tags/{name}");
        let kind = git(cwd, &["cat-file", "-t", &old]).await.unwrap_or_default();
        if kind.trim() == "tag" {
            let message = git(cwd, &["tag", "-l", "--format=%(contents)", name])
                .await
                .unwrap_or_default();
            let message = message.trim_end();
            let message = if message.is_empty() { name } else { message };
            let argv = ["tag", "-f", "-a", name, "-m", message, &a.sha];
            return run(cwd, true, git(cwd, &argv)).await;
        }
        return run(cwd, true, git(cwd, &["tag", "-f", name, &a.sha])).await;
    }
    run(cwd, true, git(cwd, &["tag", name, &a.sha])).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn untracked_checkout_error_keeps_the_first_line() {
        let raw = "error: The following untracked working tree files would be overwritten by checkout:\n\tn.txt\nPlease move or remove them before you switch branches.\nAborting".to_string();
        assert_eq!(
            checkout_error(raw),
            "error: The following untracked working tree files would be overwritten by checkout:"
        );
    }

    fn sh(dir: &std::path::Path, args: &[&str]) {
        std::process::Command::new("git")
            .args(["-c", "user.name=t", "-c", "user.email=t@x", "-c", "commit.gpgsign=false"])
            .args(args)
            .current_dir(dir)
            .output()
            .unwrap();
    }

    #[tokio::test]
    async fn forced_tag_keeps_the_message_of_an_annotated_tag() {
        let dir = std::env::temp_dir().join(format!("gitneat-tag-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        sh(&dir, &["init", "-q", "-b", "main"]);
        std::fs::write(dir.join("f"), "a\n").unwrap();
        sh(&dir, &["add", "."]);
        sh(&dir, &["commit", "-q", "-m", "one"]);
        sh(&dir, &["tag", "-a", "v1", "-m", "release one\n\nbody line"]);
        sh(&dir, &["tag", "light"]);
        std::fs::write(dir.join("f"), "b\n").unwrap();
        sh(&dir, &["commit", "-q", "-am", "two"]);
        let cwd = dir.to_str().unwrap();
        let head = git(cwd, &["rev-parse", "HEAD"]).await.unwrap();
        let head = head.trim();
        for name in ["v1", "light"] {
            let args = json!({"sha": head, "annotated": false, "name": name, "force": true});
            create_tag(cwd, &args).await.unwrap();
        }
        let kind = git(cwd, &["cat-file", "-t", "v1"]).await.unwrap();
        assert_eq!(kind.trim(), "tag");
        let message = git(cwd, &["tag", "-l", "--format=%(contents)", "v1"]).await.unwrap();
        assert_eq!(message.trim_end(), "release one\n\nbody line");
        let target = git(cwd, &["rev-parse", "v1^{commit}"]).await.unwrap();
        assert_eq!(target.trim(), head);
        let kind = git(cwd, &["cat-file", "-t", "light"]).await.unwrap();
        assert_eq!(kind.trim(), "commit");
        let _ = std::fs::remove_dir_all(&dir);
    }
}

async fn delete_branch(cwd: &str, args: &Value) -> Res<Value> {
    let a: DeleteBranch = parse(args)?;
    let local = format!("refs/heads/{}", a.name);
    let sha = git(cwd, &["rev-parse", "--verify", "-q", &local])
        .await
        .map(|s| s.trim().to_string())
        .ok();
    let tracking = git(
        cwd,
        &["for-each-ref", "--format=%(upstream:short)", &local],
    )
    .await
    .map(|s| s.trim().to_string())
    .unwrap_or_default();
    let mut done = run(cwd, true, async {
        if a.force {
            git(cwd, &["branch", "-D", &a.name]).await?;
        } else if let Err(error) = git(cwd, &["branch", "-d", &a.name]).await {
            if error.contains("not fully merged") {
                return Err(needs_confirm("force-delete", &error));
            }
            return Err(error);
        }
        if a.also_remote
            && let Some(upstream) = a.upstream.as_deref().filter(|u| !u.is_empty())
        {
            let (remote, rest) = split_remote(upstream);
            git(cwd, &["push", remote, "--delete", rest]).await?;
        }
        Ok(())
    })
    .await?;
    if let Some(sha) = sha {
        let note = if tracking.is_empty() {
            format!("delete_branch: {} [{sha}]", a.name)
        } else {
            format!("delete_branch: {} {tracking} [{sha}]", a.name)
        };
        super::history::log_note(cwd, &note).await;
        let head = super::head_state(cwd).await;
        if head.head.is_some() {
            done["record"] = json!({
                "before": head,
                "after": head,
                "branch": {
                    "name": a.name,
                    "sha": sha,
                    "upstream": (!tracking.is_empty()).then_some(tracking),
                },
            });
        }
    }
    Ok(done)
}

async fn delete_remote_branch(cwd: &str, args: &Value) -> Res<Value> {
    let a: RemoteBranch = parse(args)?;
    let (remote, rest) = split_remote(&a.remote_branch);
    run(cwd, true, git(cwd, &["push", remote, "--delete", rest])).await
}

async fn rename_branch(cwd: &str, args: &Value) -> Res<Value> {
    let a: RenameBranch = parse(args)?;
    run(
        cwd,
        false,
        git(cwd, &["branch", "-m", &a.name, a.new_name.trim()]),
    )
    .await
}

async fn delete_tag(cwd: &str, args: &Value) -> Res<Value> {
    let a: DeleteTag = parse(args)?;
    match a.remote.as_deref().filter(|r| !r.is_empty()) {
        Some(remote) => {
            let tag = format!("refs/tags/{}", a.tag);
            run(cwd, true, git(cwd, &["push", remote, "--delete", &tag])).await
        }
        None => run(cwd, true, git(cwd, &["tag", "-d", &a.tag])).await,
    }
}

async fn remove_worktree(cwd: &str, args: &Value) -> Res<Value> {
    let a: RemoveWorktree = parse(args)?;
    run(cwd, true, async {
        if a.force {
            return git(cwd, &["worktree", "remove", "--force", "--force", &a.path]).await;
        }
        match git(cwd, &["worktree", "remove", &a.path]).await {
            Err(error) if error.contains("--force") || error.contains("remove -f") => {
                Err(needs_confirm("force-remove", &error))
            }
            other => other,
        }
    })
    .await
}

async fn lock_worktree(cwd: &str, args: &Value) -> Res<Value> {
    let a: LockWorktree = parse(args)?;
    let verb = if a.lock { "lock" } else { "unlock" };
    run(cwd, true, git(cwd, &["worktree", verb, &a.path])).await
}
