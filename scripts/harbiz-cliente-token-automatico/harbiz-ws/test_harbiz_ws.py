import asyncio
import contextlib
import json
import unittest
import tempfile
import os
from pathlib import Path
from unittest.mock import patch

import websockets
import harbiz_ws as h


class ClientTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.received = []
        self.held = []
        self.saved_endpoint = h.ENDPOINT
        self.server = await websockets.serve(self.handle, "127.0.0.1", 0)
        port = self.server.sockets[0].getsockname()[1]
        h.ENDPOINT = f"ws://127.0.0.1:{port}"

    async def asyncTearDown(self):
        h.ENDPOINT = self.saved_endpoint
        self.server.close()
        await self.server.wait_closed()

    async def handle(self, ws):
        try:
            async for raw in ws:
                m = json.loads(raw)
                self.received.append(m)
                if m["msg"] == "connect":
                    await ws.send(json.dumps({"server_id": "initial-message"}))
                    await ws.send(json.dumps({"msg": "ping", "id": "heartbeat"}))
                    await ws.send(json.dumps({"msg": "connected", "session": "test"}))
                elif m["msg"] == "method":
                    if m["method"] == "login":
                        result = {"token": "secret-result", "id": "private-id"}
                    elif m["params"] == ["denied"]:
                        await ws.send(json.dumps({"msg": "result", "id": m["id"],
                            "error": {"error": 403, "reason": "Not authorized"}}))
                        continue
                    elif m["params"] == ["timeout"]:
                        continue
                    elif m["params"] == ["disconnect"]:
                        await ws.close()
                        return
                    elif m["params"] in [["first"], ["second"]]:
                        self.held.append(m)
                        if len(self.held) == 2:
                            for held in reversed(self.held):
                                await ws.send(json.dumps({"msg": "result", "id": held["id"],
                                    "result": held["params"]}))
                        continue
                    else:
                        result = m["params"]
                    await ws.send(json.dumps({"msg": "result", "id": m["id"], "result": result}))
        except websockets.ConnectionClosed:
            pass

    async def test_connect_heartbeat_and_agenda_date(self):
        async with h.HarbizClient(timeout=1) as client:
            result = await client.agenda("2026-11-16", -1)
            self.assertEqual(result, [-1, {"$date": 1794787200000}, None])
            self.assertIn({"msg": "pong", "id": "heartbeat"}, self.received)

    async def test_results_correlated_when_out_of_order(self):
        async with h.HarbizClient(timeout=1) as client:
            result = await asyncio.gather(
                client.call("calevents.getById", ["first"]),
                client.call("calevents.getById", ["second"]))
            self.assertEqual(result, [["first"], ["second"]])
            self.assertFalse(client.pending)

    async def test_error_timeout_and_recovery(self):
        async with h.HarbizClient(timeout=.1) as client:
            with self.assertRaises(h.DDPError) as raised:
                await client.call("calevents.getById", ["denied"])
            self.assertEqual(raised.exception.code, 403)
            with self.assertRaises(TimeoutError):
                await client.call("calevents.getById", ["timeout"])
            self.assertFalse(client.pending)
            self.assertEqual(await client.call("calevents.getById", ["ok"]), ["ok"])

    async def test_disconnect_fails_pending_request(self):
        async with h.HarbizClient(timeout=1) as client:
            with self.assertRaises(ConnectionError):
                await client.call("calevents.getById", ["disconnect"])
            self.assertFalse(client.pending)

    async def test_auth_result_and_traces_do_not_leak_secrets(self):
        traces = []
        async with h.HarbizClient(timeout=1, trace=traces.append) as client:
            self.assertEqual(await client.login_token("secret-input"), {"authenticated": True})
            await client.login_password("test@example.invalid", "secret-password")
            rendered = json.dumps(traces)
            for secret in ["secret-input", "secret-result", "secret-password", "test@example.invalid"]:
                self.assertNotIn(secret, rendered)
            self.assertEqual(self.received[-1]["method"], "login")
            self.assertTrue(client.authenticated)
            self.assertEqual(client.resume_token, "secret-result")
        self.assertFalse(client.authenticated)

    async def test_unapproved_method_never_sent(self):
        async with h.HarbizClient(timeout=1) as client:
            with self.assertRaises(ValueError):
                await client.call("deleteWorkout", ["anything"])
            self.assertFalse(any(m.get("method") == "deleteWorkout" for m in self.received))


class TokenStorageTests(unittest.IsolatedAsyncioTestCase):
    async def test_atomic_private_token_and_overwrite(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / ".harbiz-token"
            h.save_token(path, "first-token")
            h.save_token(path, "replacement-token")
            self.assertEqual(path.read_text(), "replacement-token\n")
            self.assertEqual(list(Path(directory).iterdir()), [path])
            if os.name == "posix":
                self.assertEqual(path.stat().st_mode & 0o777, 0o600)

    async def test_reuse_rotates_token_without_prompt(self):
        class Client:
            resume_token = "rotated-token"
            async def login_token(self, token):
                self.received = token
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / ".harbiz-token"
            h.save_token(path, "saved-token")
            client = Client()
            with patch.dict(os.environ, {}, clear=True), patch("builtins.input", side_effect=AssertionError("Unexpected login prompt")):
                await h.authenticate(client, path)
            self.assertEqual(client.received, "saved-token")
            self.assertEqual(path.read_text().strip(), "rotated-token")

    async def test_rejected_token_requests_credentials_and_saves_new_session(self):
        class Client:
            resume_token = None
            async def login_token(self, token):
                raise h.DDPError({"error":403,"reason":"Token expired"})
            async def login_password(self, email, password):
                self.credentials = (email, password)
                self.resume_token = "new-session"
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / ".harbiz-token"
            h.save_token(path, "expired-token")
            client = Client()
            with patch.dict(os.environ, {}, clear=True), patch("builtins.input", return_value="user@example.invalid"), patch("getpass.getpass", return_value="test-password"):
                await h.authenticate(client, path)
            self.assertEqual(client.credentials, ("user@example.invalid", "test-password"))
            self.assertEqual(path.read_text().strip(), "new-session")


if __name__ == "__main__":
    unittest.main()
