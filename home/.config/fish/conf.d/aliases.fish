#! /usr/bin/env fish

# Easier navigation: .., ..., ...., .....
alias ..='cd ..'
alias ...='cd ../..'
alias ....='cd ../../..'

if type -q ghostty
    alias ssh='ghostty +ssh --'
end

