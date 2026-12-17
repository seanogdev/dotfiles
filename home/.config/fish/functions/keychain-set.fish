function keychain-set --description "Store a secret in the login keychain for conf.d/keychain.fish to export"
    if contains -- -h $argv; or contains -- --help $argv
        echo "usage: keychain-set <ENV_VAR_NAME>"
        echo "Prompts for the value. Add the name to conf.d/keychain.fish so new shells export it."
        return 0
    end
    if test (count $argv) -ne 1
        echo "usage: keychain-set <ENV_VAR_NAME>" >&2
        return 1
    end
    # With -w last, security prompts for the value, so it stays out of argv and history.
    security add-generic-password -U -a $USER -s $argv[1] -w
    and set -gx $argv[1] (security find-generic-password -a $USER -s $argv[1] -w)
end
