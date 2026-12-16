use serde::Serialize;
use std::collections::{HashMap, VecDeque};
use std::process::Stdio;
use std::sync::Mutex;
use std::time::{Instant, SystemTime, UNIX_EPOCH};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::process::Command;

#[derive(Serialize, Debug, PartialEq)]
pub struct GitResult {
    pub code: i32,
    pub stdout: String,
    pub stderr: String,
}

const BLOCKED: [&str; 5] = [
    "--upload-pack",
    "--receive-pack",
    "--exec",
    "--exec-path",
    "--config-env",
];

pub fn blocked(args: &[String]) -> bool {
    if args.first().is_some_and(|a| a == "-c") {
        return true;
    }
    args.iter().any(|arg| {
        BLOCKED.iter().any(|b| {
            arg.strip_prefix(b)
                .is_some_and(|rest| rest.is_empty() || rest.starts_with('='))
        })
    })
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct LogEntry {
    pub time: u64,
    pub args: String,
    pub code: i32,
    pub ms: u64,
    pub stderr: String,
    pub read: bool,
}

const LOG_LIMIT: usize = 1000;
const READ_ONLY: [&str; 22] = [
    "status",
    "log",
    "rev-parse",
    "rev-list",
    "show",
    "diff",
    "diff-tree",
    "diff-index",
    "diff-files",
    "name-rev",
    "check-ignore",
    "for-each-ref",
    "cat-file",
    "ls-files",
    "ls-tree",
    "blame",
    "show-ref",
    "merge-base",
    "describe",
    "symbolic-ref",
    "reflog",
    "ls-remote",
];

static LOG: Mutex<VecDeque<LogEntry>> = Mutex::new(VecDeque::new());

pub fn is_read_only(args: &[String]) -> bool {
    let first = args.first().map(String::as_str).unwrap_or("");
    if first == "config" {
        return args
            .iter()
            .any(|a| a.starts_with("--get") || a == "-l" || a == "--list");
    }
    if first == "stash" || first == "worktree" {
        return args.get(1).is_some_and(|a| a == "list");
    }
    READ_ONLY.contains(&first)
}

fn record(args: &[String], result: &GitResult, started: Instant) {
    let time = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let mut stderr = result.stderr.clone();
    stderr.truncate(stderr.floor_char_boundary(2000));
    let entry = LogEntry {
        time,
        args: args.join(" "),
        code: result.code,
        ms: started.elapsed().as_millis() as u64,
        stderr,
        read: is_read_only(args),
    };
    if let Ok(mut log) = LOG.lock() {
        if log.len() >= LOG_LIMIT {
            log.pop_front();
        }
        log.push_back(entry);
    }
}

pub fn activity_log() -> Vec<LogEntry> {
    LOG.lock()
        .map(|l| l.iter().cloned().collect())
        .unwrap_or_default()
}

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const WINDOWS_CONFIG: [(&str, &str); 2] = [("core.fscache", "true"), ("core.preloadindex", "true")];

pub fn command(program: &str) -> Command {
    #[cfg(windows)]
    {
        let mut cmd = Command::new(program);
        cmd.creation_flags(CREATE_NO_WINDOW);
        cmd
    }
    #[cfg(not(windows))]
    {
        Command::new(program)
    }
}

pub async fn run_git(
    cwd: &str,
    args: &[String],
    env: Option<HashMap<String, String>>,
    input: Option<String>,
) -> GitResult {
    run_git_with(cwd, args, env, input, None).await
}

pub type Progress<'a> = &'a (dyn Fn(&str) + Sync);

async fn read_stderr(
    stream: Option<tokio::process::ChildStderr>,
    progress: Option<Progress<'_>>,
) -> Vec<u8> {
    let mut all = Vec::new();
    let Some(mut stream) = stream else {
        return all;
    };
    let mut chunk = [0u8; 4096];
    let mut line = Vec::new();
    while let Ok(n) = stream.read(&mut chunk).await {
        if n == 0 {
            break;
        }
        all.extend_from_slice(&chunk[..n]);
        for byte in &chunk[..n] {
            if *byte == b'\r' || *byte == b'\n' {
                if let (Some(report), false) = (progress, line.is_empty()) {
                    report(&String::from_utf8_lossy(&line));
                }
                line.clear();
            } else {
                line.push(*byte);
            }
        }
    }
    all
}

pub async fn run_git_with(
    cwd: &str,
    args: &[String],
    env: Option<HashMap<String, String>>,
    input: Option<String>,
    progress: Option<Progress<'_>>,
) -> GitResult {
    let started = Instant::now();
    let mut cmd = command("git");
    cmd.args(args)
        .current_dir(cwd)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_OPTIONAL_LOCKS", "0")
        .env("LC_ALL", "C");
    if cfg!(windows) {
        cmd.env("GIT_CONFIG_COUNT", WINDOWS_CONFIG.len().to_string());
        for (i, (key, value)) in WINDOWS_CONFIG.iter().enumerate() {
            cmd.env(format!("GIT_CONFIG_KEY_{i}"), key)
                .env(format!("GIT_CONFIG_VALUE_{i}"), value);
        }
    }
    let askpass = crate::askpass::begin();
    if let Some((_, vars)) = &askpass {
        cmd.envs(vars.iter().map(|(k, v)| (*k, v.as_str())));
    }
    cmd.envs(env.unwrap_or_default())
        .stdin(if input.is_some() {
            Stdio::piped()
        } else {
            Stdio::null()
        })
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut child = match cmd.spawn() {
        Ok(child) => child,
        Err(e) => {
            let failed = GitResult {
                code: 1,
                stdout: String::new(),
                stderr: format!("spawn git: {e}"),
            };
            record(args, &failed, started);
            return failed;
        }
    };
    if let (Some(text), Some(mut stdin)) = (input, child.stdin.take()) {
        tokio::spawn(async move {
            let _ = stdin.write_all(text.as_bytes()).await;
        });
    }
    let waited = if progress.is_some() {
        let mut stdout = child.stdout.take();
        let read_out = async {
            let mut buffer = Vec::new();
            if let Some(stream) = stdout.as_mut() {
                let _ = stream.read_to_end(&mut buffer).await;
            }
            buffer
        };
        let (out, err, status) = tokio::join!(
            read_out,
            read_stderr(child.stderr.take(), progress),
            child.wait()
        );
        status.map(|status| std::process::Output {
            status,
            stdout: out,
            stderr: err,
        })
    } else {
        child.wait_with_output().await
    };
    let result = match waited {
        Ok(out) => {
            let code = out.status.code().unwrap_or(1);
            let mut stderr = String::from_utf8_lossy(&out.stderr).into_owned();
            if stderr.is_empty() && code != 0 {
                stderr = format!("Command failed: git {}", args.join(" "));
            }
            GitResult {
                code,
                stdout: String::from_utf8_lossy(&out.stdout).into_owned(),
                stderr,
            }
        }
        Err(e) => GitResult {
            code: 1,
            stdout: String::new(),
            stderr: e.to_string(),
        },
    };
    if let Some((id, _)) = askpass {
        crate::askpass::end(id, result.code, &result.stderr);
    }
    record(args, &result, started);
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(list: &[&str]) -> Vec<String> {
        list.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn read_only_commands_are_marked() {
        assert!(is_read_only(&args(&["status", "--porcelain"])));
        assert!(is_read_only(&args(&["stash", "list"])));
        assert!(is_read_only(&args(&["diff-tree", "-r", "a", "b"])));
        assert!(is_read_only(&args(&["worktree", "list", "--porcelain"])));
        assert!(!is_read_only(&args(&["worktree", "add", "x"])));
        assert!(is_read_only(&args(&["config", "--get", "user.name"])));
        assert!(!is_read_only(&args(&["commit", "-m", "x"])));
        assert!(!is_read_only(&args(&["stash", "push"])));
    }

    #[test]
    fn blocks_command_running_options() {
        assert!(blocked(&args(&["-c", "core.pager=x", "log"])));
        assert!(blocked(&args(&["fetch", "--upload-pack=evil"])));
        assert!(blocked(&args(&["fetch", "--upload-pack"])));
        assert!(blocked(&args(&["--exec-path"])));
        assert!(!blocked(&args(&["log", "--execute"])));
        assert!(!blocked(&args(&["commit", "-m", "-c"])));
    }

    #[tokio::test]
    async fn runs_git_with_stdin_and_exit_code() {
        let dir = tempfile::tempdir().unwrap();
        let cwd = dir.path().to_str().unwrap();
        let ok = run_git(
            cwd,
            &args(&["hash-object", "--stdin"]),
            None,
            Some("hi\n".into()),
        )
        .await;
        assert_eq!(ok.code, 0);
        assert_eq!(ok.stdout, "45b983be36b73c0788dc9cbcb76cbb80fc7bb057\n");
        let bad = run_git(cwd, &args(&["rev-parse", "HEAD"]), None, None).await;
        assert_eq!(bad.code, 128);
        assert!(!bad.stderr.is_empty());
    }
}
