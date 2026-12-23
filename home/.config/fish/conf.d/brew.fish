# fish_add_path skips folders that don't exist, so each OS picks up its own.
fish_add_path /opt/homebrew/bin /home/linuxbrew/.linuxbrew/bin /home/linuxbrew/.linuxbrew/sbin
fish_add_path $HOME/bin
set -gx HOMEBREW_UPGRADE_GREEDY_CASKS 1
