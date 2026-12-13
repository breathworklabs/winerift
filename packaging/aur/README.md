# winerift-bin packaging candidate

This directory is a candidate for review on an Arch Linux x86-64 machine. It has not been published to the AUR. The PKGBUILD repackages the signed Linux preview from GitHub Releases and pins its SHA-256 digest. It excludes Debian maintainer scripts and Ubuntu AppArmor policy.

The package archive was built with makepkg 7.1.0 on Ubuntu using an isolated tool directory and skipped dependency resolution. The package names were checked against the Arch core and extra indexes. A clean Arch build, runtime test and installation review are still needed.

On an Arch test system, inspect the recipe and run `makepkg --verifysource` and `makepkg -s` as a regular user. Compare `makepkg --printsrcinfo` with .SRCINFO. Run namcap on the recipe and generated package. Check the desktop entry and the winerift command, launch a test game under Firejail and test removal without touching existing saves. Only then submit the recipe and .SRCINFO via the maintainer's AUR account.

[Arch submission guidelines](https://wiki.archlinux.org/title/AUR_submission_guidelines)
