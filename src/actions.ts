import { gitneat } from "./api";
import { Commit, DETACHED_REF, DiffSource, GitError, Operation, pullRequestUrl, Ref, RepoData, remoteWebUrl, samePath, Submodule, stashParts } from "./repo";
import { loadGitflow } from "./gitflow";
import { Field, Layout, Ui } from "./ui";
import { pendingText, resetPending, setPending } from "./pendingMessage";

export type TodoAction = "pick" | "reword" | "squash" | "fixup" | "drop";

export interface TodoEntry {
  sha: string;
  subject: string;
  action: TodoAction;
  message?: string;
}

export interface Ctx {
  cwd: string;
  data: RepoData;
  ui: Ui;
  refresh(): void;
  openTab(path: string): void;
  openInEditor(path: string): void;
  openRebase(base: string | null, entries: TodoEntry[], branch?: string): void;
  askRefName(sha: string, kind: "branch" | "tag"): Promise<string | null>;
  compareWip(sha: string): void;
  toggleHidden(full: string): void;
  setHidden(fulls: string[], hide: boolean): void;
  setSolo(fulls: string[], on: boolean): void;
  toggleSolo(full: string): void;
  hidden: string[];
  solo: string[];
  record(entry: UndoEntry): void;
  prune: boolean;
  autoUpdateSubmodules: boolean;
  commitDefaults: { push: boolean; skipHooks: boolean; squash?: boolean };
  layout: Layout;
  setLayout(key: string, value: number | boolean | string): void;
}

export interface HeadState {
  head: string | null;
  branch: string | null;
}

export interface UndoEntry {
  label: string;
  before: HeadState;
  after: HeadState;
  discard?: { sha: string; paths: string[] };
  restore?: string;
  branch?: { name: string; sha: string; upstream?: string | null };
  remote?: { name: string; pull: string; push: string };
}

const short = (sha: string) => sha.slice(0, 7);

interface Plan {
  base: string | null;
  entries: TodoEntry[];
}

interface Done {
  record: { before: HeadState; after: HeadState; discard?: { sha: string; paths: string[] }; restore?: string; branch?: UndoEntry["branch"]; remote?: UndoEntry["remote"] } | null;
  toast?: string;
  notice?: string;
  message?: { summary: string; description: string };
}

async function act<T = Done>(cwd: string, name: string, args: unknown): Promise<T> {
  try {
    return (await gitneat().action(cwd, name, args)) as T;
  } catch (error) {
    throw new GitError(error instanceof Error ? error.message : String(error));
  }
}

const failTitle = (label: string) => /^Push /.test(label) ? `Push Failed: ${label.slice(5)}` : /^(Apply|Pop) stash/.test(label) ? "Error Applying Stash" : /^Finish (feature|release|hotfix) /.test(label) ? label.replace(/^Finish/, "Failed to finish") : `${label.replace(/^(Checkout|Merge|Pull|Fetch|Rebase|Reset|Cherry pick|Revert|Undo|Redo|Continue|Abort) .+$/, "$1")} Failed`;

const SUBMODULE_SYNC = /^(Pull|Checkout|Merge|Rebase|Reset|Cherry|Revert|Apply|Pop|Continue|Skip|Abort)/;

export async function syncSubmodules(ctx: Ctx): Promise<void> {
  if (ctx.autoUpdateSubmodules && ctx.data.submodules.length) {
    await ctx.ui.task("Updating submodule", () => act(ctx.cwd, "submoduleUpdateAll", {}), "Error updating submodules");
  }
}

async function runNative(ctx: Ctx, label: string, fn: () => Promise<Done>): Promise<boolean> {
  const box: { done?: Done } = {};
  const ok = await ctx.ui.task(
    label,
    async () => {
      try {
        box.done = await fn();
      } catch (error) {
        if (/^(Merge|Rebase|Cherry pick|Revert|Finish (feature|release|hotfix))( |$)/.test(label) && error instanceof Error && /CONFLICT|Automatic merge failed|could not apply|could not revert|^Command failed: git (merge|cherry-pick|revert)/.test(error.message)) {
          throw new GitError("There are merge conflicts that need to be resolved");
        }
        throw error;
      }
    },
    failTitle(label),
  );
  if (ok && box.done?.record) {
    ctx.record({ label, ...box.done.record });
  }
  if (ok && box.done?.notice) {
    for (const note of box.done.notice.split("\n\n")) {
      const [title, ...text] = note.split("\n");
      ctx.ui.toast(text.join("\n"), title.startsWith("Already") ? "info" : "success", title);
    }
  }
  if (ok && !/submodule/i.test(label) && (box.done?.record || SUBMODULE_SYNC.test(label))) {
    await syncSubmodules(ctx);
  }
  ctx.refresh();
  return ok;
}

const RECURSE = ["pull", "pullBranch", "fetchRemote", "reset"];

const go = (ctx: Ctx, label: string, name: string, args: unknown) =>
  runNative(ctx, label, () => act(ctx.cwd, name, RECURSE.includes(name) ? { ...(args as object), recurse: ctx.autoUpdateSubmodules } : args));

const needsConfirm = (error: unknown, kind: string) => error instanceof Error && error.message.startsWith(`needs-confirm:${kind}:`);

async function forceable(ctx: Ctx, name: string, args: object, kind: string, ask: () => Promise<boolean>): Promise<Done> {
  try {
    return await act(ctx.cwd, name, { ...args, force: false });
  } catch (error) {
    if (!needsConfirm(error, kind)) {
      throw error;
    }
    return (await ask()) ? act(ctx.cwd, name, { ...args, force: true }) : { record: null };
  }
}

const confirmForceDelete = () => Promise.resolve(true);

export type PullMode = "ff" | "ff-only" | "rebase" | "fetch";

export const PULL_OPTIONS: { mode: PullMode; label: string }[] = [
  { mode: "fetch", label: "Fetch All" },
  { mode: "ff", label: "Pull (fast-forward if possible)" },
  { mode: "ff-only", label: "Pull (fast-forward only)" },
  { mode: "rebase", label: "Pull (rebase)" },
];

const FORCE_WARNING = "Force push is a destructive action and cannot be undone. Are you sure?";
const SKIP_FORCE_WARNING = "push.skipForceWarning";
const PUSH_RETRIES = 4;

export const pullDefault = (ctx: Ctx): PullMode => {
  const stored = ctx.layout["pull.default"];
  return PULL_OPTIONS.some((o) => o.mode === stored) ? (stored as PullMode) : "ff";
};

async function choosePullMode(ctx: Ctx): Promise<PullMode | null> {
  const mode = pullDefault(ctx);
  if (mode !== "fetch") {
    return mode;
  }
  const options = PULL_OPTIONS.filter((o) => o.mode !== "fetch");
  const answer = await ctx.ui.choose("", options.map((o) => ({ label: o.label, value: o.mode })));
  return answer ? (answer.choice as PullMode) : null;
}

async function confirmForce(ctx: Ctx, skippable: boolean): Promise<boolean> {
  if (skippable && ctx.layout[SKIP_FORCE_WARNING] === true) {
    return true;
  }
  const fields: Field[] = skippable ? [{ name: "skip", label: "Don't ask again", kind: "checkbox" }] : [];
  const answer = await ctx.ui.bar(FORCE_WARNING, [{ label: "Force Push", value: "force", danger: true }], fields);
  if (!answer) {
    return false;
  }
  if (skippable && answer.skip === "true") {
    ctx.setLayout(SKIP_FORCE_WARNING, true);
  }
  return true;
}

export interface ExternalUndo extends UndoEntry {
  detail: string;
}

export interface UnsupportedUndo {
  unsupported: string;
}

