use super::branch::{merge_items, reset_item, solo_items};
use super::{Env, RangeInfo, RefIn, current_name, flat, groups, has, item, sep, sub};
use crate::menu::MenuSpec;

pub(super) fn tag_menu(
    env: &Env,
    tag: &RefIn,
    info: &RangeInfo,
    panel: bool,
    on_remote: &[Option<Vec<String>>],
) -> Vec<MenuSpec> {
    let remotes = &env.remotes;
    let is_head = env.head.as_deref() == Some(tag.sha.as_str());
    let has_tag = |i: usize| {
        on_remote
            .get(i)
            .and_then(Option::as_ref)
            .map(|names| names.iter().any(|n| *n == tag.name))
    };
    let missing: Vec<usize> = (0..remotes.len())
        .filter(|i| has_tag(*i) != Some(true))
        .collect();
    let present: Vec<usize> = (0..remotes.len())
        .filter(|i| has_tag(*i) != Some(false))
        .collect();
    let push = match missing.as_slice() {
        [] => Vec::new(),
        [i] => vec![item(
            format!("pushTag:{i}"),
            format!("Push {} to {}", tag.name, remotes[*i].name),
        )],
        many => vec![sub(
            "Push tag to remote",
            many.iter()
                .map(|i| {
                    item(
                        format!("pushTag:{i}"),
                        format!("Push {} to {}", tag.name, remotes[*i].name),
                    )
                })
                .chain([sep()])
                .chain(std::iter::once(item(
                    "pushTagAll",
                    format!("Push {} to all remotes", tag.name),
                )))
                .collect(),
        )],
    };
    let delete_one = |i: &usize| {
        item(
            format!("deleteTagRemote:{i}"),
            format!("Delete {} from {}", tag.name, remotes[*i].name),
        )
    };
    let delete_remote: Vec<MenuSpec> = match present.as_slice() {
        [] => Vec::new(),
        [i] => vec![delete_one(i)],
        many => vec![sub(
            "Delete tag from remote",
            many.iter()
                .map(delete_one)
                .chain([sep()])
                .chain(std::iter::once(item(
                    "deleteTagAll",
                    format!("Delete {} from all remotes", tag.name),
                )))
                .collect(),
        )],
    };
    let merge = if !has(&env.branch) {
        Vec::new()
    } else if is_head {
        vec![item(
            "rebaseOnto",
            format!("Rebase {} onto {}", current_name(env), tag.name),
        )]
    } else if info.ancestor && !info.descendant {
        let cur = current_name(env);
        let mut out = vec![
            item("moveTag", format!("Fast-forward {} to {cur}", tag.name)),
            item("moveTagMerge", format!("Merge {cur} into {}", tag.name)),
        ];
        out.extend(merge_items(env, tag, info));
        out
    } else {
        merge_items(env, tag, info)
    };
    groups(vec![
        push,
        merge,
        vec![item(
            "checkoutCommit",
            if panel {
                format!("Checkout the commit at {}", tag.name)
            } else {
                "Checkout this commit".to_string()
            },
        )],
        if panel {
            Vec::new()
        } else {
            vec![item(
                "createWorktreeCommit",
                "Create worktree from this commit",
            )]
        },
        flat(vec![
            Some(item("createBranch", "Create branch here")),
            (!is_head).then(|| item("cherryPick", "Cherry pick commit")),
            reset_item(env),
            Some(item("revert", "Revert commit")),
        ]),
        std::iter::once(item("deleteTag", format!("Delete {} locally", tag.name)))
            .chain(delete_remote)
            .collect(),
        vec![item("copyTagName", "Copy tag name")],
        solo_items(env, std::slice::from_ref(tag), panel),
        vec![item("annotateTag", format!("Annotate {}", tag.name))],
    ])
}
