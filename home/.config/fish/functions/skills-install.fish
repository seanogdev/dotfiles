function skills-install --description "Install one skill into ~/.agents/skills/ and symlink it into ~/.claude/skills/"
    set -l agents_dir $HOME/.agents/skills
    set -l claude_dir $HOME/.claude/skills
    if contains -- -h $argv; or contains -- --help $argv
        echo "usage: skills-install <owner/repo> <skill-path> [pin]"
        echo "skill-path is the exact repo path, as in the lock file's skillPath, without /SKILL.md. pin is a tag or commit SHA."
        return 0
    end
    if test (count $argv) -lt 2
        echo "usage: skills-install <owner/repo> <skill-path> [pin]" >&2
        echo "skill-path is the exact repo path, as in the lock file's skillPath, without /SKILL.md. pin is a tag or commit SHA." >&2
        return 1
    end
    mkdir -p $agents_dir $claude_dir
    set -l pin
    set -q argv[3]; and set pin --pin $argv[3]
    set -l name (basename $argv[2])
    set -l src $agents_dir/$name
    # Install fresh, then swap it in: --force keeps files the new version no longer has.
    set -l tmp (mktemp -d)
    if not gh skill install $argv[1] $argv[2] $pin --dir $tmp </dev/null; or not test -d $tmp/$name
        rm -rf $tmp
        return 1
    end
    rm -rf $src
    mv $tmp/$name $src
    rm -rf $tmp
    set -l dst $claude_dir/$name
    if test -L $dst
        set -l current (readlink $dst)
        if test "$current" = "$src"
            echo "Installed $name"
            return 0
        end
        echo "$name installed, but ~/.claude/skills/$name points at $current (not ours) — left alone" >&2
        return 1
    end
    if test -e $dst
        echo "$name installed, but ~/.claude/skills/$name exists and is not a symlink — left alone" >&2
        return 1
    end
    ln -s $src $dst
    echo "Installed $name"
end
