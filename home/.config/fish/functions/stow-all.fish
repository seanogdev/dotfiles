function stow-all --description "Stow dotfiles in both the public and private repos"
    if contains -- -h $argv; or contains -- --help $argv
        echo "usage: stow-all"
        echo "Runs stow-local then stow-private."
        return 0
    end
    stow-local; or return 1
    stow-private; or return 1
    echo "✓ stow-all: done"
end
