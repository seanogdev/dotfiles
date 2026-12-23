function stow-prune --description "List or delete broken symlinks left by removed dotfiles"
    if contains -- -h $argv; or contains -- --help $argv
        echo "usage: stow-prune [--delete]"
        echo "Lists broken symlinks in \$HOME that point into \$DOTFILES_DIR, \$PRIVATE_DOTFILES_DIR or ~/.agents."
        echo "--delete removes them. Broken links that point anywhere else belong to other tools: they are listed, never deleted."
        return 0
    end
    set -l delete (contains -- --delete $argv; and echo 1)
    set -l owned $DOTFILES_DIR $PRIVATE_DOTFILES_DIR $HOME/.agents

    # Only the folders a package stows into: a scan of all of $HOME sets off macOS privacy prompts.
    set -l roots
    for package in $DOTFILES_DIR/home $PRIVATE_DOTFILES_DIR/home
        for name in (path filter -d $package/.* $package/* | path basename)
            test -d $HOME/$name; and not test -L $HOME/$name; and set -a roots $HOME/$name
        end
    end
    set roots (path sort -u $roots)
    set -l links (command find $HOME -maxdepth 1 -type l) (command find $roots \( -name .git -o -name node_modules \) -prune -o -type l -print 2>/dev/null)

    set -l found 0
    for link in $links
        test -e $link; and continue
        set -l target (readlink $link)
        string match -q -- '/*' $target; or set target (path dirname $link)/$target
        set target (path normalize $target)
        set -l ours
        for dir in $owned
            string match -q -- "$dir/*" $target; and set ours 1
        end
        if test -z "$ours"
            echo "  kept    $link → $target (not a dotfiles link)"
            continue
        end
        set found (math $found + 1)
        if test -n "$delete"
            rm $link; and echo "  deleted $link → $target"
        else
            echo "  broken  $link → $target"
        end
    end
    if test $found -gt 0; and test -z "$delete"
        echo "Run stow-prune --delete to remove the $found broken dotfiles links."
    end
end
