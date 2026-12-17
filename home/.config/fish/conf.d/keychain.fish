# Secrets stored with keychain-set.
for name in ELEVENLABS_API_KEY OPEN_AI_I18N_TOKEN
    set -l value (security find-generic-password -a $USER -s $name -w 2>/dev/null)
    and set -gx $name $value
end
