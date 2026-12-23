"""Read milestones, mark the active step complete, or undo the last completion."""
import argparse
import json
import os
from pathlib import Path
import secrets
import sys
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler, ProxyHandler


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("track", nargs="?")
    changes = parser.add_mutually_exclusive_group()
    changes.add_argument("--advance", metavar="ACTIVE_ID")
    changes.add_argument("--undo", metavar="COMPLETED_ID")
    parser.add_argument("--origin", default=os.environ.get("VANARANA_QUEUE_ORIGIN", "http://10.88.10.214:5173"))
    args = parser.parse_args()
    endpoint = args.origin.rstrip("/") + "/api/quiz-results/milestones"
    opener = build_opener(ProxyHandler({}), NoRedirect())
    with opener.open(endpoint, timeout=10) as response:
        data = json.load(response)
    tracks = [t for t in data["curriculum"] if not args.track or t["id"] == args.track]
    if not tracks:
        parser.error("Unknown track")
    if args.advance or args.undo:
        if not args.track:
            parser.error("Specify a track to change")
        host = urlsplit(args.origin).hostname
        if host not in ("localhost", "127.0.0.1", "::1", "10.88.10.214"):
            parser.error("Use the local server address for changes")
        directory = Path(os.environ.get("VANARANA_QUIZ_DIR") or Path.home() / ".vanarana/quiz-results")
        directory.mkdir(mode=0o700, parents=True, exist_ok=True)
        token = directory / ".coach-token"
        if not token.exists():
            with os.fdopen(os.open(token, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "w") as stream:
                stream.write(secrets.token_hex(32))
        change = dict(track=args.track, revision=data["revision"], milestone=args.advance or args.undo,
                      action="advance" if args.advance else "undo")
        req = Request(endpoint, data=json.dumps(change).encode(), headers={
            "Content-Type": "application/json", "Authorization": "Bearer " + token.read_text().strip()})
        with opener.open(req, timeout=10) as response:
            data = json.load(response)
    print("Revision", data["revision"])
    for track in tracks:
        done = data["completed"].get(track["id"], [])
        print(track["id"])
        for i, step in enumerate(track["steps"]):
            status = ("completed " + done[i]["at"] if i < len(done) else
                      "active" if i == len(done) else "upcoming")
            print(f"  {i+1}. {step['id']} · {status} · {step['name']} · {step['detail']}")
            if args.track or status == "active":
                print("     https://vanarana.ljh.me/" + step["href"])


if __name__ == "__main__":
    try:
        main()
    except HTTPError as exc:
        sys.exit("State or milestone changed. Read the track again." if exc.code == 409 else str(exc))
