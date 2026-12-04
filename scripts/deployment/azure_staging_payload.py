"""Verify prebuilt publication data for the approved Duit staging release."""

import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil
import stat
import sys
import time
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, Request, build_opener

FRONTEND_COMMIT = "26db883578588c44247bea65815d62eb78e92a25"
FRONTEND_MANIFEST_SHA = "73e118779e20c0bd6084befb4d7c66e29036675818cda3a299f4328fd3b7f645"
ROLLBACK_MANIFEST_SHA = "b495e886dc8f74987127c86bf68f08a2ad0b31301e2a4f810af8a93ec2158eaa"
STAGING_API = b"https://api.duit-now.my"
HOSTS = ("app.duit-now.my", "duit-now.my", "ashy-field-0378c5600.4.azurestaticapps.net")


def sha(data):
    return hashlib.sha256(data).hexdigest()


def checked_manifest(bundle, name, expected_sha):
    path = bundle / name
    if bundle.is_symlink() or not stat.S_ISREG(path.lstat().st_mode):
        raise ValueError("manifest must be a regular file")
    data = path.read_bytes()
    if sha(data) != expected_sha:
        raise ValueError("manifest SHA-256 does not match the approved digest")
    return data


def verify_files(site, expected):
    if site.is_symlink() or not site.is_dir():
        raise ValueError("site must be a real directory")
    actual = {}
    for path in site.rglob("*"):
        mode = path.lstat().st_mode
        if stat.S_ISDIR(mode):
            continue
        if not stat.S_ISREG(mode):
            raise ValueError("site contains a symlink or non-regular file")
        actual[path.relative_to(site).as_posix()] = sha(path.read_bytes())
    if actual != expected:
        raise ValueError("site inventory or SHA-256 differs from manifest")


def verify(payload):
    frontend = payload / "frontend"
    if frontend.is_symlink():
        raise ValueError("frontend bundle must be a real directory")
    release = frontend / "release-sha.txt"
    if not stat.S_ISREG(release.lstat().st_mode) or release.read_bytes() != (FRONTEND_COMMIT + "\n").encode():
        raise ValueError("unexpected frontend release pin")
    expected_frontend = json.loads(checked_manifest(frontend, "dist-manifest.json", FRONTEND_MANIFEST_SHA))
    if len(expected_frontend) != 42 or "staticwebapp.config.json" not in expected_frontend:
        raise ValueError("unexpected frontend manifest inventory")
    verify_files(frontend / "site", expected_frontend)
    if not any(STAGING_API in path.read_bytes() for path in (frontend / "site" / "assets").glob("*.js")):
        raise ValueError("missing qualified staging API origin")

    rollback = payload / "rollback"
    rollback_manifest = checked_manifest(rollback, "source.sha256", ROLLBACK_MANIFEST_SHA)
    expected_rollback = {}
    for line in rollback_manifest.decode("ascii").splitlines():
        digest, filename = line.split("  ", 1)
        expected_rollback[filename] = digest
    verify_files(rollback / "site", expected_rollback)
    print("VERIFIED_PREBUILT_BUNDLES frontend=42 rollback=5")
    return {"deploy": (frontend / "site", expected_frontend), "rollback": (rollback / "site", expected_rollback)}


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def readback(operation, expected):
    if operation == "deploy":
        entry = next(name for name in expected if re.fullmatch(r"assets/index-[^/]+\.js", name))
        checks = {"/": (200, "index.html"), "/transactions": (200, "index.html"), "/" + entry: (200, entry)}
    else:
        checks = {"/": (200, "index.html"), "/landing.css": (200, "landing.css"),
                  "/login": (404, "404.html"), "/register": (404, "404.html")}

    opener = build_opener(NoRedirect)
    deadline = time.monotonic() + 120
    while time.monotonic() < deadline:
        try:
            for host in HOSTS:
                for route, (status, file) in checks.items():
                    request = Request("https://" + host + route, headers={"Cache-Control": "no-cache"})
                    try:
                        response = opener.open(request, timeout=8)
                    except HTTPError as error:
                        response = error
                    with response:
                        if response.code != status or sha(response.read(2_000_000)) != expected[file]:
                            raise ValueError("unexpected public content")
            print(f"VERIFIED_HTTPS_READBACK hosts={len(HOSTS)} routes_per_host={len(checks)}")
            return
        except (OSError, ValueError):
            time.sleep(5)
    raise ValueError("HTTPS readback did not converge to the approved artifact")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("payload", type=Path)
    operation = parser.add_mutually_exclusive_group()
    operation.add_argument("--stage", nargs=2, metavar=("OPERATION", "OUTPUT_DIR"))
    operation.add_argument("--readback", choices=("deploy", "rollback"))
    args = parser.parse_args()
    try:
        bundles = verify(args.payload)
        if args.stage:
            mode, output = args.stage
            if mode not in bundles:
                parser.error("stage mode must be deploy or rollback")
            site, manifest = bundles[mode]
            shutil.copytree(site, output)
            verify_files(Path(output), manifest)
            print(f"STAGED_PREBUILT_SITE files={len(manifest)}")
        if args.readback:
            readback(args.readback, bundles[args.readback][1])
    except OSError:
        sys.exit("AZURE_STAGING_CHECK_FAILED: bundle or output unavailable")
    except ValueError as error:
        sys.exit(f"AZURE_STAGING_CHECK_FAILED: {error}")


if __name__ == "__main__":
    main()
