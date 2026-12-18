#!/usr/bin/env python3
"""Copia local reanudable de la agenda y ejercicios accesibles de Harbiz."""
import argparse
import asyncio
import contextlib
import fcntl
import json
import os
import re
import sqlite3
import subprocess
import sys
import tempfile
import uuid
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo
from historicos import copy_originals

HERE = Path(__file__).resolve().parent
CLIENT_DIR = HERE.parent / 'harbiz-cliente-token-automatico' / 'harbiz-ws'
DEFAULT_OUTPUT = HERE / 'datos-privados'
NO_EXERCISE_EVENT_TYPES = frozenset({'videoSession', 'cardio', 'document', 'registerActivity'})


class ExtractionError(RuntimeError):
    """Mensaje controlado que se puede enseñar sin exponer datos de sesión."""


def validate_output(path):
    repo = HERE.parents[1]
    path = path.resolve()
    if path == repo or repo in path.parents:
        check = subprocess.run(['git', 'check-ignore', '-q', '--no-index', str(path) + '/'],
                               cwd=repo, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if check.returncode != 0:
            raise ExtractionError('La carpeta de salida dentro del repositorio debe estar ignorada por Git')


def event_day(item):
    value = item.get('date', {}).get('$date')
    if not isinstance(value, (int, float)):
        raise ValueError('Evento sin fecha EJSON válida; se detiene para evitar omisiones')
    return datetime.fromtimestamp(value / 1000, ZoneInfo('Europe/Madrid')).date().isoformat()


def event_utc_day(item):
    value = item.get('date', {}).get('$date')
    if not isinstance(value, (int, float)):
        raise ValueError('Evento sin fecha EJSON válida; se detiene para evitar omisiones')
    return datetime.fromtimestamp(value / 1000, timezone.utc).date().isoformat()


def safe_id(value):
    if not isinstance(value, str) or not re.fullmatch(r'[A-Za-z0-9_-]+', value):
        raise ValueError('ID de evento inválido; se detiene para evitar rutas inseguras')
    return value


def atomic_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    fd, temp = tempfile.mkstemp(prefix='.pendiente-', dir=path.parent)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as stream:
            json.dump(value, stream, ensure_ascii=False, indent=2)
            stream.write('\n')
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temp, path)
        sync_directory(path.parent)
    finally:
        with contextlib.suppress(FileNotFoundError):
            os.unlink(temp)


def sync_directory(path):
    fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


