# seanogdev/dotfiles

This is a personal dotfiles repository that uses GNU Stow for symlink management and Homebrew for package installation, targeting macOS first. A Linux server also uses it, so guard Mac-only code with a `uname` check.

**Shell: Fish (`/opt/homebrew/bin/fish`) is the default shell. Use Fish for all commands unless noted otherwise.**

## Setup Commands

**Initial setup:**

```bash
# Install Homebrew first (if not already installed)
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"

# Run setup script (installs stow, links dotfiles, installs packages, installs fonts)
./scripts/setup.sh
```

**Install fonts from iCloud:**

```fish
./scripts/install-fonts.sh
```

**Update Homebrew packages:**

```fish
brew bundle install --global  # Install from .Brewfile
```

## Architecture

### Layout

Only `home/` is stowed. Its contents mirror `$HOME`: `home/.config/git/config` becomes `~/.config/git/config`. Everything outside `home/` stays in the repo: `scripts/` (setup and font install), `README.md`, `AGENTS.md`, `GLOSSARY.md`, `LICENSE`, `.editorconfig`. To link a new file, put it under `home/` at its `$HOME` path, then run `stow-local`.

### Private files

- Private skills live outside this repo, in `$PRIVATE_DOTFILES_DIR`. `stow-private` stows them into `~/.agents/skills/`, so every agent sees them, and links `~/.claude/skills/<name>` to `../../.agents/skills/<name>`. Don't link to or name their remote here.
- Fonts are the only files that come from iCloud: `$HOME/Library/Mobile Documents/com~apple~CloudDocs/Code/dotfiles/fonts/`.

### Skills

Two dotfiles-specific skills live at `home/.agents/skills/<name>/SKILL.md`: `manage-skills` and
`manage-stow`. General-purpose skills live in [seanogdev/skills](https://github.com/seanogdev/skills)
instead.

## Setup: Status Line

`agent-statusline` (`home/.config/fish/functions/agent-statusline.fish`) reads Claude Code's status line JSON, works out the directory and branch, token use against the auto-compact window and the 5h and 7d rate limits, and hands them to starship's `claude-code` profile (`home/.config/starship.toml`) through `AGENT_*` variables that `custom.agent_*` modules print. Starship has no module for those. The line breaks before the context when it would be wider than the terminal. The editor and GitHub links, dev-server ports and PR status are in the `session-pane` plugin in `seanogdev/skills`, not the status line.

- **Claude Code**: `~/.claude/settings.json` is not in this repo. Set `statusLine.command` to `/opt/homebrew/bin/fish -lc "agent-statusline claude"`, or the same with `/home/linuxbrew/.linuxbrew/bin/fish` on Linux.

## Linux

`setup.sh` filters `.Brewfile` on Linux instead of the file holding OS conditions, because `brew bundle dump` (`brew-backup`) rewrites it and would drop them.

## Maintenance

**Update all system tools (Homebrew, fish plugins, macOS, etc.):**

```fish
update-mac
```

## Gotchas

- **API keys live in the login keychain, or `~/.config/secrets/` on Linux, not in iCloud or a repo.** `keychain-set <NAME>` stores one. `conf.d/keychain.fish` exports only the names it lists, so add the name there too.
- **`.agents`/`AGENTS.md` is canonical for instructions, `.claude`/`CLAUDE.md` are symlinks to it**: `home/.claude/AGENTS.md -> ../.agents/AGENTS.md`. Stow projects both trees to `~/.agents/` and `~/.claude/`. Add new content under `home/.agents/`, then symlink it from `home/.claude/`.
- **The two personal skills are canonical at `home/.agents/skills/<name>/SKILL.md`**, the agentskills.io convention. `home/.claude/skills/<name>` is a symlink to `../../.agents/skills/<name>`, matching how `gh skill`-managed skills are laid out.
