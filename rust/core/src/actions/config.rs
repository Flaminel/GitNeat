use super::{Res, git, parse, raw};
use serde::Deserialize;
use serde_json::{Map, Value, json};

#[derive(Deserialize)]
struct Keys {
    keys: Vec<String>,
}

#[derive(Deserialize)]
struct Values {
    values: Map<String, Value>,
}

pub async fn call(cwd: &str, name: &str, args: &Value) -> Option<Res<Value>> {
    Some(match name {
        "getConfig" => get(cwd, args).await,
        "setConfig" => set(cwd, args).await,
        "lfsInit" => git(cwd, &["lfs", "install", "--local"])
            .await
            .map(|_| json!({ "record": Value::Null })),
        _ => return None,
    })
}

pub async fn read(cwd: &str, key: &str) -> Option<String> {
    let out = raw(cwd, &["config", "--get", key], None, None).await;
    let value = out.stdout.trim();
    (out.code == 0 && !value.is_empty()).then(|| value.to_string())
}

async fn get(cwd: &str, args: &Value) -> Res<Value> {
    let a: Keys = parse(args)?;
    let mut out = Map::new();
    for key in &a.keys {
        out.insert(key.clone(), json!(read(cwd, key).await));
    }
    Ok(Value::Object(out))
}

async fn set(cwd: &str, args: &Value) -> Res<Value> {
    let a: Values = parse(args)?;
    for (key, value) in &a.values {
        match value.as_str() {
            Some(text) if !text.is_empty() => {
                git(cwd, &["config", key, text]).await?;
            }
            _ => {
                raw(cwd, &["config", "--unset", key], None, None).await;
            }
        }
    }
    Ok(json!({ "record": Value::Null }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn sets_reads_and_unsets_keys() {
        let dir = tempfile::tempdir().unwrap();
        let cwd = dir.path().to_str().unwrap();
        git(cwd, &["init", "-q"]).await.unwrap();
        call(
            cwd,
            "setConfig",
            &json!({"values": {"gitflow.branch.master": "main", "core.hooksPath": ".hooks"}}),
        )
        .await
        .unwrap()
        .unwrap();
        let got = call(
            cwd,
            "getConfig",
            &json!({"keys": ["gitflow.branch.master", "core.hooksPath", "gitflow.prefix.feature"]}),
        )
        .await
        .unwrap()
        .unwrap();
        assert_eq!(got["gitflow.branch.master"], "main");
        assert_eq!(got["core.hooksPath"], ".hooks");
        assert!(got["gitflow.prefix.feature"].is_null());
        call(
            cwd,
            "setConfig",
            &json!({"values": {"core.hooksPath": null}}),
        )
        .await
        .unwrap()
        .unwrap();
        assert_eq!(read(cwd, "core.hooksPath").await, None);
    }
}
