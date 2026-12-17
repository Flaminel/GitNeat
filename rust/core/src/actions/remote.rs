use super::{Res, git, head_state, needs_confirm, parse, run, split_remote};
use serde::Deserialize;
use serde_json::{Value, json};
use std::future::Future;

#[derive(Deserialize)]
struct FastForward {
    name: String,
    current: bool,
    target: String,
}

#[derive(Deserialize)]
struct PullBranch {
    name: String,
    current: bool,
    upstream: Option<String>,
}

#[derive(Deserialize)]
enum PullMode {
    #[serde(rename = "ff")]
    Ff,
    #[serde(rename = "ff-only")]
    FfOnly,
    #[serde(rename = "rebase")]
    Rebase,
    #[serde(rename = "fetch")]
    Fetch,
}

#[derive(Deserialize)]
struct Pull {
    mode: PullMode,
}

#[derive(Deserialize)]
struct Answer {
    remote: String,
    branch: String,
}

#[derive(Deserialize)]
struct Push {
    name: String,
    remote: Option<String>,
    upstream: Option<String>,
    answer: Option<Answer>,
    force: bool,
    #[serde(default)]
    hard: bool,
}

#[derive(Deserialize)]
struct PushTo {
    local: String,
    remote: String,
    branch: String,
}

#[derive(Deserialize)]
struct SetUpstream {
    remote: String,
    branch: String,
    name: String,
}

#[derive(Deserialize)]
struct PushTag {
    tag: String,
    remote: String,
}

#[derive(Deserialize)]
struct AddRemote {
    name: String,
    url: String,
    #[serde(default, rename = "pushUrl")]
    push_url: String,
}

#[derive(Deserialize)]
struct EditRemote {
    name: String,
    #[serde(rename = "newName")]
    new_name: String,
    url: String,
    #[serde(default, rename = "pushUrl")]
    push_url: String,
}

#[derive(Deserialize)]
struct Name {
    name: String,
}

pub async fn call(cwd: &str, name: &str, args: &Value) -> Option<Res<Value>> {
    Some(match name {
        "fastForward" => fast_forward(cwd, args).await,
        "pullBranch" => pull_branch(cwd, args).await,
        "pull" => pull(cwd, args).await,
        "push" => push(cwd, args).await,
        "pushTo" => push_to(cwd, args).await,
        "setUpstream" => set_upstream(cwd, args).await,
        "pushTag" => push_tag(cwd, args).await,
        "addRemote" => add_remote(cwd, args).await,
        "editRemote" => edit_remote(cwd, args).await,
        "remotePushUrl" => remote_push_url(cwd, args).await,
        "removeRemote" => remove_remote(cwd, args).await,
        "fetchRemote" => fetch_remote(cwd, args).await,
        _ => return None,
    })
}

async fn fast_forward(cwd: &str, args: &Value) -> Res<Value> {
    let a: FastForward = parse(args)?;
    if a.current {
        return run(cwd, true, git(cwd, &["merge", "--ff-only", &a.target])).await;
    }
    let spec = format!("{}:refs/heads/{}", a.target, a.name);
    run(cwd, true, git(cwd, &["fetch", ".", &spec])).await
}

async fn pulled(cwd: &str, rebase: bool, work: impl Future<Output = Res<String>>) -> Res<Value> {
    let before = head_state(cwd).await;
    let result = run(cwd, true, work).await;
    if let Err(error) = &result {
        let unmerged = git(cwd, &["diff", "--name-only", "--diff-filter=U"])
            .await
            .unwrap_or_default();
        if !unmerged.trim().is_empty() {
            return Err(conflict_text(rebase, error));
        }
        if error.contains("fast-forward") {
            return Err("Branch cannot be fast-forwarded".to_string());
        }
    }
    let mut done = result?;
    let after = head_state(cwd).await;
    let mut notice = "Pulled Successfully".to_string();
    if before.head == after.head {
        let upstream = git(cwd, &["rev-parse", "--abbrev-ref", "@{u}"])
            .await
            .unwrap_or_default();
        notice.push_str(&format!(
            "\n\nAlready Up-to-Date\nNo merge necessary. Branch {} was not moved.",
            upstream.trim()
        ));
    }
    done["notice"] = Value::from(notice);
    Ok(done)
}

fn conflict_text(rebase: bool, error: &str) -> String {
    let applied = error.lines().find(|l| l.contains("could not apply"));
    match applied {
        Some(line) if rebase => line.trim().to_string(),
        _ => "Has conflicts".to_string(),
    }
}

