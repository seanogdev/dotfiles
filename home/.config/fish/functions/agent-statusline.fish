#!/opt/homebrew/bin/fish

function agent-statusline -a harness
    test -z "$harness"; and set harness claude

set -g reset '\033[0m'
set -g dim '\033[38;5;242m'
set -g green '\033[1;32m'
set -g amber '\033[1;33m'
set -g red '\033[1;31m'

set -l cyan '\033[1;36m'
set -l magenta '\033[1;35m'

set -l input (cat | string collect)
set -l fields

switch $harness
    case claude
        set fields (printf '%s' $input | jq -r '
            def window($key; $name):
                (.rate_limits // null) as $limits
                | if ($limits | type) == "object" then ($limits[$key] // {})
                  elif ($limits | type) == "array" then (($limits | map(select(.window == $name)) | first) // {})
                  else {} end;
            def text($value): (($value // "") | tostring) as $s | if $s == "" then "__AGENT_STATUSLINE_EMPTY__" else $s end;
            [
                text(.workspace.current_dir),
                ( (.context_window.current_usage.input_tokens // 0)
                + (.context_window.current_usage.cache_creation_input_tokens // 0)
                + (.context_window.current_usage.cache_read_input_tokens // 0) ),
                (.context_window.context_window_size // 200000),
                text(window("five_hour"; "5h").used_percentage),
                text(window("five_hour"; "5h").resets_at),
                text(window("seven_day"; "7d").used_percentage),
                text(window("seven_day"; "7d").resets_at),
                text(.model.id)
            ] | @tsv' | string split \t)
    case '*'
        echo "agent-statusline: unknown harness '$harness'" >&2
        return 2
end

set fields (string replace -a __AGENT_STATUSLINE_EMPTY__ '' -- $fields)

set -l cwd $fields[1]
set -l tokens_used $fields[2]
set -l context_size $fields[3]

set -l dir_name (basename "$cwd")
set -l git_branch
test -n "$cwd"; and set git_branch (git -C "$cwd" --no-optional-locks branch --show-current 2>/dev/null)
set -l segment1 (printf '%b%s%b' $cyan $dir_name $reset)
if test -n "$git_branch"
    set segment1 "$segment1"(printf ' %b󰘬 %s%b' $magenta $git_branch $reset)
end

test -z "$tokens_used"; and set tokens_used 0
test -z "$context_size"; and set context_size 200000
set -l settings_file (set -q CLAUDE_CONFIG_DIR; and echo $CLAUDE_CONFIG_DIR; or echo ~/.claude)/settings.json
set -l model_id (string replace -r '\[.*\]$' '' -- $fields[8])
set -l compact_limit (jq -r --arg m "$model_id" '.modelSettings[$m].autoCompactWindow // empty' $settings_file 2>/dev/null)
string match -qr '^[0-9]+$' -- "$compact_limit"; or set compact_limit $context_size
set -l used_pct (math --scale=2 "($tokens_used / $compact_limit) * 100")
set -l segment4 (printf '%b󰆼 %s/%s [%s%%]%b' \
    (__agent_statusline_usage_color $used_pct) \
    (__agent_statusline_format_count $tokens_used 1) \
    (__agent_statusline_format_count $compact_limit 0) \
    (math --scale=0 "$used_pct") \
    $reset)

set -lx AGENT_REPO $segment1
set -lx AGENT_CONTEXT $segment4
set -lx AGENT_5H (__agent_statusline_rate_limit_segment 5h "$fields[4]" "$fields[5]" "+%H:%M")
set -lx AGENT_7D (__agent_statusline_rate_limit_segment 7d "$fields[6]" "$fields[7]" "+%d/%m")

set -l cols $COLUMNS
test -z "$cols"; and set cols (stty size </dev/tty 2>/dev/null | awk '{print $2}')
test -z "$cols"; and set cols (tput cols 2>/dev/null)
string match -qr '^[0-9]+$' -- "$cols"; or set cols 0

set -lx AGENT_WRAP
set -l output (__agent_statusline_render "$input" "$cwd" $used_pct | string collect)

set -l stripped (string replace -ra '\e\][^\a\e]*(\e\\\\|\a)' '' -- "$output")
set stripped (string replace -ra '\e\[[0-9;]*m' '' -- "$stripped")
set -l wide_glyphs (string match -ar '[󰘬✻󰆼󰓅]' -- "$stripped" | count)
if test (math (string length -- "$stripped") + $wide_glyphs) -gt $cols
    set AGENT_WRAP 1
    set output (__agent_statusline_render "$input" "$cwd" $used_pct | string collect)
end

printf '%s' "$output"
end

function __agent_statusline_render -a input cwd used_pct
    test -n "$cwd"; or set cwd $PWD
    set -l rendered (printf '%s' $input | jq -c --argjson pct $used_pct '
        .context_window.used_percentage = ([$pct, 100] | min)
        | if .model.display_name then .model.display_name |= sub(" [(]1M context[)]"; " 1M") else . end
        | if .effort.level == "off" then del(.effort) else . end' | STARSHIP_SHELL= starship statusline claude-code --path "$cwd" | string collect)
    string replace -r '^\n' '' -- $rendered
end

function __agent_statusline_usage_color -a pct
    if test $pct -lt 50
        printf '%s' $green
    else if test $pct -lt 80
        printf '%s' $amber
    else
        printf '%s' $red
    end
end

function __agent_statusline_format_count -a value scale
    if test $value -ge 1000000
        printf '%sM' (math --scale=$scale "$value / 1000000")
    else
        printf '%sk' (math --scale=$scale "$value / 1000")
    end
end

function __agent_statusline_rate_limit_segment -a label pct reset_at time_fmt
    test -z "$pct"; and return

    set -l rounded (printf "%.0f" "$pct")
    set -l color (__agent_statusline_usage_color $rounded)

    if test -n "$reset_at"
        set -l reset_time (date -r "$reset_at" "$time_fmt" 2>/dev/null; or echo $reset_at)
        printf '%b%s %b%s%%%b %b%s%b' $dim $label $color $rounded $reset $dim $reset_time $reset
    else
        printf '%b%s %b%s%%%b' $dim $label $color $rounded $reset
    end
end
