"""Build-time only. Pin the exact files the offline CPU loaders consume."""
import hashlib
from pathlib import Path
import shutil
import time
from urllib.request import urlopen

from backend.xiaoxu_rerank import _SHA256 as RERANKER

ENCODER = {
    "config.json": "3853a7979202c348751b753e36f579c41d8da7d36af617d3d907e1fc9b441f2a",
    "model.safetensors": "354763b9b1357bc9c44f62c6be2276321081ed2567773608c0d0785b61d5a026",
    "tokenizer.json": "48cea5d44424912a6fd1ea647bf4fe50b55ab8b1e5879c3275f80e339e8fae26",
}


def fetch(directory, repo, revision, files):
    directory.mkdir(parents=True)
    for name, digest in files.items():
        dest = directory / name
        url = f"https://huggingface.co/{repo}/resolve/{revision}/{name}"
        for attempt in range(3):
            try:
                with urlopen(url, timeout=120) as source, dest.open("wb") as target:
                    shutil.copyfileobj(source, target, 1024 * 1024)
                break
            except OSError:
                if attempt == 2:
                    raise
                time.sleep(5 * (attempt + 1))
        with dest.open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != digest:
                raise ValueError(f"Checksum mismatch: {repo}/{name}")
        print(f"Verified {repo}/{name}")


if __name__ == "__main__":
    root = Path("/opt/shixu")
    fetch(root / "bge", "BAAI/bge-small-zh-v1.5",
          "7999e1d3359715c523056ef9478215996d62a620", ENCODER)
    fetch(root / "rerank", "cross-encoder/mmarco-mMiniLMv2-L12-H384-v1",
          "1427fd652930e4ba29e8149678df786c240d8825", RERANKER)