async fn pull_branch(cwd: &str, args: &Value) -> Res<Value> {
    let a: PullBranch = parse(args)?;
    if a.current {
        return pulled(cwd, false, git(cwd, &["pull", "--ff"])).await;
    }
    let Some(upstream) = a.upstream.as_deref().filter(|u| !u.is_empty()) else {
        return Err(format!("{} has no upstream.", a.name));
    };
    let (remote, rest) = split_remote(upstream);
    let spec = format!("{rest}:refs/heads/{}", a.name);
    let mut done = match git(cwd, &["fetch", remote, &spec]).await {
        Ok(_) => run(cwd, true, async { Ok(()) }).await?,
        Err(error) if error.contains("non-fast-forward") || error.contains("rejected") => {
            run(cwd, true, merge_other(cwd, &a.name, upstream)).await?
        }
        Err(error) => return Err(error),
    };
    done["notice"] = Value::from("Pulled Successfully");
    Ok(done)
}

async fn merge_other(cwd: &str, name: &str, upstream: &str) -> Res<()> {
    let dirty = !git(cwd, &["status", "--porcelain"]).await?.trim().is_empty();
    let back = match git(cwd, &["symbolic-ref", "-q", "--short", "HEAD"]).await {
        Ok(branch) => branch.trim().to_string(),
        Err(_) => git(cwd, &["rev-parse", "HEAD"]).await?.trim().to_string(),
    };
    if dirty {
        let message = format!("Auto stash before merge of \"{name}\" and \"{upstream}\"");
        git(cwd, &["stash", "push", "--include-untracked", "-m", &message]).await?;
    }
    let outcome = async {
        git(cwd, &["checkout", name]).await?;
        let merged = git(cwd, &["merge", "--no-edit", upstream]).await;
        if merged.is_err() {
            let _ = git(cwd, &["merge", "--abort"]).await;
        }
        git(cwd, &["checkout", &back]).await?;
        merged.map(|_| ())
    }
    .await;
    if dirty {
        git(cwd, &["stash", "pop"])
            .await
            .map_err(|_| "Could not apply stash".to_string())?;
    }
    outcome
}

fn prune_flag(args: &Value) -> &'static str {
    if args.get("prune").and_then(Value::as_bool).unwrap_or(true) {
        "--prune"
    } else {
        "--no-prune"
    }
}

fn recurse(args: &Value) -> bool {
    args.get("recurse")
        .and_then(Value::as_bool)
        .unwrap_or(false)
}

async fn pull(cwd: &str, args: &Value) -> Res<Value> {
    let a: Pull = parse(args)?;
    let mut flags: Vec<&str> = vec![prune_flag(args)];
    if recurse(args) {
        flags.push("--recurse-submodules");
    }
    match a.mode {
        PullMode::Fetch => {
            let mut argv = vec!["fetch", "--all"];
            argv.extend(flags);
            run(cwd, true, git(cwd, &argv)).await
        }
        PullMode::Rebase => {
            flags.extend(["--rebase", "--autostash"]);
            pulled(cwd, true, git(cwd, &pull_argv(&flags))).await
        }
        PullMode::Ff => {
            flags.push("--ff");
            pulled(cwd, false, git(cwd, &pull_argv(&flags))).await
        }
        PullMode::FfOnly => {
            flags.push("--ff-only");
            pulled(cwd, false, git(cwd, &pull_argv(&flags))).await
        }
    }
}

fn pull_argv<'a>(flags: &[&'a str]) -> Vec<&'a str> {
    let mut argv = vec!["pull"];
    argv.extend_from_slice(flags);
    argv
}

fn rejected(error: &str) -> bool {
    ["non-fast-forward", "fetch first", "Updates were rejected"]
        .iter()
        .any(|m| error.contains(m))
}

fn remote_changed(error: &str) -> bool {
    ["stale info", "fetch first"]
        .iter()
        .any(|m| error.contains(m))
}

async fn push(cwd: &str, args: &Value) -> Res<Value> {
    let a: Push = parse(args)?;
    let list: Vec<String> = if let Some(remote) = a.remote.as_deref().filter(|r| !r.is_empty()) {
        vec!["push".into(), remote.into(), a.name.clone()]
    } else if let Some(upstream) = a.upstream.as_deref().filter(|u| !u.is_empty()) {
        let (up, rest) = split_remote(upstream);
        vec!["push".into(), up.into(), format!("{}:{rest}", a.name)]
    } else if let Some(answer) = &a.answer {
        vec![
            "push".into(),
            "-u".into(),
            answer.remote.clone(),
            format!("{}:{}", a.name, answer.branch),
        ]
    } else {
        return Err("Push needs a remote.".into());
    };
    let plain: Vec<&str> = list.iter().map(String::as_str).collect();
    let mut forced = vec![plain[0], "--force-with-lease"];
    forced.extend(&plain[1..]);
    let mut hard = vec![plain[0], "--force"];
    hard.extend(&plain[1..]);
    run(cwd, true, async {
        if a.hard {
            return git(cwd, &hard).await;
        }
        let result = git(cwd, if a.force { &forced } else { &plain }).await;
        match result {
            Err(error) if remote_changed(&error) => {
                Err(needs_confirm("push-remote-changed", &error))
            }
            Err(error) if !a.force && rejected(&error) => Err(needs_confirm("push-behind", &error)),
            other => other,
        }
    })
    .await
}

