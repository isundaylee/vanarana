"""Read Vanarana's local Dominant Colors results without starting a server."""
import argparse
import json
import os
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from statistics import median


def instant(value):
    stamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if stamp.tzinfo is None:
        raise ValueError("Include a timezone, e.g. 2026-12-22T06:00:00Z")
    return stamp.astimezone(timezone.utc)


def setup(row):
    settings = row["data"]["settings"]
    choices = (["7"] if settings["plain"] else []) + sorted(settings["pool"], key=("♭9", "9", "♯9", "♯11", "♭13", "13").index)
    parts = ["/".join(choices), settings["context"], settings["instrument"],
             "random roots" if settings["randomRoot"] else "fixed root",
             "varied voicings" if settings["vary"] else "fixed voicing",
             "arpeggio" if settings["arpeggio"] else "block"]
    if settings["combine"]:
        parts.append("combinations")
    if settings["context"] != "isolated":
        parts.append(settings["quality"])
    if settings["context"] in ("secondary", "mixed"):
        parts.append(",".join(sorted(settings["destinations"])))
    return " · ".join(parts)


def stats(rows):
    hits = sum(r["correct"] for r in rows)
    seconds = median(r["responseTimeMs"] for r in rows) / 1000
    replays = sum(r["replayCount"] for r in rows)
    return f"{hits}/{len(rows)} ({hits/len(rows):.1%}), median {seconds:.2f}s, {replays} replays"


def report(rows):
    groups = defaultdict(list)
    for row in rows:
        day = instant(row["timestamp"]).date()
        groups[day, setup(row)].append(row)
    for (day, name), group in groups.items():
        print(f"\n{day} UTC · {name}")
        print(stats(group))
        sessions = defaultdict(list)
        resolutions = defaultdict(list)
        colors = defaultdict(list)
        errors = Counter()
        for row in group:
            sessions[row["sessionId"]].append(row)
            data = row["data"]
            cadence = data["question"]["cadence"]
            if cadence != "isolated":
                resolutions["minor" if cadence in ("i", "ii", "iii", "vi") else "major"].append(row)
            expected = "+".join(sorted(data["expected"])) or "7"
            response = "+".join(sorted(data["response"])) or "7"
            colors[expected].append(row)
            if not row["correct"]:
                errors[expected, response] += 1
        print("Session scores in order:", " ".join(
            f'{sum(r["correct"] for r in batch)}/{len(batch)}' for batch in sessions.values()))
        for label, batch in [*resolutions.items(), *colors.items()]:
            print(f"  {label}: {stats(batch)}")
        for (expected, response), count in errors.most_common(5):
            print(f"  {expected} → {response} × {count}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--after", type=instant, help="Exclusive ISO timestamp with timezone")
    parser.add_argument("--through", type=instant, help="Inclusive ISO timestamp with timezone")
    parser.add_argument("--directory", type=Path, default=Path(os.environ.get("VANARANA_QUIZ_DIR")
                        or Path.home() / ".vanarana/quiz-results"), help="Quiz results root")
    args = parser.parse_args()
    folder = args.directory / "dominant-colors"
    if not folder.is_dir():
        parser.error(f"Missing results folder {folder}")
    answers = {}
    for path in folder.glob("*.json"):
        for row in json.loads(path.read_text(encoding="utf-8")):
            if row["quizId"] != "dominant-colors" or row.get("retryOf"):
                continue
            stamp = instant(row["timestamp"])
            if (args.after and stamp <= args.after) or (args.through and stamp > args.through):
                continue
            answers[row["id"]] = row
    rows = sorted(answers.values(), key=lambda row: instant(row["timestamp"]))
    if not rows:
        print("No matching graded answers.")
        return
    print("Latest included answer:", rows[-1]["timestamp"])
    print("Exact answers, excluding linked retries:", stats(rows))
    report(rows)


if __name__ == "__main__":
    main()
