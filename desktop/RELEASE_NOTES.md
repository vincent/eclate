Desktop builds of the latest `main`: the viewer and quiz in a window, plus machine generation. Replaced on every push, unsigned.

**Only the Linux build has been tried. The macOS and Windows builds are untested.**

## To generate machines

The viewer and quiz work on their own. Generation also needs, on your computer:

- [Node.js](https://nodejs.org)
- the [Claude Code](https://claude.com/claude-code) CLI, logged in (a run uses API credit)
- [Blender](https://www.blender.org)
- on Windows: the native `claude.exe`, and probably Git for Windows

## Install

**Linux** (x86_64, glibc 2.35+, WebKitGTK 4.1 and Ayatana AppIndicator):

```sh
sudo apt install libwebkit2gtk-4.1-0 libayatana-appindicator3-1   # Debian, Ubuntu
tar -xzf eclate-linux-x86_64.tar.gz
./eclate/eclate
```

**macOS** (15+, Apple Silicon): unzip, then clear the quarantine flag, or macOS refuses to open an unsigned app:

```sh
xattr -dr com.apple.quarantine Éclaté.app
```

**Windows** (x86_64, with WebView2): unzip and run `eclate\eclate.exe`. If SmartScreen warns: "More info", then "Run anyway".

`SHA256SUMS` lists the checksum of each archive.