async fn push_to(cwd: &str, args: &Value) -> Res<Value> {
    let a: PushTo = parse(args)?;
    let spec = format!("{}:{}", a.local, a.branch);
    run(cwd, true, git(cwd, &["push", &a.remote, &spec])).await
}

async fn set_upstream(cwd: &str, args: &Value) -> Res<Value> {
    let a: SetUpstream = parse(args)?;
    let remote_key = format!("branch.{}.remote", a.name);
    let merge_key = format!("branch.{}.merge", a.name);
    let merge = format!("refs/heads/{}", a.branch);
    run(cwd, true, async {
        git(cwd, &["config", &remote_key, &a.remote]).await?;
        git(cwd, &["config", &merge_key, &merge]).await
    })
    .await
}

async fn push_tag(cwd: &str, args: &Value) -> Res<Value> {
    let a: PushTag = parse(args)?;
    let tag = format!("refs/tags/{}", a.tag);
    run(cwd, true, git(cwd, &["push", &a.remote, &tag])).await
}

async fn add_remote(cwd: &str, args: &Value) -> Res<Value> {
    let a: AddRemote = parse(args)?;
    run(cwd, true, async {
        git(cwd, &["remote", "add", &a.name, &a.url]).await?;
        if !a.push_url.is_empty() && a.push_url != a.url {
            git(cwd, &["remote", "set-url", "--push", &a.name, &a.push_url]).await?;
        }
        git(cwd, &["fetch", &a.name]).await
    })
    .await
}

async fn edit_remote(cwd: &str, args: &Value) -> Res<Value> {
    let a: EditRemote = parse(args)?;
    run(cwd, true, async {
        let mut name = a.name.clone();
        if a.new_name != a.name {
            git(cwd, &["remote", "rename", &a.name, &a.new_name]).await?;
            name = a.new_name.clone();
        }
        git(cwd, &["remote", "set-url", &name, &a.url]).await?;
        if a.push_url.is_empty() || a.push_url == a.url {
            git(
                cwd,
                &["config", "--unset-all", &format!("remote.{name}.pushurl")],
            )
            .await
            .ok();
            Ok(String::new())
        } else {
            git(cwd, &["remote", "set-url", "--push", &name, &a.push_url]).await
        }
    })
    .await
}

async fn remote_push_url(cwd: &str, args: &Value) -> Res<Value> {
    let a: Name = parse(args)?;
    let url = git(cwd, &["remote", "get-url", "--push", &a.name]).await?;
    Ok(Value::from(url.trim()))
}

async fn remove_remote(cwd: &str, args: &Value) -> Res<Value> {
    let a: Name = parse(args)?;
    let pull = git(cwd, &["remote", "get-url", &a.name])
        .await
        .map(|s| s.trim().to_string())
        .ok();
    let push = git(cwd, &["remote", "get-url", "--push", &a.name])
        .await
        .map(|s| s.trim().to_string())
        .ok();
    let mut done = run(cwd, true, git(cwd, &["remote", "remove", &a.name])).await?;
    if let (Some(pull), Some(push)) = (pull, push) {
        super::history::log_note(cwd, &format!("remove_remote: {} {pull} {push}", a.name)).await;
        let head = super::head_state(cwd).await;
        if head.head.is_some() {
            done["record"] = json!({
                "before": head,
                "after": head,
                "remote": { "name": a.name, "pull": pull, "push": push },
            });
        }
    }
    Ok(done)
}

async fn fetch_remote(cwd: &str, args: &Value) -> Res<Value> {
    let a: Name = parse(args)?;
    let mut argv = vec!["fetch"];
    argv.push(prune_flag(args));
    if recurse(args) {
        argv.push("--recurse-submodules");
    }
    argv.push(&a.name);
    run(cwd, true, git(cwd, &argv)).await
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    #[test]
    fn prune_is_on_unless_the_argument_turns_it_off() {
        assert_eq!(super::prune_flag(&json!({})), "--prune");
        assert_eq!(super::prune_flag(&json!({"prune": true})), "--prune");
        assert_eq!(super::prune_flag(&json!({"prune": false})), "--no-prune");
    }
}
