function claude --description 'Claude Code with the personal account'
    set -l unset -u CLAUDE_CONFIG_DIR -u CLAUDE_CODE_ENABLE_TELEMETRY
    for var in (set -xn | string match 'OTEL_*')
        set -a unset -u $var
    end
    env $unset claude $argv
end

function claude-work --wraps claude --description 'Claude Code with the work account'
    set -l dir ~/.claude-work
    if not test -d $dir
        mkdir -p $dir
        for item in CLAUDE.md AGENTS.md skills commands agents
            ln -s ~/.claude/$item $dir/$item
        end
    end
    CLAUDE_CONFIG_DIR=$dir command claude $argv
end