export const lastCommit = (cwd: string): Promise<ExternalUndo | UnsupportedUndo | null> => act<ExternalUndo | UnsupportedUndo | null>(cwd, "lastCommit", {});

export const friendlyEntry = (entry: UndoEntry): string => {
  const name = (state: HeadState) => state.branch ?? short(state.head ?? "");
  const detail = (entry as Partial<ExternalUndo>).detail;
  if (detail) {
    return detail;
  }
  if (entry.branch) {
    return entry.branch.upstream ? `Delete branch "${entry.branch.name}" tracking "${entry.branch.upstream}"` : `Delete branch "${entry.branch.name}"`;
  }
  if (entry.remote) {
    return `Remove remote "${entry.remote.name}"`;
  }
  const paths = entry.discard?.paths ?? [];
  if (paths.length === 1) {
    return `Discard "${paths[0]}"`;
  }
  if (paths.length > 1) {
    return `Discard "${paths[0]}" and ${paths.length - 1} other file(s)`;
  }
  if (/^Rebase/.test(entry.label) && entry.before.head) {
    return `Rebase from "${entry.before.head}"`;
  }
  return /^Checkout /.test(entry.label) ? `Checkout from "${name(entry.before)}" to "${name(entry.after)}"` : entry.label;
};

export async function undo(ctx: Ctx, entry: UndoEntry): Promise<boolean> {
  const ok = await ctx.ui.task(`Undo ${entry.label}`, () => act(ctx.cwd, "undo", { entry }));
  if (ok) {
    ctx.ui.toast(friendlyEntry(entry), "success", "Undo Successful");
    await syncSubmodules(ctx);
  }
  ctx.refresh();
  return ok;
}

export async function redo(ctx: Ctx, entry: UndoEntry): Promise<boolean> {
  const ok = await ctx.ui.task(`Redo ${entry.label}`, () => act(ctx.cwd, "redo", { entry }));
  if (ok) {
    ctx.ui.toast(friendlyEntry(entry), "success", "Redo Successful");
    await syncSubmodules(ctx);
  }
  ctx.refresh();
  return ok;
}

const checkoutDone = (ctx: Ctx, name: string, ok: boolean): boolean => {
  if (ok) {
    ctx.ui.toast(`refs/heads/${name}`, "success", "Checkout Successful");
  }
  return ok;
};

export const checkoutRef = (ctx: Ctx, name: string) =>
  go(ctx, `Checkout ${name}`, "checkoutRef", { name }).then((ok) => (ctx.data.refs.some((r) => r.kind === "local" && r.name === name) ? checkoutDone(ctx, name, ok) : ok));

export const checkoutCommit = (ctx: Ctx, sha: string) =>
  go(ctx, `Checkout ${short(sha)}`, "checkoutCommit", { sha }).then((ok) => {
    if (ok) {
      ctx.ui.toast(sha, "success", "Checkout Successful");
    }
    return ok;
  });

export const autoFetch = (cwd: string, prune: boolean, recurse: boolean): Promise<boolean> =>
  act(cwd, "pull", { mode: "fetch", prune, recurse }).then(
    () => true,
    () => false,
  );

interface RemoteChoice {
  mode: "create" | "reset";
  newName?: string;
}

async function askRemoteChoice(ctx: Ctx, local: string, inWorktree: boolean): Promise<RemoteChoice | null> {
  const choices = [
    { label: inWorktree ? "Open Worktree and create Branch Here" : "Create Branch Here", value: "create" },
    { label: inWorktree ? "Open Worktree and reset Local to Here" : "Reset Local to Here", value: "reset", danger: true },
  ];
  const fields: Field[] = [{ name: "newName", label: "", placeholder: "branch name", ref: true }];
  for (;;) {
    const answer = await ctx.ui.choose(`A local '${local}' already exists${inWorktree ? " in a worktree" : ""}.`, choices, fields);
    if (!answer) {
      return null;
    }
    if (answer.choice === "reset") {
      return { mode: "reset" };
    }
    if (answer.newName?.trim()) {
      return { mode: "create", newName: answer.newName };
    }
  }
}

export async function checkoutRemote(ctx: Ctx, remoteBranch: string): Promise<void> {
  const local = remoteBranch.split("/").slice(1).join("/");
  const localRef = ctx.data.refs.find((r) => r.kind === "local" && r.name === local);
  const holder = localRef?.worktree && !samePath(localRef.worktree, ctx.cwd) ? localRef.worktree : null;
  const cwd = holder ?? ctx.cwd;
  const base = { remoteBranch, localExists: Boolean(localRef), inWorktree: Boolean(holder) };
  let choice: RemoteChoice | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const box: { pending: boolean } = { pending: false };
    const ok = await ctx.ui.task(
      `Checkout ${remoteBranch}`,
      async () => {
        try {
          const done = await act(cwd, "checkoutRemote", { ...base, ...choice });
          if (!holder && done.record) {
            ctx.record({ label: `Checkout ${remoteBranch}`, ...done.record });
          }
        } catch (error) {
          if (!needsConfirm(error, "remote-diverged")) {
            throw error;
          }
          box.pending = true;
        }
      },
      "Checkout Failed",
    );
    ctx.refresh();
    if (!ok) {
      return;
    }
    if (!box.pending) {
      if (holder) {
        ctx.openTab(holder);
      }
      return;
    }
    choice = await askRemoteChoice(ctx, local, Boolean(holder));
    if (!choice) {
      return;
    }
  }
}

export function openRef(ctx: Ctx, ref: Ref): Promise<unknown> | void {
  if (ref.full === DETACHED_REF) {
    return;
  }
  if (ref.kind === "remote") {
    return checkoutRemote(ctx, ref.name);
  }
  if (ref.kind !== "local") {
    return checkoutCommit(ctx, ref.sha);
  }
  if (ref.worktree && !samePath(ref.worktree, ctx.cwd)) {
    return ctx.openTab(ref.worktree);
  }
  return checkoutRef(ctx, ref.name);
}

export async function createBranch(ctx: Ctx, from: string): Promise<void> {
  const name = await ctx.askRefName(from, "branch");
  if (name) {
    checkoutDone(ctx, name, await go(ctx, "Create branch", "createBranch", { name, from }));
  }
}

export async function createWorktree(ctx: Ctx, from: string, branch?: string): Promise<void> {
  const dir = await gitneat().pickDirectory();
  if (!dir) {
    return;
  }
  const fields = branch ? [] : [{ name: "name", label: "New branch name (empty for detached HEAD)", ref: true }];
  const v = fields.length ? await ctx.ui.prompt("Create worktree", fields, "Create worktree") : {};
  if (!v) {
    return;
  }
  if (await go(ctx, "Create worktree", "createWorktree", { dir, name: v.name, branch, from })) {
    ctx.openTab(dir);
  }
}

export async function addWorktree(ctx: Ctx): Promise<void> {
  const v = await ctx.ui.prompt(
    "Create Worktree",
    [
      { name: "ref", label: "Reference to checkout", kind: "select", options: ["", ...ctx.data.refs.map((r) => r.name)], required: true },
      { name: "name", label: "Worktree branch to create", ref: true },
      { name: "dir", label: "Working directory", browse: true, required: true },
    ],
    "Create Worktree",
    undefined,
    true,
  );
  if (!v?.ref.trim() || !v.dir.trim()) {
    return;
  }
  const dir = v.dir.trim();
  if (await go(ctx, "Create worktree", "createWorktree", { dir, name: v.name, from: v.ref.trim() })) {
    ctx.openTab(dir);
  }
}

export async function cherryPick(ctx: Ctx, commit: Commit): Promise<boolean> {
  const answer = await ctx.ui.bar("Do you want to immediately commit the cherry picked changes?", [
    { label: "Yes", value: "yes" },
    { label: "No", value: "no" },
  ]);
  if (!answer) {
    return false;
  }
  return go(ctx, "Cherry pick", "cherryPick", { sha: commit.sha, parents: commit.parents.length, commit: answer.choice === "yes" });
}

