use super::config::read;
use super::{Res, git, parse, raw, run};
use serde::Deserialize;
use serde_json::{Value, json};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Branch {
    kind: String,
    name: String,
    #[serde(default)]
    rebase: bool,
    #[serde(default = "yes")]
    delete_branch: bool,
    #[serde(default)]
    tag_message: String,
    #[serde(default)]
    start_at_head: bool,
}

fn yes() -> bool {
    true
}

struct Flow {
    master: String,
    develop: String,
    feature: String,
    release: String,
    hotfix: String,
    version_tag: String,
}

impl Flow {
    fn prefix(&self, kind: &str) -> Res<&str> {
        match kind {
            "feature" => Ok(&self.feature),
            "release" => Ok(&self.release),
            "hotfix" => Ok(&self.hotfix),
            _ => Err(format!("Unknown Gitflow branch type {kind}")),
        }
    }
}

pub async fn call(cwd: &str, name: &str, args: &Value) -> Option<Res<Value>> {
    Some(match name {
        "gitflowInit" => init(cwd, args).await,
        "gitflowStart" => start(cwd, args).await,
        "gitflowFinish" => finish(cwd, args).await,
        _ => return None,
    })
}

async fn load(cwd: &str) -> Res<Flow> {
    let get = |key: &'static str| async move { read(cwd, key).await };
    let (master, develop, feature, release, hotfix) = tokio::join!(
        get("gitflow.branch.master"),
        get("gitflow.branch.develop"),
        get("gitflow.prefix.feature"),
        get("gitflow.prefix.release"),
        get("gitflow.prefix.hotfix"),
    );
    let version_tag = get("gitflow.prefix.versiontag").await;
    match (master, develop, feature, release, hotfix) {
        (Some(master), Some(develop), Some(feature), Some(release), Some(hotfix)) => Ok(Flow {
            master,
            develop,
            feature,
            release,
            hotfix,
            version_tag: version_tag.unwrap_or_default(),
        }),
        _ => Err("Gitflow is not initialized".into()),
    }
}

async fn exists(cwd: &str, branch: &str) -> bool {
    raw(
        cwd,
        &[
            "rev-parse",
            "-q",
            "--verify",
            &format!("refs/heads/{branch}"),
        ],
        None,
        None,
    )
    .await
    .code
        == 0
}

async fn init(cwd: &str, args: &Value) -> Res<Value> {
    let values = args.get("values").cloned().unwrap_or(Value::Null);
    let field = |key: &str| values.get(key).and_then(Value::as_str).unwrap_or("");
    let master = field("gitflow.branch.master");
    let develop = field("gitflow.branch.develop");
    if master.is_empty() || develop.is_empty() {
        return Err("Main and develop branch names are required".into());
    }
    if !exists(cwd, master).await {
        return Err(format!("Branch {master} does not exist"));
    }
    if !exists(cwd, develop).await {
        git(cwd, &["branch", develop, master]).await?;
    }
    let mut items = serde_json::Map::new();
    for key in [
        "gitflow.branch.master",
        "gitflow.branch.develop",
        "gitflow.prefix.feature",
        "gitflow.prefix.release",
        "gitflow.prefix.hotfix",
        "gitflow.prefix.versiontag",
    ] {
        items.insert(key.into(), json!(field(key)));
    }
    super::config::call(cwd, "setConfig", &json!({ "values": items }))
        .await
        .unwrap_or(Ok(Value::Null))?;
    Ok(json!({ "record": Value::Null }))
}

async fn start(cwd: &str, args: &Value) -> Res<Value> {
    let a: Branch = parse(args)?;
    let flow = load(cwd).await?;
    let base = if a.kind == "hotfix" {
        &flow.master
    } else {
        &flow.develop
    };
    if !exists(cwd, base).await {
        return Err(format!("{base} branch is required to start {}", a.kind));
    }
    let branch = format!("{}{}", flow.prefix(&a.kind)?, a.name);
    let from = if a.start_at_head { "HEAD" } else { base };
    run(cwd, true, git(cwd, &["checkout", "-b", &branch, from])).await
}

async fn merge(cwd: &str, into: &str, branch: &str) -> Res<()> {
    git(cwd, &["checkout", into]).await?;
    git(cwd, &["merge", "--no-ff", branch]).await?;
    Ok(())
}

