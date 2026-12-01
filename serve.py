"""Run the local MFL site and score editor."""
import base64
import binascii
from hashlib import sha256
import json
import os
from pathlib import Path
import re
from tempfile import NamedTemporaryFile
from http.server import HTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlsplit
import webbrowser

ROOT = Path(__file__).resolve().parent
STORE = ROOT / "recordings.js"
PREFIX = "const savedRecordings = "
HOST = "127.0.0.1"
PORT = 8765
ORIGIN = f"http://{HOST}:{PORT}"
COLOURS = {"blue", "red", "green", "yellow"}
THEMES = {"classic", "ice", "violet", "mint", "custom"}
MAX_KIT_DATA = 1_400_000
PAGES = {"index", "results", "table", "teams", "history", "watch", "admin"}
ASSETS = {"favicon.svg", "style.css", "recordings.js", "league-data.js", "league-report.js", "theme.js", "script.js", "admin.js"}


def read_store():
    existing = STORE.read_text(encoding="utf-8-sig").strip()
    if not existing.startswith(PREFIX) or not existing.endswith(";"):
        raise ValueError("The recordings file is invalid.")
    return json.loads(existing[len(PREFIX):-1])


def atomic_write(path, content):
    temporary = None
    try:
        with NamedTemporaryFile(mode="wb", dir=path.parent, delete=False) as file:
            temporary = Path(file.name)
            file.write(content)
            file.flush()
            os.fsync(file.fileno())
        temporary.replace(path)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def valid_record(record):
    return (
        isinstance(record, dict)
        and COLOURS <= record.keys() <= COLOURS | {"youtube", "shareWithPair"}
        and all(type(record[colour]) is int and 0 <= record[colour] <= 5 for colour in COLOURS)
        and ("shareWithPair" not in record or (record["shareWithPair"] is True and "youtube" in record))
        and ("youtube" not in record or (
            isinstance(record["youtube"], str) and re.fullmatch(r"[A-Za-z0-9_-]{11}", record["youtube"])
        ))
    )


