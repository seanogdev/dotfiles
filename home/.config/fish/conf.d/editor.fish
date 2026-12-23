if test (uname) = Darwin
    set -gx EDITOR "code --wait"
else
    set -gx EDITOR vim
end
set -gx VISUAL $EDITOR
