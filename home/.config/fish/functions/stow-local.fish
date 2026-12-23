function stow-local --description "Stow dotfiles in the local directory"
    if contains -- -h $argv; or contains -- --help $argv
        echo "usage: stow-local"
        echo "Stows \$DOTFILES_DIR into \$HOME and removes orphaned symlinks."
        return 0
    end
    if test -d $DOTFILES_DIR
        # --adopt moves any existing file in $HOME over the repo's copy, so compare the diff before and after.
        set -l before (git -C $DOTFILES_DIR diff --binary -- home | shasum)
        set -l skip
        # The Docker config uses the macOS keychain.
        test (uname) = Darwin; or set skip --ignore='\.docker'
        stow -d $DOTFILES_DIR -t $HOME --no-folding --adopt $skip --stow home
        if test "$before" != (git -C $DOTFILES_DIR diff --binary -- home | shasum)
            git -C $DOTFILES_DIR diff --stat -- home
            echo "stow-local: stow adopted files from \$HOME into the repo. Review them with 'git diff' before you commit." >&2
            return 1
        end
        stow-prune --delete
        echo "✓ stow-local: linked $DOTFILES_DIR → $HOME"
    else
        echo "Local dotfiles directory does not exist."
        return 1
    end
end
