import hashlib, json, re, sys, tarfile
from pathlib import PurePosixPath
archive, expected_archive, expected_manifest = sys.argv[1:]
def require(ok, reason):
    if not ok:
        sys.exit(reason)
def digest(value):
    return hashlib.sha256(value).hexdigest()
require(digest(open(archive, "rb").read()) == expected_archive, "archive digest mismatch")
with tarfile.open(archive, "r:gz") as tar:
    files, seen = {}, set()
    for entry in tar:
        raw = entry.name.removeprefix("./")
        if raw in (".", "") and entry.isdir():
            require("." not in seen, "duplicate root")
            seen.add(".")
            continue
        key = PurePosixPath(raw)
        require(not key.is_absolute() and str(key) == raw and
                not any(x in (".", "..") or x.startswith(".") for x in key.parts) and
                "\\" not in raw and raw not in seen, "unsafe or duplicate member")
        seen.add(raw)
        if entry.isdir():
            continue
        require(entry.isreg() and 0 <= entry.size <= 1_000_000 and entry.mode in (0o644, 0o755), "unexpected archive member type, size or mode")
        files[raw] = tar.extractfile(entry).read()
require("release-manifest.json" in files, "manifest missing")
manifest = files.pop("release-manifest.json")
require(digest(manifest) == expected_manifest, "manifest digest mismatch")
manifest = json.loads(manifest)
rows = {row["path"]:row for row in manifest["files"]}
require(len(rows) == len(manifest["files"]) and files.keys() == rows.keys(), "archive path set differs from manifest")
for k, v in files.items():
    require(k.rsplit(".", 1)[-1] in {"md","json","js","mjs","html","css","sh","py"}, "non-source file")
    require(digest(v) == rows[k]["sha256"] and len(v) == rows[k]["bytes"], "file hash or size mismatch")
    v.decode("utf-8", errors="strict")
    require(b"\x00" not in v, "non-text bytes")
markers = {
    "private_key_header": rb"-----BEGIN (?:OPENSSH |RSA |EC |DSA |ENCRYPTED )?PRIVATE KEY-----",
    "private_token_shape": rb"(?:gh[pousr]_[0-9A-Za-z]{24,}|github_pat_[0-9A-Za-z_]{32,}|AIza[0-9A-Za-z_-]{35})",
    "linked_private_cloud": rb"https?://(?:chatgpt\.com/(?:c/|local/)|drive\.google\.com/(?:file/d/|open\?id=))",
    "workstation_path": rb"(?:/Users/[a-zA-Z0-9_.-]+/|[A-Z]:[\\/]+Users[\\/]+[a-zA-Z0-9_.-]+[\\/]|/home/(?!<|user[/ ])[^/\s\x22\x27{}]+/)",
}
hits = {name: sorted(k for k,v in files.items() if re.search(pattern, v)) for name, pattern in markers.items()}
print(json.dumps({"sourceRevision":manifest["sourceRevision"], "files":len(files), "hits":hits,
                  "noticeFiles":sorted(k for k in files if re.search(r"(^|/)(licen[cs]e|notice|copyright)", k, re.I))}, sort_keys=True))
