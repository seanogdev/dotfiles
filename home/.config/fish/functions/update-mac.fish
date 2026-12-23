function update-mac --description="Update macOS and brew"
    command -q softwareupdate; and softwareupdate -i -a
    brew upgrade -gy
end
