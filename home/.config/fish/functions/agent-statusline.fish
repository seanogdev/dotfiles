#!/opt/homebrew/bin/fish

function agent-statusline -a harness label
    test -z "$harness"; and set harness claude

set -g reset '\033[0m'
set -g dim '\033[38;5;242m'
set -g green '\033[1;32m'
set -g amber '\033[1;33m'
set -g red '\033[1;31m'

set -l cyan '\033[1;36m'
set -l magenta '\033[1;35m'
set -l orange '\033[38;5;208m'
set -l periwinkle '\033[38;5;111m'
set -l blue '\033[38;5;75m'
set -l gold '\033[38;5;220m'
set -l rose '\033[38;5;167m'
set -l lime '\033[38;5;149m'

set -l optimal_limit 200000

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
                text(.model.display_name),
                text(.workspace.current_dir),
                ( (.context_window.current_usage.input_tokens // 0)
                + (.context_window.current_usage.cache_creation_input_tokens // 0)
                + (.context_window.current_usage.cache_read_input_tokens // 0) ),
                (.context_window.context_window_size // 200000),
                text(.effort.level),
                text(window("five_hour"; "5h").used_percentage),
                text(window("five_hour"; "5h").resets_at),
                text(window("seven_day"; "7d").used_percentage),
                text(window("seven_day"; "7d").resets_at)
            ] | @tsv' | string split \t)
    case '*'
        echo "agent-statusline: unknown harness '$harness'" >&2
        return 2
end

set fields (string replace -a __AGENT_STATUSLINE_EMPTY__ '' -- $fields)

set -l model (string replace " (1M context)" " 1M" -- $fields[1])
set -l cwd $fields[2]
set -l tokens_used $fields[3]
set -l context_size $fields[4]
set -l effort $fields[5]

set -l dir_name (basename "$cwd")
set -l git_branch
test -n "$cwd"; and set git_branch (git -C "$cwd" --no-optional-locks branch --show-current 2>/dev/null)
set -l segment1 (printf '%b%s%b' $cyan $dir_name $reset)
if test -n "$git_branch"
    set segment1 "$segment1"(printf ' %b󰘬 %s%b' $magenta $git_branch $reset)
end

set -l model_icon ✻
set -l model_icon_color $orange
set -l model_color $orange

if string match -qi "*haiku*" "$model"
    set model_color $periwinkle
else if string match -qi "*sonnet*" "$model"
    set model_color $blue
else if string match -qi "*opus*" "$model"
    set model_color $rose
end
set -l segment2 (printf '%b%s%b %b%s%b' $model_icon_color $model_icon $reset $model_color $model $reset)

set -l segment3 ""
if test -n "$effort" -a "$effort" != off
    set -l effort_color
    switch $effort
        case minimal low
            set effort_color $periwinkle
        case medium
            set effort_color $blue
        case high xhigh max
            set effort_color $gold
        case '*'
            set effort_color $rose
    end
    set segment3 (printf '%b󰓅 %s%b' $effort_color $effort $reset)
end

set -l segment3b ""
set -l ports (__agent_statusline_dev_server_ports "$cwd")
if test -n "$ports"
    set -l links
    for port in $ports[1..3]
        set -a links (__agent_statusline_osc8 "http://localhost:$port" ":$port")
    end
    set segment3b (printf '%b󰖟 %s%b' $lime (string join ' ' $links) $reset)
end

set -l segment3c ""
set -l segment3d ""
if test -n "$cwd"
    set -l root (git -C "$cwd" --no-optional-locks rev-parse --show-toplevel 2>/dev/null)
    test -z "$root"; and set root $cwd
    set -l target (string replace -a ' ' %20 -- $root)
    set segment3c (printf '%b%s%b' $blue (__agent_statusline_osc8 "vscode://file$target" "󰨞 code") $reset)
    set -l remote (git -C "$cwd" --no-optional-locks remote get-url origin 2>/dev/null)
    set -l slug (string match -r --groups-only 'github\.com[:/](.+?)(?:\.git)?/?$' -- "$remote")
    if test -n "$slug"
        set segment3d (printf '%b%s%b' '\033[97m' (__agent_statusline_osc8 "https://github.com/$slug" "󰊤") $reset)
    end
end

test -z "$tokens_used"; and set tokens_used 0
test -z "$context_size"; and set context_size 200000
set -l used_pct (math --scale=2 "($tokens_used / $optimal_limit) * 100")
set -l segment4 (printf '%b󰆼 %s/%s [%s%%]%b' \
    (__agent_statusline_usage_color $used_pct) \
    (__agent_statusline_format_count $tokens_used 1) \
    (__agent_statusline_format_count $context_size 0) \
    (math --scale=0 "$used_pct") \
    $reset)

set -lx AGENT_LABEL
if test -n "$label"
    set -l label_color $amber
    test "$label" = personal; and set label_color $lime
    set AGENT_LABEL (printf '%b%s%b' $label_color $label $reset)
end
set -lx AGENT_REPO $segment1
set -lx AGENT_MODEL $segment2
set -lx AGENT_EFFORT $segment3
set -lx AGENT_PORTS $segment3b
set -lx AGENT_EDITOR $segment3c
set -lx AGENT_GITHUB $segment3d
set -lx AGENT_CONTEXT $segment4
set -lx AGENT_5H (__agent_statusline_rate_limit_segment 5h "$fields[6]" "$fields[7]" "+%H:%M")
set -lx AGENT_7D (__agent_statusline_rate_limit_segment 7d "$fields[8]" "$fields[9]" "+%d/%m")

set -l cols $COLUMNS
test -z "$cols"; and set cols (stty size </dev/tty 2>/dev/null | awk '{print $2}')
test -z "$cols"; and set cols (tput cols 2>/dev/null)
string match -qr '^[0-9]+$' -- "$cols"; or set cols 0

set -lx AGENT_WRAP
set -l output (__agent_statusline_render "$input" "$cwd" $used_pct | string collect)

set -l stripped (string replace -ra '\e\][^\a\e]*(\e\\\\|\a)' '' -- "$output")
set stripped (string replace -ra '\e\[[0-9;]*m' '' -- "$stripped")
set -l wide_glyphs (string match -ar '[󰘬✻󰆼󰓅󰖟󰨞󰊤]' -- "$stripped" | count)
if test (math (string length -- "$stripped") + $wide_glyphs) -gt $cols
    set AGENT_WRAP 1
    set output (__agent_statusline_render "$input" "$cwd" $used_pct | string collect)
end

printf '%s' "$output"
end

function __agent_statusline_render -a input cwd used_pct
    test -n "$cwd"; or set cwd $PWD
    set -l rendered (printf '%s' $input | jq -c --argjson pct $used_pct '.context_window.used_percentage = ([$pct, 100] | min)' | STARSHIP_SHELL= starship statusline claude-code --path "$cwd" | string collect)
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

function __agent_statusline_osc8 -a url label
    set -l st (printf '\e\\')
    printf '\e]8;;%s%s%s\e]8;;%s' $url $st $label $st
end

function __agent_statusline_dev_server_ports -a root
    test -n "$root"; or return

    set -l listeners (lsof +c 0 -nP -iTCP -sTCP:LISTEN -F pcn 2>/dev/null | awk '
        /^p/ { pid = substr($0, 2) }
        /^c/ { skip = substr($0, 2) ~ /^(agent-browser|Google Chrome for Testing)/ }
        /^n/ && !skip {
            n = split(substr($0, 2), parts, ":")
            port = parts[n]
            if (port ~ /^[0-9]+$/ && !seen[pid " " port]++) print pid, port
        }')
    test -n "$listeners"; or return

    set -l pids (printf '%s\n' $listeners | awk '{print $1}' | sort -u | paste -sd, -)
    set -l matched (lsof -a -d cwd -p $pids -Fpn 2>/dev/null | awk -v root="$root" '
        /^p/ { pid = substr($0, 2) }
        /^n/ {
            cwd = substr($0, 2)
            if (cwd == root || index(cwd, root "/") == 1) print pid
        }')
    test -n "$matched"; or return

    set -l ports
    for entry in $listeners
        set -l parts (string split ' ' -- $entry)
        if contains -- $parts[1] $matched
            set -a ports $parts[2]
        end
    end
    test -n "$ports"; or return

    printf '%s\n' $ports | sort -un | awk '
        $1 >= 3000 && $1 <= 9999 { dev[++d] = $1; next }
        { rest[++r] = $1 }
        END { for (i = 1; i <= d; i++) print dev[i]; for (i = 1; i <= r; i++) print rest[i] }'
end

