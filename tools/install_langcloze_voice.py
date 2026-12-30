"""Explicit, optional installation of pinned TinyASR German local media."""
from __future__ import annotations

import argparse
import hashlib
import pathlib
import tempfile
import urllib.request
from contextlib import closing

REVISION = "c2e03f26442ab2e4b9e14c3919a85eede2f86d84"
BASE = "https://raw.githubusercontent.com/dkaraush/tinyasr/" + REVISION + "/"
ASSETS = (
    ("web/tinyasr.wasm", "_langcloze-tinyasr.wasm", 885977,
     "feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7"),
    ("models/silero_vad.onnx.gz", "_langcloze-tinyasr-vad.onnx.gz", 1936861,
     "4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13"),
    ("models/fr-de.tzf.gz", "_langcloze-tinyasr-fr-de.tzf.gz", 32274593,
     "bad824503ae2250abab9004e36e863746e540209e01200a2294314e185a6b226"),
)


def verified(path: pathlib.Path, size: int, sha256: str) -> bool:
    if not path.is_file() or path.stat().st_size != size:
        return False
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest() == sha256


def copy_verified(source, target: pathlib.Path, size: int, sha256: str) -> None:
    digest = hashlib.sha256()
    total = 0
    with target.open("wb") as stream:
        while chunk := source.read(1024 * 1024):
            total += len(chunk)
            if total > size:
                raise ValueError(f"Oversized asset: {target.name}")
            digest.update(chunk)
            stream.write(chunk)
    if total != size or digest.hexdigest() != sha256:
        raise ValueError(f"SHA-256/size mismatch: {target.name}")


def install(media: pathlib.Path, source_dir: pathlib.Path | None = None) -> None:
    media = media.resolve(strict=True)
    if not media.is_dir():
        raise ValueError("--media must be an existing collection.media directory")
    # Verify all new assets before publishing any. Temp files are on the
    # destination volume but outside collection.media so Anki cannot sync them.
    with tempfile.TemporaryDirectory(prefix="langcloze-speech-", dir=media.parent) as tmp:
        staged = []
        for relative, name, size, sha in ASSETS:
            dest = media / name
            if dest.is_symlink() or dest.exists() and not dest.is_file():
                raise ValueError(f"Unexpected media destination: {dest}")
            if verified(dest, size, sha):
                print("Verified existing", name)
                continue
            target = pathlib.Path(tmp) / name
            if source_dir is None:
                print("Downloading pinned", relative)
                source = urllib.request.urlopen(BASE + relative, timeout=60)
            else:
                source = (source_dir / relative).open("rb")
            with closing(source):
                copy_verified(source, target, size, sha)
            staged.append((target, dest))
        for target, dest in staged:
            target.replace(dest)
            print("Installed", dest.name)
    print("Offline German speech assets verified. Deploy Langcloze media/templates and sync normally.")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--media", type=pathlib.Path, required=True,
                        help="Existing Anki collection.media directory (explicit; no default profile)")
    parser.add_argument("--source-dir", type=pathlib.Path,
                        help="Optional offline TinyASR checkout with web/ and models/ assets at the pinned revision")
    args = parser.parse_args()
    install(args.media, args.source_dir)


if __name__ == "__main__":
    main()
