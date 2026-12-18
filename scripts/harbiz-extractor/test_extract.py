import asyncio
import json
import tempfile
import unittest
import os
from types import SimpleNamespace
from unittest.mock import patch
from datetime import datetime, timezone
from pathlib import Path

import extract
import historicos


def event(id, day, updated=1):
    timestamp = int(datetime.fromisoformat(day).replace(hour=12, tzinfo=timezone.utc).timestamp() * 1000)
    return {'_id': id, 'date': {'$date': timestamp}, 'updatedAt': {'$date': updated}, 'type': 'workout'}


class FakeClient:
    def __init__(self):
        self.fail = False
        self.calls = []

    async def agenda(self, day, direction):
        self.calls.append((day, direction))
        if direction == 1:
            return []
        if day > '2025-01-02':
            return [event('two', '2025-01-02'), event('one', '2025-01-01')]
        return []

    async def call(self, method, params):
        if self.fail:
            raise ConnectionError('offline')
        if method == 'calevents.getById':
            return {'_id': params[0]}
        return [{'name': 'Sentadilla'}]


class ExtractTest(unittest.TestCase):
    def test_existing_non_workout_details_complete_without_exercise_query(self):
        class NoExerciseQuery(FakeClient):
            async def call(self, method, params):
                self.calls.append((method, params))
                if method == 'getClientExerciseByCalEvent':
                    raise AssertionError('no debe consultarse ejercicios para estos tipos')
                return await super().call(method, params)

        with tempfile.TemporaryDirectory() as tmp:
            db = extract.Archive(Path(tmp))
            client = NoExerciseQuery()
            for kind in ('videoSession', 'cardio', 'document', 'registerActivity'):
                item = event(kind, '2025-01-01')
                item['type'] = kind
                db.save_page([item])
                raw = db.db.execute('SELECT raw FROM events WHERE id=?', (kind,)).fetchone()[0]
                db.save_detail(kind, '2025-01-01', raw,
                               {'event': {'_id': kind, 'original': True},
                                'errores': {'exercises': {'tipo': 'DDPError'}}})
            self.assertEqual(asyncio.run(extract.fetch_details(client, db, lambda *_: None, attempts=1)), 0)
            self.assertEqual(db.pending_count(), 0)
            self.assertFalse(any(call[0] == 'getClientExerciseByCalEvent' for call in client.calls))
            for kind in ('videoSession', 'cardio', 'document', 'registerActivity'):
                data = json.loads((Path(tmp) / 'dias/2025-01-01' / (kind + '.json')).read_text())
                self.assertEqual(data['detalle']['event'], {'_id': kind, 'original': True})
                self.assertEqual(data['detalle']['estado_ejercicios'], 'no_aplicable')
                self.assertNotIn('exercises', data['detalle']['errores'])
                self.assertEqual(data['detalle']['errores_previos']['exercises']['tipo'], 'DDPError')
            db.close()

    def test_saves_and_resumes_after_interrupt(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = extract.Archive(Path(tmp))
            client = FakeClient()
            asyncio.run(extract.discover(client, db, '2026-01-01', lambda *_: None))
            client.fail = True
            with self.assertRaises(ConnectionError):
                asyncio.run(extract.fetch_details(client, db, lambda *_: None, attempts=1))
            self.assertEqual(db.pending_count(), 2)
            db.close()
            db = extract.Archive(Path(tmp))
            client.fail = False
            self.assertEqual(asyncio.run(extract.fetch_details(client, db, lambda *_: None, attempts=1)), 0)
            data = json.loads((Path(tmp) / 'dias/2025-01-01/one.json').read_text())
            self.assertEqual(data['detalle']['exercises'][0]['name'], 'Sentadilla')
            self.assertEqual(db.pending_count(), 0)
            db.close()

    def test_changed_event_becomes_pending_again(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = extract.Archive(Path(tmp))
            db.save_page([event('one', '2025-01-01')])
            asyncio.run(extract.fetch_details(FakeClient(), db, lambda *_: None, attempts=1))
            db.save_page([event('one', '2025-01-01', updated=2)])
            self.assertEqual(db.pending_count(), 1)
            db.close()

    def test_refuses_saturated_single_day(self):
        class Dense(FakeClient):
            async def agenda(self, day, direction):
                return [event(str(i), '2025-01-01') for i in range(50)] if direction == -1 else []
        with tempfile.TemporaryDirectory() as tmp:
            db = extract.Archive(Path(tmp))
            with self.assertRaisesRegex(RuntimeError, '50'):
                asyncio.run(extract.discover(Dense(), db, '2026-01-01', lambda *_: None))
            db.close()

    def test_resume_at_page_boundary(self):
        class Many(FakeClient):
            async def agenda(self, day, direction):
                if direction == 1:
                    return []
                if day == '2025-01-03':
                    return [event(str(i), '2025-01-02') for i in range(49)] + [event('later', '2025-01-03')]
                return []
        with tempfile.TemporaryDirectory() as tmp:
            db = extract.Archive(Path(tmp))
            db.set('cursor_pasado', '2025-01-03')
            db.set('borde_pasado', '2025-01-02')
            asyncio.run(extract.discover(Many(), db, '2026-01-01', lambda *_: None))
            self.assertEqual(db.get('cursor_pasado'), 'fin')
            db.close()

    def test_prevents_two_writers_for_same_archive(self):
        with tempfile.TemporaryDirectory() as tmp:
            first = extract.Archive(Path(tmp))
            try:
                with self.assertRaisesRegex(RuntimeError, 'activa'):
                    extract.Archive(Path(tmp))
            finally:
                first.close()
            second = extract.Archive(Path(tmp))
            second.close()

    def test_partial_detail_survives_exercise_failure(self):
        class Partial(FakeClient):
            async def call(self, method, params):
                if method == 'getClientExerciseByCalEvent':
                    raise ValueError('denied')
                return await super().call(method, params)
        with tempfile.TemporaryDirectory() as tmp:
            db = extract.Archive(Path(tmp))
            db.save_page([event('one', '2025-01-01')])
            self.assertEqual(asyncio.run(extract.fetch_details(Partial(), db, lambda *_: None, attempts=1)), 1)
            data = json.loads((Path(tmp) / 'dias/2025-01-01/one.json').read_text())
            self.assertEqual(data['detalle']['event']['_id'], 'one')
            self.assertIn('exercises', data['detalle']['errores'])
            self.assertEqual(db.pending_count(), 1)
            self.assertEqual(asyncio.run(extract.fetch_details(FakeClient(), db, lambda *_: None, attempts=1)), 0)
            self.assertEqual(db.pending_count(), 0)
            db.close()

    def test_completed_discovery_restarts_even_with_pending_details(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = extract.Archive(Path(tmp))
            db.save_page([event('one', '2025-01-01')])
            db.set('cursor_pasado', 'fin')
            db.set('cursor_futuro', 'fin')
            extract.restart_discovery_if_finished(db, '2026-01-01')
            self.assertEqual(db.get('cursor_pasado'), '2026-01-02')
            self.assertEqual(db.get('cursor_futuro'), '2026-01-01')
            db.close()

    def test_existing_directory_permissions_untouched(self):
        with tempfile.TemporaryDirectory() as tmp:
            os.chmod(tmp, 0o755)
            db = extract.Archive(Path(tmp))
            self.assertEqual(os.stat(tmp).st_mode & 0o777, 0o755)
            db.close()

    def test_missing_completed_json_is_rebuilt_from_database(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = extract.Archive(Path(tmp))
            db.save_page([event('one', '2025-01-01')])
            asyncio.run(extract.fetch_details(FakeClient(), db, lambda *_: None, attempts=1))
            path = Path(tmp) / 'dias/2025-01-01/one.json'
            path.unlink()
            db.repair_files()
            self.assertEqual(json.loads(path.read_text())['detalle']['event']['_id'], 'one')
            db.close()

    def test_outdated_json_is_rebuilt_from_database(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = extract.Archive(Path(tmp))
            db.save_page([event('one', '2025-01-01')])
            asyncio.run(extract.fetch_details(FakeClient(), db, lambda *_: None, attempts=1))
            path = Path(tmp) / 'dias/2025-01-01/one.json'
            path.write_text('{}')
            db.repair_files()
            self.assertEqual(json.loads(path.read_text())['detalle']['event']['_id'], 'one')
            db.close()

    def test_database_survives_failure_to_write_json(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = extract.Archive(Path(tmp))
            db.save_page([event('one', '2025-01-01')])
            raw = db.db.execute('SELECT raw FROM events').fetchone()[0]
            with patch.object(extract, 'atomic_json', side_effect=OSError('disk')):
                with self.assertRaises(OSError):
                    db.save_detail('one', '2025-01-01', raw, {'event': {'_id': 'one'}})
            db.repair_files()
            data = json.loads((Path(tmp) / 'dias/2025-01-01/one.json').read_text())
            self.assertEqual(data['detalle']['event']['_id'], 'one')
            db.close()

    def test_changed_day_preserves_old_copy_as_revision(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = extract.Archive(Path(tmp))
            db.save_page([event('one', '2025-01-01')])
            asyncio.run(extract.fetch_details(FakeClient(), db, lambda *_: None, attempts=1))
            db.save_page([event('one', '2025-01-02', 2)])
            asyncio.run(extract.fetch_details(FakeClient(), db, lambda *_: None, attempts=1))
            self.assertFalse((Path(tmp) / 'dias/2025-01-01/one.json').exists())
            self.assertEqual(len(list((Path(tmp) / 'revisiones').rglob('*.json'))), 1)
            db.close()

    def test_changed_event_preserves_previous_copy(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = extract.Archive(Path(tmp))
            db.save_page([event('one', '2025-01-01')])
            asyncio.run(extract.fetch_details(FakeClient(), db, lambda *_: None, attempts=1))
            db.save_page([event('one', '2025-01-01', 2)])
            self.assertEqual(len(list((Path(tmp) / 'revisiones').rglob('*.json'))), 1)
            db.close()

    def test_refuses_unignored_directory_inside_repository(self):
        root = Path(__file__).resolve().parents[2]
        with self.assertRaisesRegex(extract.ExtractionError, 'Git'):
            extract.validate_output(root)
        extract.validate_output(extract.DEFAULT_OUTPUT)

    def test_does_not_accept_extension_only_ignore_rule(self):
        root = Path(__file__).resolve().parents[2]
        def fake_git(command, **kwargs):
            return SimpleNamespace(returncode=0 if command[-1].endswith('.json') else 1)
        with patch.object(extract.subprocess, 'run', side_effect=fake_git):
            with self.assertRaises(extract.ExtractionError):
                extract.validate_output(root / 'datos-inseguros')

    def test_future_pagination_uses_utc_date_at_2300(self):
        class Future(FakeClient):
            async def agenda(self, day, direction):
                self.calls.append((day, direction))
                if direction < 0 or day != '2025-01-01':
                    return []
                entries = [event(str(i), '2025-01-02') for i in range(49)]
                for entry in entries:
                    entry['date']['$date'] = int(datetime(2025, 1, 2, 23, tzinfo=timezone.utc).timestamp() * 1000)
                return entries + [event('earlier', '2025-01-01')]
        with tempfile.TemporaryDirectory() as tmp:
            db = extract.Archive(Path(tmp))
            client = Future()
            asyncio.run(extract.discover(client, db, '2025-01-01', lambda *_: None))
            self.assertIn(('2025-01-02', 1), client.calls)
            db.close()

    def test_future_midnight_tie_never_silently_skips(self):
        class Midnight(FakeClient):
            async def agenda(self, day, direction):
                if direction < 0:
                    return []
                if day != '2025-01-01':
                    return []
                values = [event(str(i), '2025-01-01') for i in range(49)]
                e = event('midnight', '2025-01-02')
                e['date']['$date'] = int(datetime(2025, 1, 2, tzinfo=timezone.utc).timestamp() * 1000)
                return values + [e]
        with tempfile.TemporaryDirectory() as tmp:
            db = extract.Archive(Path(tmp))
            with self.assertRaises(extract.ExtractionError):
                asyncio.run(extract.discover(Midnight(), db, '2025-01-01', lambda *_: None))
            db.close()

    def test_incomplete_coverage_still_downloads_discovered_details(self):
        class Midnight(FakeClient):
            async def agenda(self, day, direction):
                if direction < 0:
                    return [event('historic', '2024-01-01')]
                values = [event(str(i), '2025-01-01') for i in range(49)]
                e = event('midnight', '2025-01-02')
                e['date']['$date'] = int(datetime(2025, 1, 2, tzinfo=timezone.utc).timestamp() * 1000)
                return values + [e]
        with tempfile.TemporaryDirectory() as tmp:
            db = extract.Archive(Path(tmp))
            client = Midnight()
            result = asyncio.run(extract.scan_and_fetch(client, db, '2025-01-01', lambda *_: None))
            self.assertNotEqual(result, 0)
            self.assertIsNotNone(db.get('cobertura_incompleta'))
            self.assertEqual(db.pending_count(), 0)
            self.assertTrue((Path(tmp) / 'dias/2024-01-01/historic.json').exists())
            db.close()

    def test_future_page_recovers_both_late_utc_ties(self):
        class FutureTies(FakeClient):
            async def agenda(self, day, direction):
                if direction < 0:
                    return []
                late = [event('late' + str(i), '2025-01-02') for i in range(2)]
                for entry in late:
                    entry['date']['$date'] = int(datetime(2025, 1, 2, 23, tzinfo=timezone.utc).timestamp() * 1000)
                if day == '2025-01-01':
                    return [event(str(i), '2025-01-01') for i in range(49)] + late[:1]
                return late if day == '2025-01-02' else []
        with tempfile.TemporaryDirectory() as tmp:
            db = extract.Archive(Path(tmp))
            asyncio.run(extract.discover(FutureTies(), db, '2025-01-01', lambda *_: None))
            self.assertEqual(db.pending_count(), 51)
            db.close()

    def test_past_scan_starts_after_current_utc_day(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = extract.Archive(Path(tmp))
            client = FakeClient()
            asyncio.run(extract.discover(client, db, '2026-01-01', lambda *_: None))
            self.assertIn(('2026-01-02', -1), client.calls)
            db.close()

    def test_local_backups_keep_provenance_and_previous_version(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            source = base / 'fuente.json'
            source.write_text('{"a":1}')
            archive = base / 'destino'
            historicos.copy_originals([source], archive)
            source.write_text('{"a":2}')
            historicos.copy_originals([source], archive)
            manifests = list((archive / 'origenes-locales').rglob('*.meta.json'))
            self.assertEqual(len(manifests), 2)
            self.assertTrue(all(json.loads(p.read_text())['origen'] == str(source) for p in manifests))


if __name__ == '__main__':
    unittest.main()