export async function revert(ctx: Ctx, commit: Commit): Promise<boolean> {
  const answer = await ctx.ui.bar("Do you want to immediately commit the reverted changes?", [
    { label: "Yes", value: "yes" },
    { label: "No", value: "no" },
  ]);
  if (!answer) {
    return false;
  }
  return go(ctx, "Revert", "revert", { sha: commit.sha, parents: commit.parents.length, commit: answer.choice === "yes" });
}

export async function reset(ctx: Ctx, mode: "soft" | "mixed" | "hard", sha: string): Promise<void> {
  const subject = ctx.data.commits.find((c) => c.sha === sha)?.subject;
  await go(ctx, subject ? `Reset to "${subject}"` : "Reset", "reset", { mode, sha });
}

export async function createTag(ctx: Ctx, sha: string, annotated: boolean): Promise<void> {
  const name = await ctx.askRefName(sha, "tag");
  if (!name) {
    return;
  }
  let message: string | undefined;
  if (annotated) {
    const v = await ctx.ui.bar("Message:", [{ label: "Submit", value: "submit" }], [{ name: "message", label: "Message", placeholder: "Annotation message", required: true }]);
    if (!v) {
      return;
    }
    message = v.message;
  }
  if (await go(ctx, "Create tag", "createTag", { sha, annotated, name, message })) {
    ctx.ui.toast(`refs/tags/${name}`, "success", annotated ? "Annotated Successfully" : "Created Successfully");
  }
}

export type FlowKind = "feature" | "release" | "hotfix";

const FLOW_TITLE: Record<FlowKind, string> = { feature: "Feature", release: "Release", hotfix: "Hotfix" };

export async function gitflowStart(ctx: Ctx, kind: FlowKind): Promise<void> {
  const flow = await loadGitflow(ctx.cwd);
  if (!flow) {
    return;
  }
  const develop = flow["gitflow.branch.develop"];
  const fields: Field[] = [{ name: "name", label: "Name", placeholder: flow[`gitflow.prefix.${kind}`] }];
  if (kind === "feature") {
    fields.push({ name: "from", label: "Start at", kind: "select", options: [`Latest ${develop}`, "Current branch"] });
  }
  const v = await ctx.ui.prompt(`Start ${FLOW_TITLE[kind]}`, fields, `Start ${FLOW_TITLE[kind]}`);
  const name = v?.name.trim();
  if (!v || !name) {
    return;
  }
  const label = `Start ${kind}`;
  if (await go(ctx, label, "gitflowStart", { kind, name, startAtHead: v.from === "Current branch" })) {
    ctx.ui.toast(`Started ${kind}: '${name}'`, "success");
  }
}

export async function gitflowFinish(ctx: Ctx, branch: string): Promise<void> {
  const flow = await loadGitflow(ctx.cwd);
  const kind = (["feature", "release", "hotfix"] as FlowKind[]).find((k) => flow && branch.startsWith(flow[`gitflow.prefix.${k}`]));
  if (!flow || !kind) {
    return;
  }
  const fields: Field[] = [];
  if (kind === "feature") {
    fields.push({ name: "rebase", label: `Rebase on ${flow["gitflow.branch.develop"]}`, kind: "checkbox" });
  } else {
    fields.push({ name: "tagMessage", label: "Tag message", placeholder: "tag message" });
  }
  fields.push({ name: "deleteBranch", label: "Delete branch", kind: "checkbox", value: "true" });
  const v = await ctx.ui.prompt(`Finish ${branch}`, fields, `Finish ${FLOW_TITLE[kind]}`);
  if (!v) {
    return;
  }
  const name = branch.slice(flow[`gitflow.prefix.${kind}`].length);
  const args = { kind, name, rebase: v.rebase === "true", deleteBranch: v.deleteBranch === "true", tagMessage: v.tagMessage ?? "" };
  if (await go(ctx, `Finish ${kind} '${name}'`, "gitflowFinish", args)) {
    ctx.ui.toast(`Finished ${kind}: '${name}'`, "success");
  }
}

export async function annotateTag(ctx: Ctx, ref: Ref): Promise<void> {
  const v = await ctx.ui.prompt(`Annotate ${ref.name}`, [{ name: "message", label: "Message", kind: "textarea" } as never], "Annotate tag");
  if (!v) {
    return;
  }
  await go(ctx, "Annotate tag", "createTag", { sha: ref.sha, annotated: true, name: ref.name, message: v.message, force: true });
}

export async function deleteBranch(ctx: Ctx, ref: Ref, alsoRemote = false): Promise<void> {
  const both = alsoRemote && !!ref.upstream;
  const message = both
    ? `This is a destructive operation, are you sure you want to delete "${ref.name}" at this node, including remotes?`
    : `This is a destructive operation, are you sure you want to delete "${ref.name}"?`;
  if (!(await ctx.ui.banner(message, "Delete", "Cancel", true))) {
    return;
  }
  const ok = await runNative(ctx, "Delete branch", () =>
    forceable(ctx, "deleteBranch", { name: ref.name, upstream: ref.upstream, alsoRemote }, "force-delete", confirmForceDelete),
  );
  if (ok) {
    if (both) {
      ctx.ui.toast("", "success", `Deleted: refs/remotes/${ref.upstream}`);
    }
    ctx.ui.toast("", "success", `Deleted: ${ref.full}`);
  }
}

function deleteCurrentFailed(ctx: Ctx, ref: Ref): void {
  ctx.ui.toast("Cannot delete currently checked out branch. Switch branches first.", "error", `Delete Failed: ${ref.full}`);
}

export async function deleteRef(ctx: Ctx, ref: Ref): Promise<void> {
  if (ref.current) {
    deleteCurrentFailed(ctx, ref);
    return;
  }
  if (ref.kind === "local") {
    await deleteBranch(ctx, ref);
    return;
  }
  await deleteRemoteBranch(ctx, ref.name);
}

export async function deleteRefs(ctx: Ctx, group: Ref[]): Promise<void> {
  const current = group.find((r) => r.current);
  if (current) {
    deleteCurrentFailed(ctx, current);
    return;
  }
  const local = group.find((r) => r.kind === "local");
  const message = local
    ? `This is a destructive operation, are you sure you want to delete "${local.name}" at this node, including remotes?`
    : `This is a destructive operation, are you sure you want to delete "${group[0].name}"?`;
  if (!(await ctx.ui.banner(message, "Delete", "Cancel", true))) {
    return;
  }
  const ordered = [...group.filter((r) => r.kind !== "local"), ...group.filter((r) => r.kind === "local")];
  await ctx.ui.task(
    "Delete branches",
    async () => {
      for (const r of ordered) {
        if (r.kind === "local") {
          await act(ctx.cwd, "deleteBranch", { name: r.name, upstream: r.upstream, alsoRemote: false, force: true });
        } else {
          await act(ctx.cwd, "deleteRemoteBranch", { remoteBranch: r.name });
        }
        ctx.ui.toast("", "success", `Deleted: ${r.full}`);
      }
    },
    failTitle("Delete branches"),
  );
  ctx.refresh();
}

