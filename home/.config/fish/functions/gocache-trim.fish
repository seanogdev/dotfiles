function gocache-trim --description 'Keep the Go build cache under a size cap'
    argparse h/help 'm/max-gb=' 'o/older-than=' 'w/watch=?' -- $argv; or return
    if set -q _flag_help
        echo 'Usage: gocache-trim [-m GB] [-o MINUTES] [-w [SECONDS]]'
        echo '  -m, --max-gb      trim when the cache is over this size (default 30)'
        echo '  -o, --older-than  delete entries unused for this long (default 120)'
        echo '  -w, --watch       repeat every SECONDS (default 120) until Ctrl-C'
        return
    end

    set -l max_gb (set -q _flag_max_gb; and echo $_flag_max_gb; or echo 30)
    # Go refreshes an entry's mtime at most once an hour, so a shorter age can delete entries a build is using.
    set -l older (set -q _flag_older_than; and echo $_flag_older_than; or echo 120)
    set -l cache (go env GOCACHE)

    while true
        set -l size_gb (du -sk $cache 2>/dev/null | awk '{print int($1/1048576)}')
        set -l free_gb (df -k $cache | awk 'NR==2{print int($4/1048576)}')
        if test $size_gb -gt $max_gb; or test $free_gb -lt 20
            find $cache -type f -mmin +$older -delete 2>/dev/null
            set -l after_gb (du -sk $cache 2>/dev/null | awk '{print int($1/1048576)}')
            echo (date +%H:%M) "trimmed $cache: $size_gb GB -> $after_gb GB, $free_gb GB free"
        else
            echo (date +%H:%M) "$cache: $size_gb GB, $free_gb GB free"
        end

        set -q _flag_watch; or break
        sleep (test -n "$_flag_watch"; and echo $_flag_watch; or echo 120)
    end
end
