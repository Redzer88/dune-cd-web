#!/usr/bin/env python3
"""Extract every file from Dune (1992, CD version) DUNE.DAT.

Layout: u16 entry count, then 25-byte entries:
  16 bytes name (NUL padded, '\\' as dir separator), u32 size, u32 offset, u8 flag.

Usage: python3 -I tools/extract_dat.py DUNE.DAT source_assets/raw
"""
import os
import struct
import sys

ENTRY = 25


def main(dat_path, out_dir):
    size_total = os.path.getsize(dat_path)
    with open(dat_path, "rb") as f:
        (count,) = struct.unpack("<H", f.read(2))
        table = f.read(count * ENTRY)
        written = skipped = 0
        manifest = []
        seen = set()
        for i in range(count):
            e = table[i * ENTRY:(i + 1) * ENTRY]
            name = e[:16].split(b"\0")[0].decode("latin1")
            size, off = struct.unpack("<II", e[16:24])
            if not name or size == 0:
                skipped += 1
                continue
            if off + size > size_total:
                print(f"WARN out of range: {name} off={off} size={size}")
                skipped += 1
                continue
            rel = name.replace("\\", "/")
            dest = os.path.normpath(os.path.join(out_dir, rel))
            if not dest.startswith(os.path.normpath(out_dir) + os.sep):
                print(f"WARN unsafe path skipped: {name}")
                skipped += 1
                continue
            if dest in seen:  # duplicate name in archive: keep both
                base, ext = os.path.splitext(dest)
                dest = f"{base}__dup{i}{ext}"
                rel = os.path.relpath(dest, out_dir)
            seen.add(dest)
            os.makedirs(os.path.dirname(dest), exist_ok=True)
            f.seek(off)
            with open(dest, "wb") as o:
                o.write(f.read(size))
            manifest.append(f"{i}\t{rel}\t{size}\t{off}")
            written += 1
    with open(os.path.join(out_dir, "MANIFEST.tsv"), "w") as m:
        m.write("index\tpath\tsize\toffset\n" + "\n".join(manifest) + "\n")
    print(f"entries={count} written={written} skipped={skipped}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