export async function deleteBranches(ctx: Ctx, refs: Ref[], folder?: string): Promise<boolean> {
  const n = refs.length;
  const message = folder
    ? `This is a destructive operation, are you sure you want to delete ${n === 1 ? "1 local branch" : `${n} local branches`} in "${folder}"?`
    : `This is a destructive operation, are you sure you want to delete ${n} local branches?`;
  if (!(await ctx.ui.confirm("Delete branches", message, "Delete", true))) {
    return false;
  }
  const deleted: string[] = [];
  const ok = await ctx.ui.task(
    "Delete branches",
    async () => {
      for (const ref of refs) {
        try {
          await act(ctx.cwd, "deleteBranch", { name: ref.name, upstream: ref.upstream, alsoRemote: false, force: true });
          deleted.push(ref.name);
        } catch {
          continue;
        }
      }
    },
    failTitle("Delete branches"),
  );
  if (ok && deleted.length) {
    ctx.ui.toast(deleted.length === 1 ? `Deleted: ${deleted[0]}` : `Deleted ${deleted.length} branches`, "success");
  }
  ctx.refresh();
  return true;
}

export async function deleteRemoteBranch(ctx: Ctx, remoteBranch: string): Promise<void> {
  const ok = await ctx.ui.banner(`This is a destructive operation, are you sure you want to delete "${remoteBranch}"?`, "Delete", "Cancel", true);
  if (ok && (await go(ctx, "Delete remote branch", "deleteRemoteBranch", { remoteBranch }))) {
    ctx.ui.toast(`Deleted: refs/remotes/${remoteBranch}`, "success");
  }
}

export async function renameBranch(ctx: Ctx, name: string): Promise<void> {
  const v = await ctx.ui.bar(`Rename '${name}' to:`, [{ label: "Submit", value: "submit" }], [{ name: "name", label: "", value: name }]);
  if (v?.name.trim() && v.name.trim() !== name) {
    if (await go(ctx, "Rename branch", "renameBranch", { name, newName: v.name.trim() })) {
      ctx.ui.toast(`${name} to ${v.name.trim()}`, "success", "Rename Successful");
    }
  }
}

export async function merge(ctx: Ctx, name: string, noFf = false): Promise<boolean> {
  const squash = !!ctx.commitDefaults.squash;
  let message: Done["message"];
  const ok = await runNative(ctx, `Merge ${name}`, async () => {
    const done = await act(ctx.cwd, "merge", { name, noFf, squash });
    message = done.message;
    return done;
  });
  if (ok && squash) {
    setPending(ctx.cwd, message ?? { summary: `Squash merge ${name} into ${ctx.data.branch ?? "HEAD"}`, description: "" });
  }
  if (ok && !squash) {
    ctx.ui.toast(`${name} into ${ctx.data.branch ?? "HEAD"}`, "success", "Merged");
  }
  return ok;
}

const backTo = (ctx: Ctx) => ctx.data.branch ?? ctx.data.head ?? "HEAD";

export async function mergeInto(ctx: Ctx, name: string, target: string): Promise<boolean> {
  const back = backTo(ctx);
  const squash = !!ctx.commitDefaults.squash;
  let message: Done["message"];
  const ok = await runNative(ctx, `Merge ${name} into ${target}`, async () => {
    const done = await act(ctx.cwd, "mergeInto", { name, target, back, stash: ctx.data.status.length > 0, squash });
    message = done.message;
    return done;
  });
  if (ok && squash) {
    setPending(ctx.cwd, message ?? { summary: `Squash merge ${name} into ${target}`, description: "" });
  }
  if (ok && !squash) {
    ctx.ui.toast(`${name} into ${target}`, "success", "Merged");
  }
  if (!ok && (await act<boolean>(ctx.cwd, "mergeInProgress", {}))) {
    const question = `Merge conflicts detected. To proceed with the merge, you must stash any changes and checkout branch ${target}. Do you want to do this now?`;
    void ctx.ui.banner(question, "Yes", "No").then((yes) => (yes ? undefined : go(ctx, "Abort merge", "abortMergeInto", { back })));
  }
  return ok;
}

const rebaseQuestion = (name: string, stash: boolean) =>
  `To start the rebase, you must ${stash ? "stash any changes and " : ""}checkout branch "${name}". Do you want to do this now?`;

export async function rebaseBranch(ctx: Ctx, name: string, onto: string): Promise<void> {
  const stash = ctx.data.status.length > 0;
  if (await ctx.ui.banner(rebaseQuestion(name, stash), "Yes, Start Rebase", "No")) {
    await go(ctx, `Rebase ${name} onto ${onto}`, "rebaseBranch", { name, onto, stash });
  }
}

export const rebaseOnto = (ctx: Ctx, name: string) => go(ctx, `Rebase onto ${name}`, "rebaseOnto", { name });

export function fastForward(ctx: Ctx, local: Ref, target: string) {
  return go(ctx, "Fast-forward", "fastForward", { name: local.name, current: !!local.current, target }).then((ok) => {
    if (ok) {
      ctx.ui.toast(`${target} into ${local.name}`, "success", "Merged");
    }
    return ok;
  });
}

export function pullBranch(ctx: Ctx, ref: Ref) {
  if (ref.current) {
    return pull(ctx, "ff");
  }
  if (!ref.upstream) {
    ctx.ui.toast(`${ref.name} has no upstream.`, "error");
    return Promise.resolve();
  }
  return go(ctx, `Pull ${ref.name}`, "pullBranch", { name: ref.name, current: false, upstream: ref.upstream });
}

export const mergeNoFf = (ctx: Ctx, name: string) => merge(ctx, name, true);

export function pull(ctx: Ctx, mode: PullMode = "ff") {
  if (mode === "fetch") {
    return go(ctx, "Fetch", "pull", { mode, prune: ctx.prune });
  }
  return go(ctx, "Pull", "pull", { mode, prune: ctx.prune });
}

const upstreamRemote = (upstream: string) => upstream.split("/")[0];

async function askUpstream(ctx: Ctx, name: string, remote?: string): Promise<{ remote: string; branch: string } | null> {
  const remotes = ctx.data.remotes.map((r) => r.name);
  const first = remote && remotes.includes(remote) ? remote : remotes.includes("origin") ? "origin" : remotes[0];
  const options = [first, ...remotes.filter((r) => r !== first)];
  const v = await ctx.ui.bar(
    `What remote/branch should "${name}" push to and pull from?`,
    [{ label: "Submit", value: "submit" }],
    [
      { name: "remote", label: "Remote", kind: "select", options },
      { name: "branch", label: "Branch", placeholder: name },
    ],
  );
  return v ? { remote: v.remote, branch: v.branch.trim() || name } : null;
}

