"""Static validation script for EH Modern Reader (Manifest V3)."""

import fnmatch
import glob
import json
import os
import re
import struct
import sys


def main() -> int:
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    os.chdir(root)
    errors: list[str] = []

    # 1. Validate manifest.json
    with open("manifest.json", "r", encoding="utf-8") as f:
        manifest = json.load(f)

    if manifest.get("manifest_version") != 3:
        errors.append("manifest_version must be 3")

    def check_exists(rel: str) -> None:
        if not os.path.isfile(os.path.join(root, rel)):
            errors.append(f"Missing file referenced in manifest: {rel}")

    for rel in manifest.get("icons", {}).values():
        check_exists(rel)
    for rel in manifest.get("action", {}).get("default_icon", {}).values():
        check_exists(rel)
    check_exists(manifest["action"]["default_popup"])
    check_exists(manifest["options_page"])
    check_exists(manifest["background"]["service_worker"])
    for cs in manifest.get("content_scripts", []):
        for rel in cs.get("css", []) + cs.get("js", []):
            check_exists(rel)

    # 2. Validate PNG icons
    for size, rel in manifest.get("icons", {}).items():
        path = os.path.join(root, rel)
        if not os.path.isfile(path):
            continue
        with open(path, "rb") as f:
            header = f.read(24)
        if header[:8] != b"\x89PNG\r\n\x1a\n":
            errors.append(f"Invalid PNG header: {rel}")
        else:
            w, h = struct.unpack(">II", header[16:24])
            if w != int(size) or h != int(size):
                errors.append(f"Icon dimension mismatch {rel}: {w}x{h} != {size}x{size}")

    # 3. Validate JS imports/exports & web_accessible_resources coverage
    js_files = sorted(glob.glob("src/**/*.js", recursive=True))
    export_map: dict[str, set[str]] = {}
    for jf in js_files:
        with open(jf, "r", encoding="utf-8") as f:
            code = f.read()
        exports = set(
            re.findall(
                r"export\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z0-9_$]+)",
                code,
            )
        )
        export_map[os.path.normpath(os.path.join(root, jf))] = exports

    static_import_re = re.compile(r"import\s*\{([^}]+)\}\s*from\s*['\"]([^'\"]+)['\"]")
    dynamic_import_re = re.compile(r"import\(\s*['\"](\.\.?/[^'\"]+)['\"]\s*\)")

    for jf in js_files:
        with open(jf, "r", encoding="utf-8") as f:
            code = f.read()
        for m in static_import_re.finditer(code):
            names = [
                n.strip().split(" as ")[0].strip()
                for n in m.group(1).split(",")
                if n.strip()
            ]
            target = os.path.normpath(os.path.join(root, os.path.dirname(jf), m.group(2)))
            if not os.path.isfile(target):
                errors.append(f"Broken import in {jf}: {m.group(2)}")
                continue
            avail = export_map.get(target, set())
            for name in names:
                if name not in avail:
                    errors.append(
                        f"Missing export '{name}' in {m.group(2)} (imported by {jf})"
                    )
        for m in dynamic_import_re.finditer(code):
            target = os.path.normpath(os.path.join(root, os.path.dirname(jf), m.group(1)))
            if not os.path.isfile(target):
                errors.append(f"Broken dynamic import in {jf}: {m.group(1)}")

    # Verify all content & shared JS files match web_accessible_resources
    war_patterns = manifest.get("web_accessible_resources", [{}])[0].get("resources", [])
    for jf in js_files:
        posix_jf = jf.replace("\\", "/")
        if posix_jf.startswith(("src/content/", "src/shared/")):
            if not any(fnmatch.fnmatch(posix_jf, pat) for pat in war_patterns):
                errors.append(f"Not covered by web_accessible_resources: {posix_jf}")

    # 4. Validate HTML asset references
    html_files = sorted(glob.glob("src/**/*.html", recursive=True))
    attr_re = re.compile(r'(?:src|href)="([^"]+)"')
    for hf in html_files:
        with open(hf, "r", encoding="utf-8") as f:
            html = f.read()
        for m in attr_re.finditer(html):
            ref = m.group(1)
            if ref.startswith(("http://", "https://", "#")):
                continue
            target = os.path.normpath(os.path.join(root, os.path.dirname(hf), ref))
            if not os.path.isfile(target):
                errors.append(f"Broken HTML reference in {hf}: {ref}")

    print(
        f"Validated manifest.json, {len(js_files)} JS modules, "
        f"{len(html_files)} HTML pages, and {len(manifest.get('icons', {}))} PNG icons."
    )

    if errors:
        print("VALIDATION FAILED:")
        for err in errors:
            print("  -", err)
        return 1

    print("ALL VALIDATION CHECKS PASSED!")
    return 0


if __name__ == "__main__":
    sys.exit(main())
