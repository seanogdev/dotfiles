# Dotfiles 🏠

My macOS setup, which also runs on a Linux server, in one repo: Homebrew packages, Fish, Starship, Git and agent config, symlinked into `$HOME` with GNU Stow and kept in sync across machines.

```mermaid
flowchart LR
  subgraph PREP[" PREP "]
    direction TB
    brew(["🍺 Install Homebrew"])
    clone(["📥 Clone the repo"])
  end
  subgraph SETUP[" setup.sh "]
    direction TB
    stow(["🔗 Stow home/"])
    bundle(["📦 Brewfile"])
    node(["🟢 Node via pnpm"])
    fonts(["🔤 iCloud fonts"])
    shell(["🐟 Fish as shell"])
  end
  subgraph PRIVATE[" PRIVATE "]
    direction TB
    private(["🔒 stow-private"])
  end
  subgraph SKILLS[" SKILLS "]
    direction TB
    restore(["🧰 skills-restore"])
  end
  PREP ==> SETUP ==> PRIVATE ==> SKILLS

  classDef prep fill:#6366f1,stroke:#6366f1,color:#fff,font-weight:bold
  class brew,clone prep
  style PREP fill:#6366f114,stroke:#6366f1,stroke-width:2px,stroke-dasharray:6 4,color:#6366f1,font-weight:bold
  classDef setup fill:#0ea5e9,stroke:#0ea5e9,color:#fff,font-weight:bold
  class stow,bundle,node,fonts,shell setup
  style SETUP fill:#0ea5e914,stroke:#0ea5e9,stroke-width:2px,stroke-dasharray:6 4,color:#0ea5e9,font-weight:bold
  classDef private fill:#10b981,stroke:#10b981,color:#fff,font-weight:bold
  class private private
  style PRIVATE fill:#10b98114,stroke:#10b981,stroke-width:2px,stroke-dasharray:6 4,color:#10b981,font-weight:bold
  classDef skills fill:#d97706,stroke:#d97706,color:#fff,font-weight:bold
  class restore skills
  style SKILLS fill:#d9770614,stroke:#d97706,stroke-width:2px,stroke-dasharray:6 4,color:#d97706,font-weight:bold

  click brew href "https://brew.sh/" "Homebrew" _blank
  click clone href "https://github.com/seanogdev/dotfiles" "seanogdev/dotfiles" _blank
  click stow href "https://github.com/seanogdev/dotfiles/blob/main/scripts/setup.sh" "setup.sh" _blank
  click bundle href "https://github.com/seanogdev/dotfiles/blob/main/home/.Brewfile" ".Brewfile" _blank
  click node href "https://github.com/seanogdev/dotfiles/blob/main/scripts/setup.sh" "setup.sh" _blank
  click fonts href "https://github.com/seanogdev/dotfiles/blob/main/scripts/install-fonts.sh" "install-fonts.sh" _blank
  click shell href "https://github.com/seanogdev/dotfiles/blob/main/scripts/setup.sh" "setup.sh" _blank
  click private href "https://github.com/seanogdev/dotfiles/blob/main/home/.config/fish/functions/stow-private.fish" "stow-private" _blank
  click restore href "https://github.com/seanogdev/dotfiles/blob/main/home/.config/fish/functions/skills-restore.fish" "skills-restore" _blank
```

A new machine goes left to right: `setup.sh` does the middle step in one go, then two Fish functions bring in what the repo can't hold.

## Contents

- [🧱 What's inside](#-whats-inside)
- [📁 Layout](#-layout)
- [🚀 Setting up a new machine](#-setting-up-a-new-machine)
- [🔄 Pulling changes](#-pulling-changes)
- [🧰 Skills](#-skills)
- [📄 License](#-license)

## 🧱 What's inside

| Tool                         | Config                                                       |
| ---------------------------- | ------------------------------------------------------------ |
| 🍺 Homebrew                  | [`.Brewfile`](home/.Brewfile)                                |
| 🐟 Fish, with Fisher plugins | [`.config/fish`](home/.config/fish)                          |
| 🚀 Starship                  | [`.config/starship.toml`](home/.config/starship.toml)        |
| 🌱 Git                       | [`.config/git/config`](home/.config/git/config)              |
| 🐙 GitHub CLI                | [`.config/gh`](home/.config/gh)                              |
| 👻 Ghostty                   | [`.config/ghostty/config`](home/.config/ghostty/config)      |
| 🤖 Agents                    | [`.agents`](home/.agents), with [`.claude`](home/.claude) symlinked to it |

## 📁 Layout

Only `home/` is stowed, and it mirrors `$HOME`: `home/.config/git/config` becomes `~/.config/git/config`. Everything else (`scripts/`, docs, license) stays in the repo.

Private skills live outside this repo, and `stow-private` links them. Keys aren't in this repo either.

## 🚀 Setting up a new machine

The repo has to live at `~/projects/personal/dotfiles`. Both `scripts/setup.sh` and `home/.config/fish/conf.d/stow.fish` hardcode that path.

**1. Install Homebrew**

```sh
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

**2. Clone over HTTPS and run setup**

```sh
mkdir -p ~/projects/personal
git clone https://github.com/seanogdev/dotfiles.git ~/projects/personal/dotfiles
cd ~/projects/personal/dotfiles
./scripts/setup.sh
```

<details>
<summary><strong>What <code>setup.sh</code> does</strong></summary>

1. Installs stow and symlinks `home/` into `$HOME`. It stops if that moved an existing file from `$HOME` into the repo.
2. Installs the `.Brewfile` packages, Fisher included, then the Fish plugins.
3. Sets a global Node LTS with pnpm.
4. Copies the fonts from iCloud Drive.
5. Makes Fish the default shell.

</details>

**3. Bring in what the repo doesn't hold**

```fish
stow-private     # private skills
skills-restore   # the skills in ~/.agents/.skill-lock.json
```

`stow-private` needs the private files at `$PRIVATE_DOTFILES_DIR` first.

On Linux, install Homebrew, then follow the same steps. `setup.sh` installs only the command line packages, and skips the Docker config, fonts and the shell change.

## 🔄 Pulling changes

On a machine that already has the repo:

```fish
cd ~/projects/personal/dotfiles
git pull
stow-local   # only needed when files were added, renamed or removed
```

The files in `$HOME` are symlinks into this repo, so a pull changes them in place.

<details>
<summary><strong><code>git pull</code> reports diverged histories</strong></summary>

The remote history was rewritten. Nothing is wrong with your clone; it is holding commits that no longer exist. Check for local work you have not pushed, then take the remote copy:

```fish
git stash list; git status        # check first
git fetch origin
git reset --hard origin/main
stow-local
```

A reset also changes the files in `$HOME` in place. No relinking is needed unless paths moved.

</details>

## 🧰 Skills

Two skills are specific to this repo, so they live here at `home/.agents/skills/<name>/SKILL.md`:

| Skill                                                         | What it does                                       |
| ------------------------------------------------------------- | -------------------------------------------------- |
| [`manage-skills`](home/.agents/skills/manage-skills/SKILL.md) | Install, update and restore GitHub-hosted skills   |
| [`manage-stow`](home/.agents/skills/manage-stow/SKILL.md)     | Link new dotfiles into `$HOME` and fix stow issues |

`home/.claude/skills/<name>` is a symlink to `../../.agents/skills/<name>`.

The rest live in [seanogdev/skills](https://github.com/seanogdev/skills). They're installed with `gh skill` like any other third-party skill and tracked in its lock file, stowed from `home/.agents/.skill-lock.json`.

## 📄 License

MIT. See [LICENSE](LICENSE).
