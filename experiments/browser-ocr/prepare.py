"""Prepare verified, same-origin assets for the isolated OCR experiment."""
import hashlib
import json
import pathlib
import shutil
import subprocess
import tempfile
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent
RUNTIME = json.loads((ROOT / 'runtime-manifest.json').read_text(encoding='utf-8-sig'))


def fingerprint(file):
    with file.open('rb') as stream:
        digest = hashlib.file_digest(stream, 'sha256').hexdigest()
    return {'bytes': file.stat().st_size, 'sha256': digest}


def matches(file, expected):
    return file.is_file() and fingerprint(file) == {key: expected[key] for key in ('bytes', 'sha256')}


def ensure_model(expected, target):
    if not matches(target, expected):
        target.parent.mkdir(parents=True, exist_ok=True)
        # Never truncate an existing model before the replacement has passed verification.
        with tempfile.NamedTemporaryFile(dir=target.parent, suffix='.download', delete=False) as stream:
            temporary = pathlib.Path(stream.name)
        try:
            with urllib.request.urlopen(expected['source'], timeout=120) as response, temporary.open('wb') as stream:
                shutil.copyfileobj(response, stream)
            if not matches(temporary, expected):
                raise ValueError(f"Model size/SHA256 mismatch: {expected['file']}")
            temporary.replace(target)
        finally:
            temporary.unlink(missing_ok=True)
    return dict(expected)


def main():
    # Fail before copying or downloading if the prebundled Worker is not compatible.
    subprocess.run(['node', str(ROOT / 'runtime-audit.mjs')], cwd=ROOT, check=True)
    assets = ROOT / 'public/assets'
    assets.mkdir(parents=True, exist_ok=True)
    models = json.loads((ROOT / 'model-manifest.json').read_text(encoding='utf-8-sig'))
    result = [ensure_model(model, assets / model['file']) for model in models]
    for name in RUNTIME['files']:
        source = ROOT / 'node_modules/onnxruntime-web/dist' / name
        shutil.copy2(source, assets / name)
        result.append({'file': name, 'source': 'onnxruntime-web@' + RUNTIME['ortVersion'] + '/dist/' + name, **fingerprint(source)})
    # Do not remove legacy assets; old evidence and prepared directories are preserved.
    manifest = ROOT / 'asset-manifest.json'
    with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=ROOT, suffix='.json.tmp', delete=False) as stream:
        temporary = pathlib.Path(stream.name)
        json.dump(result, stream, indent=2)
    try:
        temporary.replace(manifest)
    finally:
        temporary.unlink(missing_ok=True)
    print(json.dumps(result, indent=2))


if __name__ == '__main__':
    main()