export async function push(ctx: Ctx, branch?: string, remote?: string): Promise<void> {
  const name = branch ?? ctx.data.branch;
  if (!name) {
    ctx.ui.toast("Checkout a branch to push.", "error");
    return;
  }
  const ref = ctx.data.refs.find((r) => r.kind === "local" && r.name === name);
  let answer: { remote: string; branch: string } | undefined;
  if (!remote && !ref?.upstream) {
    if (ctx.data.remotes.length === 0) {
      ctx.ui.toast("This repository has no remotes.", "error");
      return;
    }
    const v = await askUpstream(ctx, name);
    if (!v) {
      return;
    }
    answer = v;
  }
  const upstream = ref?.upstream ?? (remote ? `${remote}/${name}` : answer ? `${answer.remote}/${answer.branch}` : name);
  const target = remote ?? answer?.remote ?? upstreamRemote(upstream);
  let mode: "plain" | "lease" | "hard" = "plain";
  for (let attempt = 0; attempt < PUSH_RETRIES; attempt += 1) {
    const box: { pending: "push-behind" | "push-remote-changed" | null } = { pending: null };
    const ok = await runNative(ctx, `Push ${name}`, async () => {
      try {
        return await act(ctx.cwd, "push", { name, remote, upstream: ref?.upstream, answer, force: mode === "lease", hard: mode === "hard" });
      } catch (error) {
        if (needsConfirm(error, "push-behind")) {
          box.pending = "push-behind";
        } else if (needsConfirm(error, "push-remote-changed")) {
          box.pending = "push-remote-changed";
        } else {
          const text = error instanceof Error ? error.message : String(error);
          const lines = text.split("\n");
          const remoteLines = lines.filter((l) => /^remote: /.test(l));
          const errorLines = lines.filter((l) => /^error: /.test(l));
          if (remoteLines.length) {
            ctx.ui.toast(remoteLines.map((l) => l.trimEnd()).join("\n"), "info", `Remote: ${target}`);
          }
          throw errorLines.length ? new GitError(errorLines.join("\n")) : error;
        }
        return { record: null };
      }
    });
    if (!box.pending) {
      if (ok) {
        ctx.ui.toast(`${name} to ${target}`, "success", "Pushed Successfully");
      }
      return;
    }
    if (box.pending === "push-behind") {
      const pullMode = pullDefault(ctx);
      const answerBehind = await ctx.ui.bar(`'refs/heads/${name}' is behind 'refs/remotes/${upstream}'. Update your branch by doing a Pull.`, [
        { label: pullMode === "fetch" ? "Pull" : (PULL_OPTIONS.find((o) => o.mode === pullMode)?.label ?? "Pull"), value: "pull" },
        { label: "Force Push", value: "force", danger: true },
      ]);
      if (!answerBehind) {
        return;
      }
      if (answerBehind.choice === "pull") {
        const chosen = await choosePullMode(ctx);
        if (!chosen || !(await pull(ctx, chosen))) {
          return;
        }
      } else if (await confirmForce(ctx, true)) {
        mode = "lease";
      } else {
        return;
      }
    } else {
      const answerChanged = await ctx.ui.bar(`WARNING! 'refs/heads/${name}' has changed on the remote since the last fetch.`, [
        { label: "Fetch", value: "fetch" },
        { label: "Force Push Anyway", value: "force", danger: true },
      ]);
      if (!answerChanged) {
        return;
      }
      if (answerChanged.choice === "fetch") {
        await pull(ctx, "fetch");
        return;
      }
      if (!(await confirmForce(ctx, false))) {
        return;
      }
      mode = "hard";
    }
  }
  ctx.ui.toast("Maximum retry limit reached", "error", "Push Failed");
}

export const pushTo = (ctx: Ctx, local: string, remote: string, branch: string) => go(ctx, "Push", "pushTo", { local, remote, branch });

export async function setUpstream(ctx: Ctx, ref: Ref): Promise<void> {
  if (ctx.data.remotes.length === 0) {
    ctx.ui.toast("This repository has no remotes.", "error");
    return;
  }
  const v = await askUpstream(ctx, ref.name, ref.upstream ? upstreamRemote(ref.upstream) : undefined);
  if (v) {
    await go(ctx, "Set upstream", "setUpstream", { remote: v.remote, branch: v.branch, name: ref.name });
  }
}

export async function stashSave(ctx: Ctx): Promise<void> {
  const v = await ctx.ui.prompt("Stash changes", [{ name: "message", label: "Message (optional)" }], "Stash");
  if (v) {
    await go(ctx, "Stash", "stashSave", { message: v.message });
  }
}

export const stashStaged = (ctx: Ctx, message: string) => go(ctx, "Stash", "stashStaged", { message });

export const stashQuick = (ctx: Ctx) => go(ctx, "Stash", "stashSave", { message: `WIP on ${ctx.data.branch ?? "HEAD"}` });

async function stashRestore(ctx: Ctx, ref: string, verb: "apply" | "pop", paths?: string[]): Promise<boolean> {
  const status = ctx.data.status;
  if (status.some((e) => e.index !== " " && e.index !== "?")) {
    ctx.ui.toast("Cannot apply stash while anything is staged. Stash, commit, or unstage first.", "error");
    return false;
  }
  const label = verb === "pop" ? "Pop Stash" : "Apply Stash";
  if (status.length > 0 && !(await ctx.ui.confirm(label, "You have uncommitted changes. Are you sure you want to apply the stash on top of your changes?", label, true))) {
    return false;
  }
  if (paths) {
    return go(ctx, "Apply stashed files", "stashApplyFiles", { ref, paths });
  }
  let conflict = false;
  const ok = await runNative(ctx, verb === "pop" ? "Pop stash" : "Apply stash", async () => {
    try {
      return await act(ctx.cwd, verb === "pop" ? "stashPop" : "stashApply", { ref });
    } catch (error) {
      conflict = error instanceof Error && /merge conflicts that need to be resolved/.test(error.message);
      throw error;
    }
  });
  const stash = ctx.data.stashes.find((s) => s.ref === ref);
  if (!ok && conflict && stash && !pendingText(ctx.cwd)) {
    setPending(ctx.cwd, { summary: stashParts(stash.message).text });
  }
  return ok;
}

export const stashApplyFiles = (ctx: Ctx, ref: string, paths: string[]) => stashRestore(ctx, ref, "apply", paths);

export const stashApply = (ctx: Ctx, ref = "stash@{0}") => stashRestore(ctx, ref, "apply");
export const stashPop = (ctx: Ctx, ref = "stash@{0}") => stashRestore(ctx, ref, "pop");

export async function stashPaths(ctx: Ctx, paths: string[], stashMessage = ""): Promise<boolean> {
  const message =
    paths.length === 1
      ? `This will stash all staged and unstaged changes in "${paths[0]}". Are you sure you want to stash this file?`
      : "This will stash all staged and unstaged changes in the selected files. Are you sure you want to stash all selected files?";
  const label = paths.length === 1 ? "Stash file" : `Stash ${paths.length} files`;
  if (await ctx.ui.confirm("Stash", message, label, true)) {
    const origins = ctx.data.status.filter((e) => paths.includes(e.path) && e.orig).map((e) => e.orig as string);
    return go(ctx, "Stash", "stashPaths", { paths: [...paths, ...origins], message: stashMessage });
  }
  return false;
}

export async function stashDrop(ctx: Ctx, ref: string): Promise<void> {
  if (await ctx.ui.confirm("Delete stash", `Delete ${ref}?`, "Delete", true)) {
    await go(ctx, "Delete stash", "stashDrop", { ref });
  }
}

export async function editStash(ctx: Ctx, ref: string, text?: string): Promise<boolean> {
  const current = ctx.data.stashes.find((s) => s.ref === ref)?.message ?? "";
  const message = text ?? (await ctx.ui.prompt("Edit stash message", [{ name: "message", label: "Message", value: current }], "Save"))?.message;
  if (message?.trim() && message !== current) {
    await go(ctx, "Edit stash message", "stashEdit", { ref, message });
    return true;
  }
  return false;
}

export async function pushTag(ctx: Ctx, tag: string, remote: string): Promise<boolean> {
  const ok = await go(ctx, `Push ${tag}`, "pushTag", { tag, remote });
  if (ok) {
    ctx.ui.toast(`${tag} to ${remote}`, "success", "Pushed Successfully");
  }
  return ok;
}

export async function pushTagAll(ctx: Ctx, tag: string): Promise<void> {
  for (const remote of ctx.data.remotes) {
    await pushTag(ctx, tag, remote.name);
  }
}

export async function deleteTag(ctx: Ctx, tag: string, remote?: string): Promise<void> {
  const question = `This is a destructive operation, are you sure you want to delete "${tag}"${remote ? ` from "${remote}"` : ""}?`;
  if (!(await ctx.ui.banner(question, "Delete", "Cancel", true))) {
    return;
  }
  const ok = await go(ctx, "Delete tag", "deleteTag", { tag, remote });
  if (ok) {
    ctx.ui.toast(remote ? `Deleted: ${tag} from ${remote}` : `Deleted: refs/tags/${tag}`, "success");
  }
}

