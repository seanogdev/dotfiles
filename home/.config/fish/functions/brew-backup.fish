function brew-backup --description "Backup your brews to $HOME/.Brewfile"
    if test (uname) != Darwin
        echo "brew-backup: macOS only, a dump on Linux would drop the Mac packages." >&2
        return 1
    end
    brew bundle dump --global --force
end