def prepare_rollover(payload):
    order, lineup, recordings, replacement = (
        payload[key] for key in ("order", "lineup", "recordings", "replacement")
    )
    if not isinstance(lineup, dict) or lineup.keys() != COLOURS:
        raise ValueError("The season needs one club per colour.")
    if not isinstance(order, list) or len(order) != 4 or not all(
        isinstance(club, str) and re.fullmatch(r"[a-z0-9-]{1,60}", club) for club in order
    ) or set(order) != set(lineup.values()) or len(set(order)) != 4:
        raise ValueError("Choose a valid champion and relegated club.")
    if not isinstance(recordings, dict) or recordings.keys() != {str(day) for day in range(1, 13)} or not all(
        valid_record(record) for record in recordings.values()
    ):
        raise ValueError("Save all 12 matchdays before finishing the season.")
    name, description = (replacement[key].strip() for key in ("name", "description"))
    if not 1 <= len(name) <= 60 or not 1 <= len(description) <= 400:
        raise ValueError("Enter a replacement club name and description.")
    colour = next(colour for colour, club in lineup.items() if club == order[-1])
    theme = payload.get("theme")
    if theme is not None and (not isinstance(theme, str) or theme not in THEMES):
        raise ValueError("Choose an available website theme.")
    palette = payload.get("palette")
    if theme == "custom":
        if not isinstance(palette, dict) or palette.keys() != {"page", "primary", "accent"} or not all(
            isinstance(colour, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", colour) for colour in palette.values()
        ):
            raise ValueError("Choose a page tint, primary colour and accent colour.")
    else:
        palette = None
    encoded = payload.get("kit", "")
    if not isinstance(encoded, str) or len(encoded) > MAX_KIT_DATA:
        raise ValueError("The kit image is too large.")
    kit = b""
    if encoded:
        try:
            kit = base64.b64decode(encoded, validate=True)
        except (ValueError, binascii.Error) as error:
            raise ValueError("The kit image could not be read.") from error
        if (
            len(kit) < 20 or kit[:4] != b"RIFF" or kit[8:12] != b"WEBP"
            or int.from_bytes(kit[4:8], "little") != len(kit) - 8
            or kit[12:16] not in {b"VP8 ", b"VP8L", b"VP8X"}
        ):
            raise ValueError("The kit image could not be read.")
    return recordings, kit, {
        "theme": theme,
        "palette": palette,
        "order": order,
        "champion": order[0],
        "relegated": order[-1],
        "replacement": {"colour": colour, "name": name, "description": description},
    }


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def send_head(self):
        request_path = urlsplit(self.path).path
        allowed = {"/", *(f"/{page}.html" for page in PAGES), *(f"/{asset}" for asset in ASSETS)}
        if request_path not in allowed and not re.fullmatch(r"/kits/[\w-]+\.webp", request_path):
            self.send_error(404)
            return None
        return super().send_head()

    def json_response(self, status, data):
        content = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def do_POST(self):
        if self.path not in {"/api/recordings", "/api/rollover", "/api/reset-matchdays"}:
            self.json_response(404, {"error": "Unknown endpoint."})
            return
        if self.headers.get("Origin") != ORIGIN or self.headers.get("Host") != f"{HOST}:{PORT}":
            self.json_response(403, {"error": "Open the admin page on the local MFL server."})
            return
        try:
            size = int(self.headers.get("Content-Length", "0"))
            limit = MAX_KIT_DATA + 8192 if self.path == "/api/rollover" else 8192
            if not 0 < size <= limit or self.headers.get_content_type() != "application/json":
                raise ValueError("Invalid request.")
            payload = json.loads(self.rfile.read(size))
            season = payload["season"]
            if type(season) is not int or season < 1:
                raise ValueError("Invalid season.")
            closing = self.path == "/api/rollover"
            resetting = self.path == "/api/reset-matchdays"
            if closing:
                recordings, kit, rollover = prepare_rollover(payload)
            elif not resetting:
                day, record = payload["day"], payload["record"]
                if type(day) is not int or not 1 <= day <= 12 or not valid_record(record):
                    raise ValueError("Enter four whole scores from 0 to 5 and an optional YouTube link.")
        except (ValueError, TypeError, KeyError, AttributeError, UnicodeError) as error:
            message = str(error) if type(error) is ValueError and str(error) else "Invalid recording or season details."
            self.json_response(400, {"error": message})
            return

        key = str(season)
        uploaded = None
        try:
            data = read_store()
            rollovers = data.setdefault("rollovers", {})
            if key in rollovers:
                self.json_response(409, {"error": "This season is already closed. Refresh the admin page."})
                return
            if closing:
                latest = data.get(key, {})
                if any(recordings.get(day) != result for day, result in latest.items()):
                    self.json_response(409, {"error": "Scores changed in another tab. Refresh and review the final table."})
                    return
                if kit:
                    kit_id = f"club-season-{season + 1}-{sha256(kit).hexdigest()[:12]}"
                    kit_path = ROOT / "kits" / f"{kit_id}-full.webp"
                    kit_path.parent.mkdir(exist_ok=True)
                    if not kit_path.exists():
                        atomic_write(kit_path, kit)
                        uploaded = kit_path
                    rollover["replacement"]["kit"] = kit_id
                data[key] = recordings
                rollovers[key] = rollover
            elif resetting:
                # Empty entries also override any scores originally defined in league-data.js.
                data[key] = {str(day): None for day in range(1, 13)}
            else:
                season_recordings = data.setdefault(key, {})
                partner = day - 1 if day % 2 == 0 else day + 1
                other = season_recordings.get(str(partner)) or {}
                if "youtube" in record and other.get("shareWithPair"):
                    self.json_response(409, {"error": f"Edit the shared video on Matchday {partner}."})
                    return
                if record.get("shareWithPair") and other.get("youtube") not in (None, record["youtube"]):
                    self.json_response(409, {"error": f"Matchday {partner} has a different video. Clear that link before pairing."})
                    return
                season_recordings[str(day)] = record
            atomic_write(STORE, (PREFIX + json.dumps(data, indent=4) + ";\n").encode("utf-8"))
        except (OSError, ValueError):
            if uploaded is not None:
                try:
                    uploaded.unlink(missing_ok=True)
                except OSError:
                    pass
            self.json_response(500, {"error": "Could not write recordings.js. Check that the file is writable and valid."})
            return
        self.json_response(200, {"saved": True, "season": season + 1 if closing else season})


if __name__ == "__main__":
    with HTTPServer((HOST, PORT), Handler) as server:
        print(f"MFL admin is open at {ORIGIN}/admin.html. Keep this window open while entering results.", flush=True)
        webbrowser.open(f"{ORIGIN}/admin.html")
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