export async function deleteTagAll(ctx: Ctx, tag: string): Promise<void> {
  const question = `This is a destructive operation, are you sure you want to delete "${tag}" from all remotes?`;
  if (!(await ctx.ui.banner(question, "Delete", "Cancel", true))) {
    return;
  }
  for (const remote of ctx.data.remotes) {
    if (await go(ctx, "Delete tag", "deleteTag", { tag, remote: remote.name })) {
      ctx.ui.toast(`Deleted: ${tag} from ${remote.name}`, "success");
    }
  }
}

export async function moveTag(ctx: Ctx, ref: Ref): Promise<boolean> {
  return go(ctx, "Move tag", "createTag", { sha: "HEAD", annotated: false, name: ref.name, force: true });
}

export async function moveTagMerge(ctx: Ctx, ref: Ref): Promise<void> {
  if (await moveTag(ctx, ref)) {
    setPending(ctx.cwd, { summary: `Squash merge ${ctx.data.branch ?? "HEAD"} into ${ref.name}`, description: "" });
  }
}

export async function addRemote(ctx: Ctx): Promise<void> {
  const v = await ctx.ui.prompt(
    "Add Remote",
    [
      { name: "name", label: "Name", ref: true },
      { name: "url", label: "Pull URL" },
      { name: "pushUrl", label: "Push URL" },
    ],
    "Add Remote",
    undefined,
    true,
  );
  if (v?.name.trim() && v.url.trim()) {
    await go(ctx, "Add remote", "addRemote", { name: v.name.trim(), url: v.url.trim(), pushUrl: v.pushUrl.trim() });
  }
}

export async function editRemote(ctx: Ctx, name: string, url: string): Promise<void> {
  const pushUrl = await act<string>(ctx.cwd, "remotePushUrl", { name }).catch(() => url);
  const v = await ctx.ui.prompt(
    "Edit remote",
    [
      { name: "name", label: "Name", value: name, ref: true },
      { name: "url", label: "Pull URL", value: url },
      { name: "pushUrl", label: "Push URL", value: pushUrl, placeholder: url },
    ],
    "Edit Remote",
    undefined,
    true,
  );
  if (!v?.name.trim() || !v.url.trim()) {
    return;
  }
  const next = { name, newName: v.name.trim(), url: v.url.trim(), pushUrl: v.pushUrl.trim() };
  if (next.newName !== name || next.url !== url || next.pushUrl !== pushUrl) {
    await go(ctx, "Edit remote", "editRemote", next);
  }
}

export async function removeRemote(ctx: Ctx, name: string): Promise<void> {
  await go(ctx, "Remove remote", "removeRemote", { name });
}

export const fetchRemote = (ctx: Ctx, name: string) => go(ctx, `Fetch ${name}`, "fetchRemote", { name, prune: ctx.prune });

const confirmForceRemove = (ctx: Ctx) =>
  ctx.ui.confirm(
    "Force remove worktree",
    "Removing this worktree requires force, which is destructive and cannot be undone. Do you want to complete the removal?",
    "Force Remove Worktree",
    true,
  );

export async function removeWorktree(ctx: Ctx, path: string): Promise<void> {
  if (await ctx.ui.confirm("Delete worktree", `Delete the worktree at ${path}?`, "Delete", true)) {
    await runNative(ctx, "Delete worktree", () => forceable(ctx, "removeWorktree", { path }, "force-remove", () => confirmForceRemove(ctx)));
  }
}

export const lockWorktree = (ctx: Ctx, path: string, lock: boolean) => go(ctx, lock ? "Lock worktree" : "Unlock worktree", "lockWorktree", { path, lock });

export const pruneWorktrees = (ctx: Ctx) => go(ctx, "Prune worktrees", "pruneWorktrees", {});

export const updateSubmodule = (ctx: Ctx, sm: Submodule) =>
  go(ctx, "Updating submodule", "submoduleUpdate", { path: sm.path });

export async function addSubmodule(ctx: Ctx): Promise<void> {
  const v = await ctx.ui.prompt("Add Submodule", [
    { name: "url", label: "Remote URL" },
    { name: "path", label: "Name/Path", placeholder: "Defaults to the name of the repository" },
  ], "Add Submodule");
  const url = v?.url.trim() ?? "";
  const path = v?.path.trim() || url.replace(/[\\/]+$/, "").split(/[\\/:]/).pop()?.replace(/\.git$/, "") || "";
  if (!v || !url || !path) {
    return;
  }
  if (await go(ctx, "Adding submodule", "submoduleAdd", { url, path })) {
    ctx.ui.toast(path, "success", "Submodule Added");
  }
}

export async function editSubmodule(ctx: Ctx, sm: Submodule): Promise<void> {
  const v = await ctx.ui.prompt(`Edit ${sm.name}`, [{ name: "url", label: "Remote URL", value: sm.url }], "Edit this submodule");
  if (v?.url.trim() && v.url.trim() !== sm.url) {
    await go(ctx, "Edit submodule", "submoduleSetUrl", { path: sm.path, name: sm.name, url: v.url.trim() });
  }
}

export async function resetSubmodule(ctx: Ctx, sm: Submodule): Promise<void> {
  if (await ctx.ui.confirm("Discard Submodule Changes", "There might be uncommitted changes in submodules that will be lost and will not be undoable. Do you want to continue?", "Continue", true)) {
    await go(ctx, "Discard submodule changes", "submoduleReset", { path: sm.path, deleted: sm.deleted });
  }
}

export async function commitSubmodule(ctx: Ctx, sm: Submodule): Promise<void> {
  if (
    ctx.data.status.some((s) => s.index !== " " && s.index !== "?") &&
    !(await ctx.ui.confirm("Commit Changes", "You already have staged changes, would you like to commit these too?", "Yes"))
  ) {
    return;
  }
  const message = pendingText(ctx.cwd);
  if (await go(ctx, "Commit submodule", "submoduleCommit", { path: sm.path, name: sm.name, new: sm.new, deleted: sm.deleted, message })) {
    resetPending(ctx.cwd);
  }
}

export async function removeSubmodule(ctx: Ctx, sm: Submodule): Promise<void> {
  const choices = [...(sm.new ? [] : [{ label: "Delete & Commit", value: "commit", danger: true }]), { label: "Delete", value: "delete" }];
  const answer = await ctx.ui.choose(`This is a destructive operation, are you sure you want to delete "${sm.name}"?`, choices);
  if (answer) {
    await go(ctx, "Delete submodule", "submoduleRemove", { path: sm.path, name: sm.name, commit: answer.choice === "commit" });
  }
}

export async function savePatch(ctx: Ctx, sha: string): Promise<void> {
  await ctx.ui.task("Create patch", async () => {
    const patch = await act<string>(ctx.cwd, "formatPatch", { sha });
    await gitneat().saveFile(`${short(sha)}.patch`, patch);
  });
}

export async function savePatches(ctx: Ctx, shas: string[]): Promise<void> {
  await ctx.ui.task("Create patch", async () => {
    const patch = await act<string>(ctx.cwd, "formatPatches", { shas });
    await gitneat().saveFile(`${shas.length}-commits.patch`, patch);
  });
}

export async function runTodo(ctx: Ctx, base: string | null, entries: TodoEntry[], branch?: string): Promise<boolean> {
  const stash = !!branch && ctx.data.status.length > 0;
  if (branch && !(await ctx.ui.banner(rebaseQuestion(branch, stash), "Yes, Start Rebase", "No"))) {
    return false;
  }
  return go(ctx, "Rebase", "runTodo", { base, entries, branch, stash });
}

export async function dropCommit(ctx: Ctx, sha: string): Promise<void> {
  if (!(await ctx.ui.confirm("Drop commit", `Remove commit ${short(sha)} from the history of ${ctx.data.branch ?? "HEAD"}?`, "Drop", true))) {
    return;
  }
  const plan = await act<Plan>(ctx.cwd, "dropPlan", { sha });
  await runTodo(ctx, plan.base, plan.entries);
}

