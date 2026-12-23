function brew-restore --description "Sync installed brews to match $HOME/.Brewfile"
    if test (uname) != Darwin
        echo "brew-restore: macOS only, cleanup on Linux would act on the Mac package list." >&2
        return 1
    end
    brew bundle install --global --force-cleanup --zap
end
