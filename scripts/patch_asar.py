import argparse
import hashlib
import json
import os
import shutil
import struct
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
APP = Path(os.environ["LOCALAPPDATA"]) / "Programs" / "antigravity"
TARGET = APP / "resources" / "app.asar"
BACKUPS = Path.home() / ".antigravity-mods" / "backup"
LOADER = "mod-loader.js"
MODS = "mods"
EXPECTED_MAIN = "dist/main.js"
BLOCK = 4 * 1024 * 1024


def read_asar(path):
    data = Path(path).read_bytes()
    _, header_size, _, length = struct.unpack("<4I", data[:16])
    header = json.loads(data[16 : 16 + length])
    return header, data[8 + header_size :]


def read_package(header, body):
    entry = header["files"]["package.json"]
    start = int(entry["offset"])
    return json.loads(body[start : start + entry["size"]])


def make_entry(content, offset):
    blocks = [content[i : i + BLOCK] for i in range(0, len(content), BLOCK)]
    return {
        "size": len(content),
        "offset": str(offset),
        "integrity": {
            "algorithm": "SHA256",
            "hash": hashlib.sha256(content).hexdigest(),
            "blockSize": BLOCK,
            "blocks": [hashlib.sha256(block).hexdigest() for block in blocks],
        },
    }


def build(source, output):
    header, body = read_asar(source)
    package = read_package(header, body)
    if package["main"] != EXPECTED_MAIN or {LOADER, MODS} & header["files"].keys():
        raise SystemExit("Source is already patched or has an unknown layout")
    package["main"] = LOADER
    mods = {}
    header["files"][MODS] = {"files": mods}
    additions = [
        (header["files"], "package.json", json.dumps(package, indent=2).encode()),
        (header["files"], LOADER, (HERE / LOADER).read_bytes()),
    ]
    for path in sorted((HERE.parent / MODS).glob("*.js")):
        additions.append((mods, path.name, path.read_bytes()))
    body = bytearray(body)
    for folder, name, content in additions:
        folder[name] = make_entry(content, len(body))
        body += content
    raw = json.dumps(header, separators=(",", ":"), ensure_ascii=False).encode()
    padded = raw + b"\0" * (-len(raw) % 4)
    prefix = struct.pack("<4I", 4, len(padded) + 8, len(padded) + 4, len(raw))
    Path(output).write_bytes(prefix + padded + body)
    return package["version"], list(mods)


def require_stopped():
    result = subprocess.run(
        ["tasklist", "/FI", "IMAGENAME eq Antigravity.exe", "/NH"],
        capture_output=True,
        text=True,
        errors="replace",
        check=True,
    )
    if "Antigravity.exe" in result.stdout:
        raise SystemExit("Quit Antigravity from the system tray first")


def backup_path(version):
    return BACKUPS / f"app-{version}.asar"


def install():
    require_stopped()
    package = read_package(*read_asar(TARGET))
    backup = backup_path(package["version"])
    if package["main"] != LOADER:
        BACKUPS.mkdir(parents=True, exist_ok=True)
        shutil.copy2(TARGET, backup)
    elif not backup.exists():
        raise SystemExit(f"Missing backup {backup}")
    staged = TARGET.with_name("app.asar.new")
    version, mods = build(backup, staged)
    os.replace(staged, TARGET)
    print(f"Installed {', '.join(mods)} for Antigravity {version}")


def restore():
    require_stopped()
    package = read_package(*read_asar(TARGET))
    if package["main"] != LOADER:
        raise SystemExit("Antigravity is not patched")
    staged = TARGET.with_name("app.asar.new")
    shutil.copy2(backup_path(package["version"]), staged)
    os.replace(staged, TARGET)
    print(f"Restored Antigravity {package['version']}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=["install", "restore"])
    args = parser.parse_args()
    if args.command == "install":
        install()
    else:
        restore()


if __name__ == "__main__":
    main()