export async function moveCommit(ctx: Ctx, sha: string, direction: "up" | "down"): Promise<void> {
  const plan = await act<Plan | null>(ctx.cwd, "movePlan", { sha, direction });
  if (plan) {
    await runTodo(ctx, plan.base, plan.entries);
  }
}

export async function moveCommits(ctx: Ctx, shas: string[], direction: "up" | "down"): Promise<void> {
  const plan = await act<Plan | null>(ctx.cwd, "movePlanMany", { shas, direction });
  if (plan) {
    await runTodo(ctx, plan.base, plan.entries);
  }
}

export async function editMessage(ctx: Ctx, sha: string, isHead: boolean): Promise<void> {
  const current = await act<string>(ctx.cwd, "commitMessage", { sha });
  const v = await ctx.ui.prompt("Edit commit message", [{ name: "message", label: "Message", kind: "textarea", value: current }], "Save");
  if (!v?.message.trim() || v.message.trim() === current) {
    return;
  }
  await saveMessage(ctx, sha, isHead, v.message);
}

export async function saveMessage(ctx: Ctx, sha: string, isHead: boolean, message: string): Promise<boolean> {
  if (isHead) {
    return go(ctx, "Edit message", "amendMessage", { message });
  }
  const plan = await act<Plan>(ctx.cwd, "rewordPlan", { sha, message });
  return runTodo(ctx, plan.base, plan.entries);
}

export function rewordDepth(data: RepoData, sha: string): number | null {
  if (data.operation || !data.head) {
    return null;
  }
  const bySha = new Map(data.commits.map((c) => [c.sha, c]));
  let depth = 0;
  for (let c = bySha.get(data.head); c; c = bySha.get(c.parents[0])) {
    if (c.sha === sha) {
      return depth === 0 || c.parents.length <= 1 ? depth : null;
    }
    if (c.parents.length !== 1) {
      return null;
    }
    depth++;
  }
  return null;
}

export function cherryPickMany(ctx: Ctx, newestFirst: Commit[]) {
  const shas = [...newestFirst].reverse().map((c) => c.sha);
  return go(ctx, `Cherry pick ${shas.length} commits`, "cherryPickMany", { shas: newestFirst.map((c) => c.sha) });
}

const confirmRewrite = (ctx: Ctx, shas: string[], action: "drop" | "squash") =>
  action === "drop" ? ctx.ui.banner(`Are you sure you want to drop ${shas.length} commits?`, "Drop commits", "Cancel", true) : Promise.resolve(true);

export async function rewriteMany(ctx: Ctx, shas: string[], action: "drop" | "squash"): Promise<void> {
  const send = (confirmed: boolean) => act(ctx.cwd, "rewriteMany", { shas, action, confirmed });
  try {
    const result = await send(false);
    if (result.toast) {
      ctx.ui.toast(result.toast, "error");
    }
    return;
  } catch (error) {
    if (!needsConfirm(error, "rewrite")) {
      throw error;
    }
  }
  if (!(await confirmRewrite(ctx, shas, action))) {
    return;
  }
  await runNative(ctx, "Rebase", async () => {
    const result = await send(true);
    if (result.toast) {
      ctx.ui.toast(result.toast, "error");
    }
    return result;
  });
}

export async function startInteractiveRebase(ctx: Ctx, base: string, branch?: string): Promise<void> {
  ctx.openRebase(base, await act<TodoEntry[]>(ctx.cwd, "rebaseRange", { base, branch }), branch);
}

export const stageFile = (ctx: Ctx, path: string) => go(ctx, "Stage", "stageFile", { path });
export const stageAll = (ctx: Ctx) => go(ctx, "Stage all", "stageAll", {});

export const unstageFile = (ctx: Ctx, path: string) => go(ctx, "Unstage", "unstageFile", { path, hasHead: !!ctx.data.head });

export const unstageAll = (ctx: Ctx) => go(ctx, "Unstage all", "unstageAll", { hasHead: !!ctx.data.head });

const confirmDiscard = (ctx: Ctx, paths: string[], reset: boolean): Promise<boolean> => {
  const many = paths.length > 1;
  const message = reset
    ? many
      ? "This will discard all staged and unstaged changes to the selected files. Are you sure you want to discard all selected changes?"
      : `This will discard all staged and unstaged changes to "${paths[0]}". Are you sure you want to discard all changes to the file?`
    : many
      ? "This will permanently discard unstaged changes to the selected files. Are you sure you want to continue?"
      : `This will permanently discard unstaged changes to "${paths[0]}". Are you sure you want to continue?`;
  const label = reset ? (many ? "Reset Files" : "Reset File") : "Discard Unstaged Changes";
  return ctx.ui.banner(message, label, "Cancel", true);
};

export async function discardFile(ctx: Ctx, path: string, untracked: boolean): Promise<void> {
  if (!(await confirmDiscard(ctx, [path], untracked || ctx.data.status.some((e) => e.path === path && e.index !== " " && e.index !== "?")))) {
    return;
  }
  const conflicted = ctx.data.status.some((e) => e.path === path && (e.index === "U" || e.work === "U"));
  await go(ctx, "Discard", "discardFile", { path, untracked, conflicted });
}

export const stageFiles = (ctx: Ctx, paths: string[]) => go(ctx, "Stage", "stageFiles", { paths });

export const unstageFiles = (ctx: Ctx, paths: string[]) => go(ctx, "Unstage", "unstageFiles", { paths, hasHead: !!ctx.data.head });

export async function discardFiles(ctx: Ctx, paths: string[], staged: boolean): Promise<boolean> {
  const reset = staged || ctx.data.status.some((e) => paths.includes(e.path) && (e.index === "?" || e.index === "A"));
  if (!(await confirmDiscard(ctx, paths, reset))) {
    return false;
  }
  const files = paths.flatMap((path) => {
    const entry = ctx.data.status.find((e) => e.path === path);
    if (!entry) {
      return [];
    }
    return [
      {
        path,
        staged,
        untracked: entry.index === "?",
        added: staged && entry.index === "A",
        conflicted: entry.index === "U" || entry.work === "U",
        orig: staged ? entry.orig : undefined,
      },
    ];
  });
  return go(ctx, "Discard", "discardFiles", { files });
}

