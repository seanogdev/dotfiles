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

read -z -l input
set -l fields
set -l render_json

switch $harness
    case claude
        set -l settings_file (set -q CLAUDE_CONFIG_DIR; and echo $CLAUDE_CONFIG_DIR; or echo ~/.claude)/settings.json
        test -f $settings_file; or set settings_file /dev/null
        set fields (printf '%s' $input | jq -r --slurpfile settings $settings_file '
            def window($key; $name):
                (.rate_limits // null) as $limits
                | if ($limits | type) == "object" then ($limits[$key] // {})
                  elif ($limits | type) == "array" then (($limits | map(select(.window == $name)) | first) // {})
                  else {} end;
            def text($value): (($value // "") | tostring) as $s | if $s == "" then "__AGENT_STATUSLINE_EMPTY__" else $s end;
            def reset_time($value; $fmt):
                if ($value | tostring | test("^[0-9]+$")) then ($value | tonumber | strflocaltime($fmt)) else $value end;
            . as $in
            | ( (.context_window.current_usage.input_tokens // 0)
            + (.context_window.current_usage.cache_creation_input_tokens // 0)
            + (.context_window.current_usage.cache_read_input_tokens // 0) ) as $tokens
            | (.context_window.context_window_size // 200000) as $size
            | ((.model.id // "") | sub("\\\\[.*\\\\]$"; "")) as $model
            | ($settings[0].modelSettings[$model].autoCompactWindow // "" | tostring) as $limit
            | (if ($limit | test("^[0-9]+$")) then ($limit | tonumber) else $size end) as $limit
            | ($tokens / $limit * 10000 | round / 100) as $pct
            | ([
                text(.workspace.current_dir),
                $tokens,
                $limit,
                text(window("five_hour"; "5h").used_percentage),
                text(reset_time(window("five_hour"; "5h").resets_at; "%H:%M")),
                text(window("seven_day"; "7d").used_percentage),
                text(reset_time(window("seven_day"; "7d").resets_at; "%d/%m")),
                $pct
            ] | @tsv),
            ($in
            | .context_window.used_percentage = ([$pct, 100] | min)
            | if .model.display_name then .model.display_name |= sub(" [(]1M context[)]"; " 1M") else . end
            | if .effort.level == "off" then del(.effort) else . end
            | tojson )' | string collect | string split \n)
        set render_json $fields[2]
        set fields (string split \t -- $fields[1])
    case '*'
        echo "agent-statusline: unknown harness '$harness'" >&2
        return 2
end

set fields (string replace -a __AGENT_STATUSLINE_EMPTY__ '' -- $fields)

set -l cwd $fields[1]
set -l tokens_used $fields[2]
set -l compact_limit $fields[3]
set -l used_pct $fields[8]

set -l dir_name (basename "$cwd")
set -l git_branch
test -n "$cwd"; and set git_branch (git -C "$cwd" --no-optional-locks branch --show-current 2>/dev/null)
set -l segment1 (printf '%b%s%b' $cyan $dir_name $reset)
if test -n "$git_branch"
    set segment1 "$segment1"(printf ' %b󰘬 %s%b' $magenta $git_branch $reset)
end

set -l segment4 (printf '%b󰆼 %s/%s [%s%%]%b' \
    (__agent_statusline_usage_color $used_pct) \
    (__agent_statusline_format_count $tokens_used 1) \
    (__agent_statusline_format_count $compact_limit 0) \
    (math --scale=0 "$used_pct") \
    $reset)

set -lx AGENT_REPO $segment1
set -lx AGENT_CONTEXT $segment4
set -lx AGENT_5H (__agent_statusline_rate_limit_segment 5h "$fields[4]" "$fields[5]")
set -lx AGENT_7D (__agent_statusline_rate_limit_segment 7d "$fields[6]" "$fields[7]")

set -l cols $COLUMNS
test -z "$cols"; and set cols (stty size </dev/tty 2>/dev/null | awk '{print $2}')
test -z "$cols"; and set cols (tput cols 2>/dev/null)
string match -qr '^[0-9]+$' -- "$cols"; or set cols 0

set -lx AGENT_WRAP
set -l output (__agent_statusline_render "$render_json" "$cwd" | string collect)

set -l stripped (string replace -ra '\e\][^\a\e]*(\e\\\\|\a)' '' -- "$output")
set stripped (string replace -ra '\e\[[0-9;]*m' '' -- "$stripped")
set -l wide_glyphs (string match -ar '[󰘬✻󰆼󰓅]' -- "$stripped" | count)
if test (math (string length -- "$stripped") + $wide_glyphs) -gt $cols
    set AGENT_WRAP 1
    set output (__agent_statusline_render "$render_json" "$cwd" | string collect)
end

printf '%s' "$output"
end

function __agent_statusline_render -a json cwd
    test -n "$cwd"; or set cwd $PWD
    set -l rendered (printf '%s' $json | STARSHIP_SHELL= starship statusline claude-code --path "$cwd" | string collect)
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

function __agent_statusline_rate_limit_segment -a label pct reset_at
    test -z "$pct"; and return

    set -l rounded (printf "%.0f" "$pct")
    set -l color (__agent_statusline_usage_color $rounded)

    if test -n "$reset_at"
        printf '%b%s %b%s%%%b %b%s%b' $dim $label $color $rounded $reset $dim $reset_at $reset
    else
        printf '%b%s %b%s%%%b' $dim $label $color $rounded $reset
    end
end