class Archive:
    def __init__(self, root):
        self.root = root
        root.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.lock = (root / '.extraccion.lock').open('a')
        try:
            fcntl.flock(self.lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            self.lock.close()
            raise ExtractionError('Ya hay una extracción activa en esta carpeta') from None
        self.db = sqlite3.connect(root / 'estado.sqlite3')
        os.chmod(root / 'estado.sqlite3', 0o600)
        self.db.executescript('''
            PRAGMA journal_mode=WAL;
            PRAGMA synchronous=FULL;
            CREATE TABLE IF NOT EXISTS events (
                id TEXT PRIMARY KEY, day TEXT NOT NULL, raw TEXT NOT NULL,
                complete INTEGER NOT NULL DEFAULT 0, detail TEXT);
            CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        ''')

    def close(self):
        self.db.close()
        self.lock.close()

    def get(self, key):
        row = self.db.execute('SELECT value FROM state WHERE key=?', (key,)).fetchone()
        return row[0] if row else None

    def set(self, key, value):
        self.db.execute('INSERT OR REPLACE INTO state VALUES (?,?)', (key, value))
        self.db.commit()

    def save_page(self, events):
        with self.db:
            for item in events:
                ident = safe_id(item.get('_id'))
                day = event_day(item)
                raw = json.dumps(item, ensure_ascii=False, sort_keys=True)
                previous = self.db.execute('SELECT day,raw FROM events WHERE id=?', (ident,)).fetchone()
                if previous and (previous[0] != day or previous[1] != raw):
                    old_file = self.root / 'dias' / previous[0] / (ident + '.json')
                    if old_file.exists():
                        revision = self.root / 'revisiones' / previous[0]
                        revision.mkdir(parents=True, exist_ok=True, mode=0o700)
                        os.replace(old_file, revision / (ident + '-' + uuid.uuid4().hex + '.json'))
                        sync_directory(revision)
                        sync_directory(old_file.parent)
                self.db.execute('''INSERT INTO events(id,day,raw) VALUES (?,?,?)
                    ON CONFLICT(id) DO UPDATE SET day=excluded.day,
                    complete=CASE WHEN events.raw=excluded.raw THEN events.complete ELSE 0 END,
                    detail=CASE WHEN events.raw=excluded.raw THEN events.detail ELSE NULL END,
                    raw=excluded.raw''', (ident, day, raw))

    def pending_count(self):
        return self.db.execute('SELECT count(*) FROM events WHERE complete=0').fetchone()[0]

    def save_detail(self, ident, day, raw, detail, complete=False):
        item = {'agenda': json.loads(raw), 'detalle': detail}
        with self.db:
            self.db.execute('UPDATE events SET detail=?, complete=? WHERE id=?',
                            (json.dumps(detail, ensure_ascii=False), int(complete), ident))
        atomic_json(self.root / 'dias' / day / (safe_id(ident) + '.json'), item)

    def repair_files(self):
        for ident, day, raw, detail in self.db.execute('SELECT id,day,raw,detail FROM events'):
            path = self.root / 'dias' / day / (safe_id(ident) + '.json')
            expected = {'agenda': json.loads(raw),
                        'detalle': json.loads(detail) if detail else {'errores': {}}}
            try:
                current = json.loads(path.read_text(encoding='utf-8'))
            except (FileNotFoundError, json.JSONDecodeError, UnicodeDecodeError):
                current = None
            if current != expected:
                atomic_json(path, expected)


async def retry(operation, attempts=4):
    for number in range(attempts):
        try:
            return await operation()
        except (ConnectionError, TimeoutError, OSError):
            if number + 1 == attempts:
                raise
            await asyncio.sleep(min(2 ** number, 8))


async def discover(client, db, today, progress):
    # La API devuelve como máximo 50 resultados. Se solapa el último día de
    # cada página para no perder registros cuando el corte cae en ese día.
    for direction, label in [(-1, 'pasado'), (1, 'futuro')]:
        key = 'cursor_' + label
        initial = (date.fromisoformat(today) + timedelta(days=1)).isoformat() if direction < 0 else today
        cursor = db.get(key) or initial
        previous_edge = db.get('borde_' + label)
        while cursor != 'fin':
            page = await retry(lambda: client.agenda(cursor, direction))
            if not isinstance(page, list):
                raise ValueError('Respuesta de agenda inesperada')
            db.save_page(page)
            progress(label, len(page), cursor)
            if not page or len(page) < 50:
                cursor = 'fin'
            else:
                # El método convierte el cursor a medianoche UTC, por lo que
                # los límites de página tienen que usar esa misma zona.
                days = [event_utc_day(item) for item in page]
                edge = min(days) if direction < 0 else max(days)
                if days.count(edge) >= 50:
                    raise ExtractionError('Hay 50 o más eventos en un día: la API no permite demostrar que se hayan capturado todos')
                if direction > 0 and any(event_utc_day(item) == edge and
                                         item['date']['$date'] % 86400000 == 0 for item in page):
                    # Una consulta estricta > medianoche perdería empates. No
                    # podemos paginar dentro del día: alertar sin fingir éxito.
                    raise ExtractionError('La página termina en medianoche UTC; no se pueden descartar eventos empatados omitidos')
                if edge == previous_edge:
                    next_day = date.fromisoformat(edge)
                    if direction > 0:
                        next_day += timedelta(days=1)
                else:
                    next_day = date.fromisoformat(edge)
                    if direction < 0:
                        next_day += timedelta(days=1)
                next_cursor = next_day.isoformat()
                if next_cursor == cursor:
                    raise ExtractionError('La paginación no avanza; se conserva el progreso para revisión')
                previous_edge = edge
                cursor = next_cursor
            with db.db:
                db.db.execute('INSERT OR REPLACE INTO state VALUES (?,?)', (key, cursor))
                if previous_edge:
                    db.db.execute('INSERT OR REPLACE INTO state VALUES (?,?)', ('borde_' + label, previous_edge))


async def fetch_details(client, db, progress, attempts=4):
    rows = db.db.execute('SELECT id,day,raw,detail FROM events WHERE complete=0 ORDER BY day,id').fetchall()
    failures = 0
    for index, (ident, day, raw, saved) in enumerate(rows, 1):
        detail = json.loads(saved) if saved else {}
        detail.setdefault('errores', {})
        no_exercises = json.loads(raw).get('type') in NO_EXERCISE_EVENT_TYPES
        if no_exercises and 'exercises' not in detail:
            detail['estado_ejercicios'] = 'no_aplicable'
            previous_error = detail['errores'].pop('exercises', None)
            if previous_error is not None:
                detail.setdefault('errores_previos', {}).setdefault('exercises', previous_error)
        db.save_detail(ident, day, raw, detail)
        for field, method in [('event', 'calevents.getById'), ('exercises', 'getClientExerciseByCalEvent')]:
            if field == 'exercises' and no_exercises:
                continue
            if field in detail:
                continue
            try:
                value = await retry(lambda: client.call(method, [ident]), attempts)
            except (ConnectionError, TimeoutError, OSError):
                raise
            except Exception as exc:
                # El texto de excepciones remotas puede contener datos privados.
                detail['errores'][field] = {'tipo': type(exc).__name__}
                db.save_detail(ident, day, raw, detail)
                print(f'\nPendiente {day}/{ident} ({field}): {type(exc).__name__}', file=sys.stderr)
            else:
                detail[field] = value
                detail['errores'].pop(field, None)
                db.save_detail(ident, day, raw, detail,
                               complete='event' in detail and ('exercises' in detail or no_exercises))
        complete = 'event' in detail and ('exercises' in detail or no_exercises)
        if complete:
            db.save_detail(ident, day, raw, detail, complete=True)
        else:
            failures += 1
        progress('detalles', index, len(rows))
    return failures


async def scan_and_fetch(client, db, today, progress):
    incomplete = False
    try:
        await discover(client, db, today, progress)
    except ExtractionError as exc:
        # La página ya se guardó; los demás datos accesibles siguen siendo
        # valiosos aunque no se pueda asegurar la cobertura de toda la agenda.
        incomplete = True
        db.set('cobertura_incompleta', str(exc))
        print(f'\nCobertura incompleta: {exc}. Se guardarán los detalles descubiertos.', file=sys.stderr)
    else:
        db.set('cobertura_incompleta', '')
    failures = await fetch_details(client, db, progress)
    return 1 if incomplete or failures else 0


def restart_discovery_if_finished(db, today):
    if db.get('cursor_pasado') == 'fin' and db.get('cursor_futuro') == 'fin':
        with db.db:
            db.db.execute("DELETE FROM state WHERE key IN ('borde_pasado','borde_futuro')")
            db.db.executemany('INSERT OR REPLACE INTO state VALUES (?,?)',
                              [('cursor_pasado', (date.fromisoformat(today) + timedelta(days=1)).isoformat()),
                               ('cursor_futuro', today)])


def local_sources():
    archive = Path.home() / 'Documentos/ChatGPT/APP PATRI EJERCICIOS/harbiz-archivo'
    sources = list((CLIENT_DIR / 'data').glob('*.json'))
    sources += list((CLIENT_DIR / 'data').glob('*.txt'))
    sources += list(CLIENT_DIR.glob('history-originals-*/*.json'))
    for subdir in ('historial_completo', 'descargas-2026-11', 'xgym-2026-12-11'):
        sources.extend((archive / subdir).glob('*.json'))
    return sources


def progress(stage, current, total):
    if stage == 'detalles':
        ratio = current / total if total else 1
        width = 25
        msg = f'Detalles [{"#" * int(width * ratio):{width}}] {current}/{total}'
    else:
        msg = f'Agenda {stage}: {current} registros en página; fecha {total}'
    print(('\r' if sys.stderr.isatty() else '') + msg, end='' if sys.stderr.isatty() else '\n', file=sys.stderr, flush=True)


async def run(args):
    sys.path.insert(0, str(CLIENT_DIR))
    try:
        from harbiz_ws import HarbizClient, authenticate
    except ModuleNotFoundError as exc:
        raise ExtractionError('Falta websockets. Usa el Python del entorno del cliente indicado en el README') from exc
    validate_output(args.salida)
    db = Archive(args.salida)
    try:
        db.repair_files()
        copies = copy_originals(local_sources(), args.salida)
        print(f'Copias de archivos históricos locales comprobadas: {copies}', file=sys.stderr)
        async with HarbizClient(timeout=args.timeout) as client:
            await authenticate(client, args.token_file, force_login=args.login)
            # Una ejecución terminada vuelve a consultar agenda en la siguiente,
            # pero una interrumpida continúa en sus cursores persistidos.
            restart_discovery_if_finished(db, args.fecha)
            result = await scan_and_fetch(client, db, args.fecha, progress)
            print(f'\nGuardados: {db.db.execute("SELECT count(*) FROM events WHERE complete=1").fetchone()[0]}; pendientes: {db.pending_count()}', file=sys.stderr)
            return result
    finally:
        db.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--salida', type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument('--token-file', type=Path, default=CLIENT_DIR / '.harbiz-token')
    parser.add_argument('--login', action='store_true', help='Solicita correo y contraseña de nuevo')
    parser.add_argument('--fecha', type=date.fromisoformat, default=date.today(), help='Fecha de referencia YYYY-MM-DD')
    parser.add_argument('--timeout', type=float, default=25)
    args = parser.parse_args()
    args.fecha = args.fecha.isoformat()
    try:
        return asyncio.run(run(args))
    except KeyboardInterrupt:
        print('\nInterrumpido: ejecuta el mismo comando para continuar.', file=sys.stderr)
        return 130
    except ExtractionError as exc:
        print(f'\nExtracción detenida: {exc}', file=sys.stderr)
        return 1
    except Exception as exc:
        # Los errores de transporte pueden contener cabeceras; no mostrar su texto.
        print(f'\nExtracción detenida ({type(exc).__name__}). Los datos guardados se conservan; vuelve a ejecutar.', file=sys.stderr)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