async fn finish(cwd: &str, args: &Value) -> Res<Value> {
    let a: Branch = parse(args)?;
    let flow = load(cwd).await?;
    let branch = format!("{}{}", flow.prefix(&a.kind)?, a.name);
    if !exists(cwd, &branch).await {
        return Err(format!("No {} to finish", a.kind));
    }
    let develop_missing = !exists(cwd, &flow.develop).await;
    let master_missing = a.kind != "feature" && !exists(cwd, &flow.master).await;
    if develop_missing && master_missing {
        return Err(format!(
            "{} and {} branch required to finish {}",
            flow.master, flow.develop, a.kind
        ));
    }
    if develop_missing {
        return Err(format!(
            "{} branch is required to finish {}",
            flow.develop, a.kind
        ));
    }
    if master_missing {
        return Err(format!(
            "{} branch is required to finish {}",
            flow.master, a.kind
        ));
    }
    run(cwd, true, async {
        if a.kind == "feature" {
            if a.rebase {
                git(cwd, &["checkout", &branch]).await?;
                git(cwd, &["rebase", &flow.develop]).await?;
            }
            merge(cwd, &flow.develop, &branch).await?;
        } else {
            merge(cwd, &flow.master, &branch).await?;
            let tag = format!("{}{}", flow.version_tag, a.name);
            let message = if a.tag_message.is_empty() {
                &tag
            } else {
                &a.tag_message
            };
            git(cwd, &["tag", "-a", "-m", message, &tag]).await?;
            merge(cwd, &flow.develop, &tag).await?;
        }
        if a.delete_branch {
            git(cwd, &["branch", "-d", &branch]).await?;
        }
        Ok(())
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    async fn repo() -> tempfile::TempDir {
        let dir = tempfile::tempdir().unwrap();
        let cwd = dir.path().to_str().unwrap();
        git(cwd, &["init", "-q", "-b", "main"]).await.unwrap();
        git(cwd, &["config", "user.email", "t@example.com"])
            .await
            .unwrap();
        git(cwd, &["config", "user.name", "T"]).await.unwrap();
        git(cwd, &["commit", "-q", "--allow-empty", "-m", "base"])
            .await
            .unwrap();
        dir
    }

    fn defaults() -> Value {
        json!({"values": {
            "gitflow.branch.master": "main",
            "gitflow.branch.develop": "develop",
            "gitflow.prefix.feature": "feature/",
            "gitflow.prefix.release": "release/",
            "gitflow.prefix.hotfix": "hotfix/",
            "gitflow.prefix.versiontag": "v",
        }})
    }

    #[tokio::test]
    async fn start_requires_initialization() {
        let dir = repo().await;
        let cwd = dir.path().to_str().unwrap();
        let err = start(cwd, &json!({"kind": "feature", "name": "a"})).await;
        assert_eq!(err, Err("Gitflow is not initialized".to_string()));
    }

    #[tokio::test]
    async fn feature_starts_from_develop_and_finishes_into_it() {
        let dir = repo().await;
        let cwd = dir.path().to_str().unwrap();
        init(cwd, &defaults()).await.unwrap();
        assert!(exists(cwd, "develop").await);
        start(cwd, &json!({"kind": "feature", "name": "a"}))
            .await
            .unwrap();
        git(cwd, &["commit", "-q", "--allow-empty", "-m", "work"])
            .await
            .unwrap();
        finish(cwd, &json!({"kind": "feature", "name": "a"}))
            .await
            .unwrap();
        assert!(!exists(cwd, "feature/a").await);
        let log = git(cwd, &["log", "--format=%s", "develop"]).await.unwrap();
        assert!(log.contains("work"));
        assert!(log.contains("Merge branch 'feature/a'"));
    }

    #[tokio::test]
    async fn finish_names_the_missing_branch() {
        let dir = repo().await;
        let cwd = dir.path().to_str().unwrap();
        init(cwd, &defaults()).await.unwrap();
        start(cwd, &json!({"kind": "hotfix", "name": "a"}))
            .await
            .unwrap();
        git(cwd, &["branch", "-D", "develop"]).await.unwrap();
        let err = finish(cwd, &json!({"kind": "hotfix", "name": "a"})).await;
        assert_eq!(
            err,
            Err("develop branch is required to finish hotfix".to_string())
        );
    }

    #[tokio::test]
    async fn release_tags_and_merges_into_main_and_develop() {
        let dir = repo().await;
        let cwd = dir.path().to_str().unwrap();
        init(cwd, &defaults()).await.unwrap();
        start(cwd, &json!({"kind": "release", "name": "1.0"}))
            .await
            .unwrap();
        git(cwd, &["commit", "-q", "--allow-empty", "-m", "bump"])
            .await
            .unwrap();
        finish(cwd, &json!({"kind": "release", "name": "1.0"}))
            .await
            .unwrap();
        let tags = git(cwd, &["tag"]).await.unwrap();
        assert_eq!(tags.trim(), "v1.0");
        let main = git(cwd, &["log", "--format=%s", "main"]).await.unwrap();
        let develop = git(cwd, &["log", "--format=%s", "develop"]).await.unwrap();
        assert!(main.contains("bump"));
        assert!(develop.contains("bump"));
    }
}

#[cfg(test)]
mod option_tests {
    use super::*;

    #[tokio::test]
    async fn keeps_the_branch_when_delete_is_off() {
        let dir = tempfile::tempdir().unwrap();
        let cwd = dir.path().to_str().unwrap();
        git(cwd, &["init", "-q", "-b", "main"]).await.unwrap();
        git(cwd, &["config", "user.email", "t@example.com"])
            .await
            .unwrap();
        git(cwd, &["config", "user.name", "T"]).await.unwrap();
        git(cwd, &["commit", "-q", "--allow-empty", "-m", "base"])
            .await
            .unwrap();
        let values = json!({"values": {
            "gitflow.branch.master": "main",
            "gitflow.branch.develop": "develop",
            "gitflow.prefix.feature": "feature/",
            "gitflow.prefix.release": "release/",
            "gitflow.prefix.hotfix": "hotfix/",
            "gitflow.prefix.versiontag": "",
        }});
        init(cwd, &values).await.unwrap();
        start(
            cwd,
            &json!({"kind": "feature", "name": "a", "startAtHead": true}),
        )
        .await
        .unwrap();
        finish(
            cwd,
            &json!({"kind": "feature", "name": "a", "deleteBranch": false}),
        )
        .await
        .unwrap();
        assert!(exists(cwd, "feature/a").await);
    }
}
