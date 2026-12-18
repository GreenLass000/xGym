"""Conserva copias íntegras de archivos históricos locales con procedencia."""
import hashlib
import json
import os
import tempfile
from pathlib import Path


def copy_originals(sources, output):
    target = output / 'origenes-locales'
    target.mkdir(parents=True, exist_ok=True, mode=0o700)
    count = 0
    for source in sources:
        source = Path(source).resolve()
        if not source.is_file():
            continue
        source_key = hashlib.sha256(str(source).encode()).hexdigest()[:16]
        directory = target / source_key
        directory.mkdir(mode=0o700, exist_ok=True)
        fd, tmp = tempfile.mkstemp(prefix='.copia-', dir=directory)
        digest = hashlib.sha256()
        try:
            with source.open('rb') as reader, os.fdopen(fd, 'wb') as writer:
                while True:
                    chunk = reader.read(1024 * 1024)
                    if not chunk:
                        break
                    digest.update(chunk)
                    writer.write(chunk)
                writer.flush()
                os.fsync(writer.fileno())
            hexdigest = digest.hexdigest()
            final = directory / (hexdigest + '.original')
            if not final.exists():
                os.replace(tmp, final)
            meta = directory / (hexdigest + '.meta.json')
            if not meta.exists():
                fd_meta, temp_meta = tempfile.mkstemp(prefix='.meta-', dir=directory)
                try:
                    with os.fdopen(fd_meta, 'w', encoding='utf-8') as writer:
                        json.dump({'origen': str(source), 'nombre': source.name,
                                   'sha256': hexdigest, 'copia': final.name}, writer, ensure_ascii=False, indent=2)
                        writer.write('\n')
                        writer.flush()
                        os.fsync(writer.fileno())
                    os.replace(temp_meta, meta)
                finally:
                    if os.path.exists(temp_meta):
                        os.unlink(temp_meta)
            fd_dir = os.open(directory, os.O_RDONLY | os.O_DIRECTORY)
            try:
                os.fsync(fd_dir)
            finally:
                os.close(fd_dir)
            count += 1
        finally:
            if os.path.exists(tmp):
                os.unlink(tmp)
    return count
