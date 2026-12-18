#!/usr/bin/env python3
"""Cliente DDP de Harbiz. Importable, CLI y consola JSONL persistente."""
import argparse
import asyncio
import contextlib
import getpass
import hashlib
import json
import os
from pathlib import Path
import sys
import time
import tempfile
from datetime import date, datetime, timezone

import websockets

ENDPOINT = "wss://app.harbiz.io/websocket"
READ_METHODS = frozenset({
    "getAllCalEventsClient", "calevents.getById", "getClientExerciseByCalEvent"
})


class DDPError(Exception):
    def __init__(self, error):
        self.code = error.get("error", "ddp_error")
        self.reason = error.get("reason", "La llamada DDP ha fallado")
        super().__init__(f"{self.code}: {self.reason}")


def date_ejson(day):
    """Fecha de calendario normalizada a medianoche UTC; verificar con la agenda."""
    parsed = date.fromisoformat(day)
    return {"$date": int(datetime.combine(parsed, datetime.min.time(), timezone.utc).timestamp() * 1000)}


class HarbizClient:
    def __init__(self, *, timeout=25, trace=None):
        self.timeout = timeout
        self.trace = trace
        self.ws = None
        self.reader = None
        self.connected = None
        self.pending = {}
        self.sequence = 0
        self.authenticated = False
        self.session = None
        self.resume_token = None

    def _trace(self, direction, message):
        # Solo metadatos: nunca parámetros, resultados, tokens o datos personales.
        if self.trace:
            record = {"at": time.time(), "direction": direction,
                      "type": message.get("msg")}
            if message.get("msg") in {"method", "result", "ping", "pong"}:
                record["id"] = message.get("id")
            if "method" in message:
                record["method"] = message["method"]
            if isinstance(message.get("error"), dict):
                record["error_code"] = message["error"].get("error")
            self.trace(record)

    async def _send(self, message):
        self._trace("send", message)
        await self.ws.send(json.dumps(message, separators=(",", ":"), ensure_ascii=False))

    async def connect(self):
        if self.ws is not None:
            raise RuntimeError("El cliente ya está conectado; ciérralo antes de reconectar")
        self.authenticated = False
        self.session = None
        self.resume_token = None
        try:
            self.ws = await websockets.connect(
                ENDPOINT, origin="https://app.harbiz.io", open_timeout=self.timeout,
                close_timeout=3, max_size=16 * 1024 * 1024,
            )
            self.connected = asyncio.get_running_loop().create_future()
            self.reader = asyncio.create_task(self._read())
            await self._send({"msg": "connect", "version": "1", "support": ["1"]})
            await asyncio.wait_for(self.connected, self.timeout)
            return self
        except BaseException:
            await self.close()
            raise

    async def _read(self):
        failure = ConnectionError("Conexión DDP cerrada")
        try:
            async for raw in self.ws:
                message = json.loads(raw)
                if not isinstance(message, dict):
                    raise ValueError("Respuesta DDP inesperada")
                self._trace("receive", message)
                kind = message.get("msg")
                if kind == "ping":
                    pong = {"msg": "pong"}
                    if "id" in message:
                        pong["id"] = message["id"]
                    await self._send(pong)
                elif kind == "connected":
                    self.session = message.get("session")
                    if not self.connected.done():
                        self.connected.set_result(True)
                elif kind == "failed":
                    raise RuntimeError("El servidor rechazó DDP versión 1")
                elif kind == "result":
                    future = self.pending.get(message.get("id"))
                    if future is not None and not future.done():
                        if "error" in message:
                            future.set_exception(DDPError(message["error"]))
                        else:
                            future.set_result(message.get("result"))
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            failure = exc
        finally:
            self.authenticated = False
            if self.connected is not None and not self.connected.done():
                self.connected.set_exception(failure)
            for future in list(self.pending.values()):
                if not future.done():
                    future.set_exception(failure)

    async def _method(self, method, params):
        if self.reader is None or self.reader.done():
            raise ConnectionError("No hay conexión DDP activa")
        self.sequence += 1
        call_id = str(self.sequence)
        future = asyncio.get_running_loop().create_future()
        self.pending[call_id] = future
        try:
            await self._send({"msg": "method", "method": method,
                              "params": params, "id": call_id})
            return await asyncio.wait_for(future, self.timeout)
        finally:
            self.pending.pop(call_id, None)

    async def call(self, method, params=None):
        if method not in READ_METHODS:
            raise ValueError(f"Método no habilitado para consultas: {method}")
        params = [] if params is None else params
        if not isinstance(params, list):
            raise ValueError("params debe ser un array JSON")
        return await self._method(method, params)

    async def login_token(self, token):
        if not isinstance(token, str) or not token.strip():
            raise ValueError("Token vacío")
        result = await self._method("login", [{"resume": token.strip()}])
        self.resume_token = result.get("token") or token.strip()
        self.authenticated = True
        # El token nunca se incluye en las respuestas ni en las trazas.
        return {"authenticated": True}

    async def login_password(self, email, password):
        if not email or not password:
            raise ValueError("Correo o contraseña vacíos")
        digest = hashlib.sha256(password.encode("utf-8")).hexdigest()
        result = await self._method("login", [{"user": {"email": email},
            "password": {"digest": digest, "algorithm": "sha-256"}}])
        self.resume_token = result.get("token")
        self.authenticated = True
        return {"authenticated": True}

    async def agenda(self, day, direction=1):
        if direction not in (-1, 1):
            raise ValueError("direction debe ser 1 o -1")
        return await self.call("getAllCalEventsClient", [direction, date_ejson(day), None])

    async def event(self, event_id):
        detail = await self.call("calevents.getById", [event_id])
        exercises = await self.call("getClientExerciseByCalEvent", [event_id])
        return {"event": detail, "exercises": exercises}

    async def close(self):
        if self.ws is not None:
            await self.ws.close()
        if self.reader is not None:
            self.reader.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self.reader
        self.ws = None
        self.reader = None
        self.session = None
        self.resume_token = None
        self.authenticated = False

    async def __aenter__(self):
        return await self.connect()

    async def __aexit__(self, *_):
        await self.close()


