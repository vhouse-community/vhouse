#!/usr/bin/env python3
"""Assemble a deterministic, review-only V-House plugin ZIP from canonical sources."""

import argparse
import hashlib
import json
import re
from pathlib import Path, PurePosixPath
from urllib.parse import urlsplit
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
PLUGIN = ROOT / "plugins/vhouse"
SKILL = ROOT / "skills/vhouse"


def https_url(value):
    if not isinstance(value, str):
        return False
    try:
        url = urlsplit(value)
        return url.scheme == "https" and bool(url.hostname) and not (url.username or url.password)
    except ValueError:
        return False


def submission_missing(extension):
    listing = extension["interface"]
    missing = [
        key for key in ("websiteURL", "supportURL", "privacyPolicyURL", "termsOfServiceURL")
        if not https_url(listing.get(key))
    ]
    if not https_url(extension["review"].get("demo_recording_url")):
        missing.append("demo_recording_url")
    return missing


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def package_entries():
    files = {name: (PLUGIN / name).read_bytes() for name in ("plugin.json", "mcp.json")}
    manifest_bytes = (SKILL / "manifest.json").read_bytes()
    manifest = json.loads(manifest_bytes)
    server = json.loads(files["mcp.json"])["mcpServers"]["vhouse"]
    if (server["url"], server["type"]) != (manifest["server"]["url"], manifest["server"]["transport"]):
        raise ValueError("Plugin MCP connection differs from canonical skill")

    api = (ROOT / "apps/api/src/mcp-community-tools.ts").read_text()
    match = re.search(r"const SKILL_MANIFEST_SHA256 = '([0-9a-f]{64})';", api)
    if not match or match[1] != sha256(manifest_bytes):
        raise ValueError("Skill manifest does not match the API's advertised digest")

    bundle = manifest["bundle"]
    hashes = manifest["filesSha256"]
    if (len(bundle) != len(set(bundle)) or not {"SKILL.md", "manifest.json"}.issubset(bundle)
            or set(hashes) != set(bundle) - {"manifest.json"}):
        raise ValueError("Skill bundle and digest inventory differ")
    for name in bundle:
        path = PurePosixPath(name)
        if (path.as_posix() != name or path.is_absolute() or ".." in path.parts
                or "\\" in name or any(part.startswith(".") for part in path.parts)
                or (name not in {"SKILL.md", "manifest.json"}
                    and not (path.parts[0] == "references" and path.suffix == ".md"))):
            raise ValueError(f"Unexpected skill bundle entry: {name}")
        source = SKILL.joinpath(*path.parts)
        if not source.resolve().is_relative_to(SKILL.resolve()) or source.is_symlink():
            raise ValueError(f"Skill entry escapes canonical directory: {name}")
        data = source.read_bytes()
        if name != "manifest.json" and sha256(data) != hashes[name]:
            raise ValueError(f"Skill digest mismatch: {name}")
        files[f"skills/vhouse/{name}"] = data

    files["assets/icon.png"] = (ROOT / "apps/web/public/pwa/icon-any-192.png").read_bytes()
    return files


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "dist/vhouse-plugin-preview.zip")
    parser.add_argument("--submission", action="store_true",
                        help="Require all submission URLs; never upload or publish")
    args = parser.parse_args()
    if args.output.suffix != ".zip":
        parser.error("Output must be a .zip archive")

    try:
        files = package_entries()
        if args.submission:
            missing = submission_missing(json.loads(files["plugin.json"])["extensions"]["com.openai"])
            if missing:
                raise ValueError("Submission preflight blocked: missing verified HTTPS fields: " + ", ".join(missing))
    except (OSError, KeyError, TypeError, ValueError) as error:
        parser.error(str(error))

    args.output.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(args.output, "w") as archive:
        for name, data in sorted(files.items()):
            entry = ZipInfo(name)
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, data, compress_type=ZIP_DEFLATED, compresslevel=9)
    print(f"Built local plugin archive: {args.output} ({len(files)} files); no upload or publication.")


if __name__ == "__main__":
    main()
