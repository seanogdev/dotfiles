function stow-private --description "Stow the private dotfiles repo"
    if contains -- -h $argv; or contains -- --help $argv
        echo "usage: stow-private"
        echo "Stows \$PRIVATE_DOTFILES_DIR into \$HOME, links each private skill into ~/.claude/skills and removes orphaned symlinks."
        return 0
    end
    if not test -d $PRIVATE_DOTFILES_DIR/home
        echo "Private dotfiles directory does not exist."
        return 1
    end

    stow -d $PRIVATE_DOTFILES_DIR -t $HOME --no-folding --stow home; or return 1

    mkdir -p $HOME/.claude/skills
    for skill in $PRIVATE_DOTFILES_DIR/home/.agents/skills/*/
        set -l name (basename $skill)
        set -l link $HOME/.claude/skills/$name
        if test -d $link; and not test -L $link
            echo "Skipping $link: it is a real directory. Remove it, then run stow-private again."
            continue
        end
        ln -sfn ../../.agents/skills/$name $link
    end

    stow-prune --delete
    # A removed skill leaves an empty folder, which keeps its ~/.claude link alive.
    find $HOME/.agents/skills -mindepth 1 -type d -empty -delete
    find $HOME/.claude/skills -type l ! -exec test -e {} \; -delete
    echo "✓ stow-private: linked $PRIVATE_DOTFILES_DIR → $HOME"
end
