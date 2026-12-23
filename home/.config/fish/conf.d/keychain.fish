# Secrets stored with keychain-set.
for name in ELEVENLABS_API_KEY OPEN_AI_I18N_TOKEN
    if test (uname) = Darwin
        set -l value (security find-generic-password -a $USER -s $name -w 2>/dev/null)
        and set -gx $name $value
    else if test -r $HOME/.config/secrets/$name
        set -gx $name (cat $HOME/.config/secrets/$name)
    end
end