const escapeIgnore = (path: string) => path.replace(/([\\*?[\]])/g, "\\$1").replace(/^([#!])/, "\\$1");

async function ignoreLines(ctx: Ctx, lines: string[], untrack: string[], tracked: boolean, message: string): Promise<boolean> {
  const choices = [{ label: "Ignore", value: "ignore" }, ...(tracked ? [{ label: "Ignore and Stop Tracking", value: "untrack", danger: true }] : [])];
  const answer = await ctx.ui.choose(message, choices);
  if (!answer) {
    return false;
  }
  return go(ctx, "Ignore", "ignorePaths", { lines, untrack: answer.choice === "untrack" ? untrack : [] });
}

const isTracked = (ctx: Ctx, paths: string[]) =>
  ctx.data.status.some((e) => paths.includes(e.path) && e.index !== "?" && e.index !== "A" && e.work !== "D" && e.index !== "D");

export function ignoreFiles(ctx: Ctx, paths: string[]): Promise<boolean> {
  if (paths.some((p) => p.split("/").pop() === ".gitignore")) {
    return Promise.resolve(false);
  }
  const message = paths.length === 1 ? `Ignore '${paths[0]}'?` : `Ignore ${paths.length} files?`;
  return ignoreLines(ctx, paths.map(escapeIgnore), paths, isTracked(ctx, paths), message);
}

export function ignoreExtension(ctx: Ctx, path: string): Promise<boolean> {
  const name = path.split("/").pop() ?? path;
  const extension = name.includes(".") ? name.slice(name.lastIndexOf(".")) : "";
  if (!extension) {
    return Promise.resolve(false);
  }
  return ignoreLines(ctx, [`*${extension}`], [`*${extension}`], isTracked(ctx, [path]), `Ignore '*${extension}'?`);
}

export function ignoreFolder(ctx: Ctx, path: string): Promise<boolean> {
  const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
  if (!folder) {
    return Promise.resolve(false);
  }
  return ignoreLines(ctx, [`${escapeIgnore(folder)}/`], [folder], isTracked(ctx, [path]), `Ignore '${folder}/'?`);
}

export async function savePatchWork(ctx: Ctx, paths: string[]): Promise<void> {
  await ctx.ui.task("Create patch", async () => {
    const patch = await act<string>(ctx.cwd, "workPatch", { paths });
    await gitneat().saveFile(ctx.data.head ? `Changes-On-${ctx.data.head.slice(0, 7)}.patch` : "diff.patch", patch);
  });
}

export async function discardAll(ctx: Ctx): Promise<void> {
  if (!(await ctx.ui.banner("This will discard all staged and unstaged changes, including new untracked files. Are you sure you want to discard all changes?", "Reset All", "Cancel", true))) {
    return;
  }
  await go(ctx, "Discard all", "discardAll", {});
}

export async function applyPatch(ctx: Ctx, patch: string, action: "stage" | "unstage" | "discard" | "revert"): Promise<void> {
  if (action === "discard" && !(await ctx.ui.confirm("Discard changes", "Discard the selected changes?", "Discard", true))) {
    return;
  }
  const label = { stage: "Stage", unstage: "Unstage", discard: "Discard", revert: "Revert hunk" }[action];
  await go(ctx, label, "applyPatch", { patch, action });
}

export async function commit(ctx: Ctx, message: string, amend: boolean, options: { push?: boolean; noVerify?: boolean } = {}) {
  const named: Ctx = { ...ctx, record: (entry) => ctx.record({ ...entry, label: `${amend ? "Commit amend" : "Commit"} "${message.split("\n")[0]}"` }) };
  if (!(await go(named, "Commit", "commit", { message, amend, noVerify: !!options.noVerify }))) {
    return false;
  }
  if (options.push) {
    await push(ctx);
  }
  return true;
}

export function continueOperation(ctx: Ctx, op: Operation, message?: string) {
  if (op === "merge") {
    return go(ctx, "Commit merge", "continueOperation", { op, message });
  }
  return go(ctx, `Continue ${op}`, "continueOperation", { op }).then((ok) => {
    if (ok && op === "rebase") {
      ctx.ui.toast("", "success", "Rebase Successful");
    }
    return ok;
  });
}

export const abortOperation = (ctx: Ctx, op: Operation) => go(ctx, `Abort ${op}`, "abortOperation", { op });

export const skipOperation = (ctx: Ctx) =>
  go(ctx, "Skip commit", "skipOperation", {}).then((ok) => {
    if (ok) {
      ctx.ui.toast("", "success", "Rebase Successful");
    }
    return ok;
  });

export const markResolved = (ctx: Ctx, paths: string[]) => go(ctx, "Mark resolved", "markResolved", { paths });

const openInTool = async (ctx: Ctx, title: string, name: string, args: object): Promise<void> => {
  try {
    await act(ctx.cwd, name, args);
  } catch (error) {
    ctx.ui.toast(error instanceof Error ? error.message : String(error), "error", title);
  }
};

export interface ToolSettings {
  mergeTool: string;
  diffTool: string;
  deleteOrig: boolean;
}

let toolSettings: ToolSettings = { mergeTool: "git", diffTool: "merge", deleteOrig: false };

export const setToolSettings = (next: ToolSettings) => {
  toolSettings = next;
};

const toolName = (choice: string): string | null => (choice === "none" ? null : choice === "filemerge" ? "opendiff" : "");

export const openDiffTool = (ctx: Ctx, path: string, source: DiffSource) => {
  const tool = toolName(toolSettings.diffTool === "merge" ? toolSettings.mergeTool : toolSettings.diffTool);
  if (tool === null) {
    ctx.ui.toast("There is no diff tool configured in your settings", "error", "Failed to open diff tool");
    return Promise.resolve();
  }
  const args =
    source.kind === "commit"
      ? { path, sha: source.sha, parent: source.parent }
      : source.kind === "staged"
        ? { path, staged: true }
        : source.kind === "worktree"
          ? { path, base: source.base }
          : { path, untracked: source.untracked };
  return openInTool(ctx, "Failed to open diff tool", "openDiffTool", { ...args, tool });
};

export const openMergeTool = async (ctx: Ctx, path: string) => {
  const tool = toolName(toolSettings.mergeTool);
  if (tool === null) {
    ctx.ui.toast("There is no merge tool configured in your settings", "error", "Failed to open merge tool");
    return;
  }
  await openInTool(ctx, "Failed to open merge tool", "openMergeTool", { path, tool, deleteOrig: toolSettings.deleteOrig });
  ctx.refresh();
};

export const resolveFile = (ctx: Ctx, path: string, how: "ours" | "theirs" | "delete") => go(ctx, "Resolve", "resolveFile", { path, how });

export const saveResolved = (ctx: Ctx, path: string, content: string) =>
  runNative(ctx, "Save output", async () => {
    if (!(await gitneat().writeFile(ctx.cwd, path, content))) {
      throw new GitError(`Could not write ${path}`);
    }
    return act(ctx.cwd, "stageFile", { path });
  });

export async function openAndApplyPatch(ctx: Ctx): Promise<void> {
  const patch = await gitneat().openPatch();
  if (patch === null) {
    return;
  }
  const ok = await ctx.ui.task("Apply patch", () => act(ctx.cwd, "applyPatch", { patch, action: "apply" }), "Failed to apply patch");
  ctx.refresh();
  if (ok) {
    ctx.ui.toast("Patch applied successfully", "success");
  }
}

export async function createFile(ctx: Ctx, path: string): Promise<boolean> {
  const ok = await ctx.ui.task("Create file", () => act(ctx.cwd, "createFile", { path }), "Create file Failed");
  ctx.refresh();
  return ok;
}

export async function deleteFile(ctx: Ctx, path: string): Promise<boolean> {
  if (!(await ctx.ui.banner(`Are you sure you want to delete '${path}'?`, "Delete", "Cancel", true))) {
    return false;
  }
  const ok = await ctx.ui.task("Delete file", () => act(ctx.cwd, "deleteFile", { path }), `Delete file at path failed: ${path}.`);
  ctx.refresh();
  if (ok) {
    ctx.ui.toast(`Deleted '${path}'`, "info");
  }
  return ok;
}

export async function runMaintenance(ctx: Ctx): Promise<void> {
  const ok = await ctx.ui.task("Repository maintenance", () => act(ctx.cwd, "maintenance", {}), "Repository Maintenance Failed");
  if (ok) {
    ctx.ui.toast("Repository Maintenance Finished", "success");
  }
}

export function startPullRequest(ctx: Ctx): void {
  const branch = ctx.data.branch;
  const upstream = ctx.data.refs.find((r) => r.current)?.upstream?.split("/")[0];
  const remote = ctx.data.remotes.find((r) => r.name === upstream) ?? ctx.data.remotes.find((r) => r.name === "origin") ?? ctx.data.remotes[0];
  const web = remote && remoteWebUrl(remote.url);
  if (!branch || !web) {
    ctx.ui.toast(branch ? "The remote has no web address." : "Checkout a branch to start a pull request.", "error", "Start Pull Request");
    return;
  }
  void gitneat().openExternal(pullRequestUrl(web, branch));
}
