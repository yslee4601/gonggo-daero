"""Build the reproducible company/address index from the KICOX distribution."""
import csv
import gzip
import hashlib
import io
import re
import sys
import zipfile
from pathlib import Path


def main():
    archive = Path(sys.argv[1])
    digest = hashlib.sha256(archive.read_bytes()).hexdigest()
    if digest != "5f5699a909601edb3adac4f63c3d2daa2a0d0c26135b0f58f6cdd52673745792":
        raise ValueError("Expected the official 2025-12-31 KICOX archive (see docs/THIRD_PARTY.md)")
    company_marker = re.compile(r"주식회사|\(주\)|㈜|유한회사|\(유\)|㈥")
    # Retain corporate road/building addresses only. Drop additional descriptive fields.
    street = re.compile(r"^(.+?(?:대로|로|길)\s*\d+(?:-\d+)?)(?=$|[\s,(])")
    records = set()
    with zipfile.ZipFile(archive) as z:
        file, = [s for s in z.namelist() if s.endswith("_20251231.csv")]
        with z.open(file) as stream:
            for row in csv.DictReader(io.TextIOWrapper(stream, encoding="cp949", newline="")):
                name = row["회사명"].strip()
                address = street.match(" ".join(row["공장주소"].split()))
                if company_marker.search(name) and address and "\t" not in name and "\n" not in name and "\r" not in name:
                    records.add(name + "\t" + address[1])
    path = Path(__file__).resolve().parents[1] / "data" / "official" / "kicox-20251231.tsv.gz"
    path.parent.mkdir(exist_ok=True)
    with path.open("wb") as out, gzip.GzipFile(fileobj=out, filename="", mode="wb", mtime=0) as gz:
        gz.write(("\n".join(sorted(records)) + "\n").encode("utf-8"))
    print(f"{len(records):,} distinct corporate factory addresses; {path.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
