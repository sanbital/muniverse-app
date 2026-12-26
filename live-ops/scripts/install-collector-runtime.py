"""Install a pinned Microsoft browser automation runtime from the npm registry."""
import hashlib
import base64
import io
import json
import os
import tarfile
import urllib.request
from pathlib import Path

version = "1.66.0"
destination = Path(os.environ["LOCALAPPDATA"]) / "Muniverse" / "LiveCollector" / "runtime" / ("playwright-core-" + version)
if (destination / "package" / "index.mjs").exists():
    print(json.dumps({"installed": True, "version": version, "reused": True}))
    raise SystemExit()
metadata = json.load(urllib.request.urlopen("https://registry.npmjs.org/playwright-core/" + version, timeout=20))
assert metadata["name"] == "playwright-core" and metadata["version"] == version
url = metadata["dist"]["tarball"]
assert url.startswith("https://registry.npmjs.org/playwright-core/")
data = urllib.request.urlopen(url, timeout=30).read()
expected = metadata["dist"]["integrity"]
assert expected == "sha512-" + base64.b64encode(hashlib.sha512(data).digest()).decode()
destination.mkdir(parents=True, exist_ok=True)
with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as archive:
    for member in archive.getmembers():
        target = (destination / member.name).resolve()
        if not target.is_relative_to(destination.resolve()) or member.issym() or member.islnk():
            raise ValueError("Unexpected archive path")
    archive.extractall(destination, filter="data")
print(json.dumps({"installed": True, "version": version, "integrityVerified": True}))

