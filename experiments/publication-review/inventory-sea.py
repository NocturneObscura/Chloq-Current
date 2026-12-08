"""Inventory exact inputs to reviewed CHLOQ SEA build; never runs EXE."""
import argparse, hashlib, json, re, stat
from pathlib import Path

def digest(b):
    return hashlib.sha256(b).hexdigest()

def read(p):
    p = Path(p)
    if not stat.S_ISREG(p.lstat().st_mode):
        raise ValueError("input not a regular file")
    return p.read_bytes()

def unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate JSON key")
        result[key] = value
    return result

def require(ok, reason):
    if not ok:
        raise ValueError(reason)

p = argparse.ArgumentParser(description=__doc__)
for arg in ("config","blob","exe","exe-sha","blob-sha","recipe-commit"):
    p.add_argument("--"+arg, required=True)
a = p.parse_args()
require(re.fullmatch(r"[0-9a-f]{40}",a.recipe_commit), "commit must be exact SHA")
exe, blob = read(a.exe), read(a.blob)
require(digest(exe)==a.exe_sha and digest(blob)==a.blob_sha, "blob/EXE digest mismatch")
require(exe.count(blob)==1, "exact blob not uniquely present; verify actual PE resource separately")
cfg_path=Path(a.config).absolute()
cfg=json.loads(read(cfg_path), object_pairs_hook=unique)
require(cfg["main"]=="bootstrap.cjs" and not cfg["useSnapshot"] and not cfg["useCodeCache"]
        and cfg["execArgvExtension"]=="none", "unexpected SEA settings")
assets=cfg["assets"]
manifest_key="payload/release-manifest.json"
def asset(name):
    return read(cfg_path.parent / assets[name])
data=asset(manifest_key)
require(digest(data)=="8b09c017e09ec78aabef59a72d9d6b201895b7fe1af1cc94439b8bb16ea04cc5","manifest digest mismatch")
mf=json.loads(data, object_pairs_hook=unique)
require(mf["sourceRevision"]=="15a541fef11bd52953f9a10e61a21910b41b2db6"
        and len(mf["files"])==112 and mf["totalBytes"]==750642,"payload metadata mismatch")
extras={manifest_key:"source-manifest","node-notices":"bundled-upstream-notices",
        "windows-app-readiness":"bundled-chloq-packaging-code"}
test_extras={
    "shutdown-phase-probe": ("bundled-test-only-shutdown-instrumentation", "e7f7065a0843c157983ded078db3935e4e88f8f71fab15a7326468335ed0ba90"),
    "software-hardware-readings": ("bundled-test-only-unavailable-WMI-adapter", "ea9616a3b26791dc9ed407f98c9006838e4b866897d8f4a511c2c0eae2c31e20"),
}
for name,(role,_) in test_extras.items():
    if name in assets:
        extras[name]=role
expected=set(extras)
facts=[]
def add(name, role, b, recorded_hash=None):
    h=digest(b)
    require(recorded_hash is None or h==recorded_hash,"asset digest mismatch")
    require(b in blob, "raw asset bytes absent from pinned SEA blob")
    facts.append(dict(name=name,kind=role,bytes=len(b),sha256=h))
for f in mf["files"]:
    path=f["path"]
    require(re.fullmatch(r"[A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.-]+)*",path)
            and not ({".",".."} & set(path.split("/"))), "ambiguous asset path")
    name="payload/"+path
    require(name.casefold() not in {x.casefold() for x in expected},"colliding asset")
    expected.add(name)
    b=asset(name)
    require(len(b)==f["bytes"],"asset size mismatch")
    add(name,"bundled-chloq-payload",b,f["sha256"])
require(set(assets)==expected,"SEA config embeds unreviewed or missing assets")
for k,kind in extras.items():
    add(k,kind,asset(k),{
        "node-notices":"ed34dd8e3f0a78dbaf00d0444ce8e285b015b765379c2e17880455f70370f8e9",
        "windows-app-readiness":"cbe262c6654cc5a52fdc672a479babe36c129f237769a30155bf192217fc28ec",
    }.get(k, test_extras.get(k, (None,None))[1]))
add("bootstrap.cjs","embedded-sea-entrypoint",read(cfg_path.parent / cfg["main"]))
report=dict(schemaVersion=1, releaseCleared=False, artifactSha256=a.exe_sha, blobSha256=a.blob_sha,
            recipeCommit=a.recipe_commit, sourceRevision=mf["sourceRevision"],
            injectedAssets=len(assets), embeddedMainCount=1,
            completePEVerification="Run pinned inspect-pe.py verify-injected separately. This script checks reviewed configuration and exact byte presence, not parsing all SEA internals.",
            exposure="Readable application sources are embedded. This inventory is private.",
            classification=[
                {"component":"Node.js 24.22.3 win-x64","role":"bundled base PE; upstream LICENSE embedded and hash-checked","upstreamArchiveSha256":"e612af99f626ab415ea225af6bce5c971feb448cb5cae250bb1c3fa50c5f7d9f",
                 "unmodifiedNodeExeSha256":"86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6"},
                {"component":"Node.js 24.22.3 linux-x64","role":"build only"},
                {"component":"postject 1.0.0-alpha.6","role":"hashed injector used at build only; injector JS not an expected asset"},
                {"component":"CHLOQ and Windows packaging shims","role":"bundled; public source exposure and third-party provenance require review"},
                {"component":"models / native inference runtime","role":"not in reviewed asset set"}],
            files=sorted(facts,key=lambda f:f["name"]))
print(json.dumps(report,sort_keys=True,indent=2))