def dump(value, stream=sys.stdout):
    print(json.dumps(value, ensure_ascii=False, separators=(",", ":")), file=stream, flush=True)


async def execute(client, request):
    op = request.get("op")
    if op == "status":
        return {"connected": client.reader is not None and not client.reader.done(),
                "authenticated": client.authenticated, "endpoint": ENDPOINT}
    if op == "call":
        return await client.call(request["method"], request.get("params", []))
    if op == "agenda":
        return await client.agenda(request["date"], request.get("direction", 1))
    if op == "event":
        return await client.event(request["event_id"])
    if op == "auth":
        # La consola recibe una RUTA, nunca un token por su entrada JSONL.
        token = Path(request["token_file"]).read_text().strip()
        return await client.login_token(token)
    raise ValueError("Operación desconocida: status, call, agenda, event, auth o quit")


def save_token(path, token):
    """Guarda atómicamente el token con permisos privados en sistemas POSIX."""
    if not token:
        raise ValueError("Harbiz no devolvió un token; no se puede guardar la sesión")
    path = Path(path).absolute()
    fd, temporary = tempfile.mkstemp(prefix=".harbiz-token-", dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as stream:
            stream.write(token + "\n")
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


async def authenticate(client, path, *, force_login=False):
    if not force_login:
        token = os.environ.get("HARBIZ_TOKEN") or (
            path.read_text(encoding="utf-8").strip() if path.exists() else None)
        if token:
            try:
                await client.login_token(token)
            except DDPError as exc:
                if str(exc.code) not in {"401", "403"}:
                    raise
                print("La sesión guardada ha caducado o ha sido revocada. Inicia sesión de nuevo.", file=sys.stderr)
            else:
                save_token(path, client.resume_token)
                return
    # Los avisos van a stderr para que > salida.json contenga solo JSON.
    print("Correo de Harbiz: ", end="", file=sys.stderr, flush=True)
    email = await asyncio.to_thread(input)
    password = await asyncio.to_thread(getpass.getpass, "Contraseña de Harbiz: ")
    try:
        await client.login_password(email.strip(), password)
    finally:
        del password
    save_token(path, client.resume_token)
    print(f"Sesión guardada en {path.absolute()}", file=sys.stderr)


async def main_async(args):
    trace = (lambda record: dump({"trace": record}, sys.stderr)) if args.trace else None
    async with HarbizClient(timeout=args.timeout, trace=trace) as client:
        token_path = Path(args.token_file) if args.token_file else Path.cwd() / ".harbiz-token"
        needs_auth = args.login or args.token_file or args.command != "status"
        if needs_auth:
            await authenticate(client, token_path, force_login=args.login)
        if args.command == "repl":
            dump({"ok": True, "result": await execute(client, {"op": "status"})})
            while True:
                line = await asyncio.to_thread(sys.stdin.readline)
                if not line:
                    break
                if not line.strip():
                    continue
                request_id = None
                try:
                    request = json.loads(line)
                    if not isinstance(request, dict):
                        raise ValueError("La orden debe ser un objeto JSON")
                    request_id = request.get("id")
                    if request.get("op") == "quit":
                        dump({"id": request_id, "ok": True, "result": "closed"})
                        break
                    result = await execute(client, request)
                    dump({"id": request_id, "ok": True, "result": result})
                except Exception as exc:
                    dump({"id": request_id, "ok": False, "error": error_json(exc)})
        else:
            request = {"op": args.command}
            if args.command == "call":
                request.update(method=args.method, params=json.loads(args.params))
            elif args.command == "agenda":
                request.update(date=args.date, direction=-1 if args.past else 1)
            elif args.command == "event":
                request["event_id"] = args.event_id
            dump({"ok": True, "result": await execute(client, request)})


def error_json(exc):
    if isinstance(exc, DDPError):
        return {"type": "DDPError", "code": exc.code, "reason": exc.reason}
    if isinstance(exc, TimeoutError):
        return {"type": "TimeoutError", "reason": "Tiempo de espera agotado; la llamada no se reintenta"}
    if isinstance(exc, (ValueError, KeyError, FileNotFoundError)):
        return {"type": type(exc).__name__, "reason": str(exc)}
    # No volcar excepciones de transporte que pudieran contener cabeceras.
    return {"type": type(exc).__name__, "reason": "Error de conexión o protocolo"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--trace", action="store_true", help="Metadatos DDP en stderr")
    parser.add_argument("--timeout", type=float, default=25)
    auth = parser.add_mutually_exclusive_group()
    auth.add_argument("--token-file", help="Archivo del token (por defecto: .harbiz-token en el directorio de ejecución)")
    auth.add_argument("--login", action="store_true", help="Renovar la sesión con correo y contraseña y guardar el token")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("status")
    sub.add_parser("repl")
    call = sub.add_parser("call")
    call.add_argument("method", choices=sorted(READ_METHODS))
    call.add_argument("--params", default="[]", help="Array JSON; admite EJSON para fechas")
    agenda = sub.add_parser("agenda")
    agenda.add_argument("date", help="YYYY-MM-DD")
    agenda.add_argument("--past", action="store_true")
    event = sub.add_parser("event")
    event.add_argument("event_id")
    args = parser.parse_args()
    try:
        asyncio.run(main_async(args))
    except KeyboardInterrupt:
        return 130
    except Exception as exc:
        dump({"ok": False, "error": error_json(exc)}, sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
