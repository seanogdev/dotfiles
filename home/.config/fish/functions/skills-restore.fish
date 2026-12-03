function skills-restore --description "Sync ~/.agents/skills/ with the gh skill lock file and symlink into ~/.claude/skills/"
    if contains -- -h $argv; or contains -- --help $argv
        echo "usage: skills-restore"
        echo "Reinstalls every skill in ~/.agents/.skill-lock.json and removes gh-skill-installed skills that it does not list."
        return 0
    end
    set -l infile $HOME/.agents/.skill-lock.json
    set -l agents_dir $HOME/.agents/skills
    set -l claude_dir $HOME/.claude/skills
    test -f $infile; or begin
        echo "No $infile — stow the dotfiles first" >&2
        return 1
    end
    mkdir -p $agents_dir $claude_dir
    # Read every row first: each install rewrites the lock file.
    set -l rows (jq -r '.skills[] | select(.sourceType == "github") | [.source, (.skillPath | rtrimstr("/SKILL.md")), (.pinnedRef // "")] | @tsv' $infile)
    or return 1
    set -l names
    for row in $rows
        set -l parts (string split \t -- $row)
        set -l name (basename $parts[2])
        set -a names $name
        set -l pin
        test -n "$parts[3]"; and set pin --pin $parts[3]
        set -l src $agents_dir/$name
        # Install fresh, then swap it in: --force keeps files the new version no longer has.
        set -l tmp (mktemp -d)
        if not gh skill install $parts[1] $parts[2] $pin --dir $tmp </dev/null; or not test -d $tmp/$name
            rm -rf $tmp
            continue
        end
        rm -rf $src
        mv $tmp/$name $src
        rm -rf $tmp
        set -l dst $claude_dir/$name
        if test -L $dst
            set -l current (readlink $dst)
            if test "$current" = "$src"
                continue
            end
            echo "skip $name: ~/.claude/skills/$name is a symlink to $current (not ours)" >&2
            continue
        end
        if test -e $dst
            echo "skip $name: ~/.claude/skills/$name exists and is not a symlink" >&2
            continue
        end
        ln -s $src $dst
    end
    for src in $agents_dir/*
        set -l name (basename $src)
        contains -- $name $names; and continue
        test -f $src/SKILL.md; or continue
        string match -rq '^\s*github-repo:' <$src/SKILL.md; or continue
        set -l dst $claude_dir/$name
        test -L $dst; and test (readlink $dst) = $src; and rm $dst
        rm -rf $src
        echo "removed $name: not in $infile"
    end
end
