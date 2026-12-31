# Antigravity Plugin

A personal dark UI theme plugin for Google Antigravity with animated starry sky wallpapers.

## Mods

Optional interface additions for the Antigravity desktop app on Windows. The theme plugin system cannot add UI, so they are embedded into `app.asar` by a patch script. The theme works without them.

| Mod                                    | Description                                                                                     |
| -------------------------------------- | ----------------------------------------------------------------------------------------------- |
| [effort-slider](mods/effort-slider.js) | A starry thinking effort slider next to the model selector. It drives the built-in effort menu. |

### Install

Quit Antigravity from the system tray, then run the script from the repository root.

```powershell
python scripts/patch_asar.py install
```

Run the same command again after every Antigravity update or after changing a mod.

### Uninstall

Quit Antigravity, then restore the original file.

```powershell
python scripts/patch_asar.py restore
```

### Notes

- Mods are read only from inside `app.asar`. No external scripts are loaded.
- The original `app.asar` is backed up to `~/.antigravity-mods/backup`.
- Tested with Antigravity 2.43.1.
