"""Read Vanarana's local ear practice results without starting a server."""
import argparse
import json
import os
import re
from collections import Counter, defaultdict
from datetime import date, datetime, timezone
from pathlib import Path
from statistics import median


QUIZZES = ("dominant-colors", "chord-quality", "bass-inversions", "voice-separation", "chord-progressions", "chromatic-solfege", "dictation")


def instant(value):
    stamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if stamp.tzinfo is None:
        raise ValueError("Include a timezone, e.g. 2026-12-22T06:00:00Z")
    return stamp.astimezone(timezone.utc)


def setup(row):
    settings = row["data"]["settings"]
    if row["quizId"] == "chord-progressions":
        keys = ("C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B")
        return " · ".join(["predict" if settings["predict"] else "identify", settings["approach"],
                           "/".join(sorted(settings["pool"])),
                           "random keys" if settings["key"] == "random" else keys[settings["key"]] + " major",
                           settings["instrument"], "varied voicings" if settings["vary"] else "fixed spacing"])
    if row["quizId"] == "dictation":
        detail = [settings["task"], str(settings["length"]) + " steps"]
        if settings["task"] not in ("rhythm", "attacks"):
            detail.extend([settings["instrument"], "random keys" if settings["randomKey"] else "C major"])
            if settings["vary"]:
                detail.append("varied spacing")
        return " · ".join(detail)
    if row["quizId"] == "chromatic-solfege":
        keys = "four per key" if settings.get("grouped") else "random keys" if settings["randomKey"] else "C major"
        cue = "IV–V7–I" if settings.get("cadence") else "tonic"
        return " · ".join(["/".join(settings["pool"]), keys, cue, settings["instrument"]])
    if row["quizId"] == "voice-separation":
        return " · ".join([settings["stage"], "random keys" if settings["randomKey"] else "C major",
                           settings["instrument"], f"{settings['balance']:+d} dB target"])
    if row["quizId"] in ("chord-quality", "bass-inversions"):
        if row["quizId"] == "chord-quality":
            parts = ["/".join(sorted(settings["pool"])),
                     "random roots" if settings["randomRoot"] else "C root",
                     "mixed inversions" if settings["inversions"] else "root position"]
        else:
            stage = settings.get("stage") or ("sevenths" if settings["sevenths"] else "triads")
            parts = [settings["task"], stage, "random keys" if settings["randomKey"] else "C major"]
            if settings.get("boost"):
                parts.append(f"+{settings['boost']} dB bass")
        parts.extend([settings["instrument"], "varied voicings" if settings["vary"] else "fixed spacing"])
        return " · ".join(parts)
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
    summary = f"{hits}/{len(rows)} ({hits/len(rows):.1%}), median {seconds:.2f}s, {replays} replays"
    measured = [r for r in rows if r.get("firstJudgment")]
    if measured:
        first = sum(r["firstJudgment"]["correct"] for r in measured)
        final = sum(r["correct"] for r in measured)
        summary += f", first {first}/{len(measured)} → final {final}/{len(measured)}"
    timed = [r for r in rows if "cueOffsetMs" in r]
    if timed:
        offsets = [r.get("firstJudgment", r)["responseTimeMs"] - r["cueOffsetMs"] for r in timed]
        valid = [ms for ms in offsets if ms >= 0]
        if valid:
            summary += f", after cue {median(valid)/1000:.2f}s"
        if len(valid) < len(timed):
            summary += f", {len(timed)-len(valid)} early"
    return summary


def report(rows):
    groups = defaultdict(list)
    for row in rows:
        day = instant(row["timestamp"]).date()
        groups[day, setup(row)].append(row)
    for (day, name), group in groups.items():
        print(f"\n{day} UTC · {name}")
        print(stats(group))
        sessions = defaultdict(list)
        contexts = defaultdict(list)
        targets = defaultdict(list)
        errors = Counter()
        for row in group:
            sessions[row["sessionId"]].append(row)
            data = row["data"]
            question = data["question"]
            expected, response = data["expected"], data["response"]
            if row["quizId"] == "dominant-colors":
                cadence = question["cadence"]
                if cadence != "isolated":
                    contexts["minor" if cadence in ("i", "ii", "iii", "vi") else "major"].append(row)
                expected = "+".join(sorted(expected)) or "7"
                response = "+".join(sorted(response)) or "7"
            elif row["quizId"] == "dictation":
                for error in data["errors"]:
                    errors["Step " + str(error["position"]) + " " + error["expected"], error["response"]] += 1
                continue
            elif row["quizId"] == "chord-progressions":
                if data["settings"]["approach"] == "mixed":
                    contexts["ii–V" if question["pair"] else "V only"].append(row)
            elif row["quizId"] == "voice-separation" and data["settings"]["stage"] == "order":
                positions = ("lowest", "middle", "highest")
                expected, response = positions[int(expected) - 1], positions[int(response) - 1]
            elif row["quizId"] == "voice-separation":
                positions = ("lower", "upper") if len(question["phrase"][1]) == 2 else (
                    "bottom", "lower inner", "upper inner", "top")
                if data["settings"]["stage"] == "change":
                    expected, response = positions[int(expected) - 1], positions[int(response) - 1]
                else:
                    contexts[positions[question["voice"]]].append(row)
            elif row["quizId"] == "chord-quality" and data["settings"]["inversions"]:
                role = ("root", "third", "fifth", "seventh", "ninth")[question["inversion"]]
                contexts[role + " in bass"].append(row)
            targets[expected].append(row)
            if not row["correct"]:
                errors[expected, response] += 1
        print("Session scores in order:", " ".join(
            f'{sum(r["correct"] for r in batch)}/{len(batch)}' for batch in sessions.values()))
        for label, batch in [*contexts.items(), *targets.items()]:
            print(f"  {label}: {stats(batch)}")
        for (expected, response), count in errors.most_common(5):
            print(f"  {expected} → {response} × {count}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--quiz", choices=(*QUIZZES, "all"), default="dominant-colors")
    parser.add_argument("--after", type=instant, help="Exclusive ISO timestamp with timezone")
    parser.add_argument("--through", type=instant, help="Inclusive ISO timestamp with timezone")
    parser.add_argument("--directory", type=Path, default=Path(os.environ.get("VANARANA_QUIZ_DIR")
                        or Path.home() / ".vanarana/quiz-results"), help="Quiz results root")
    args = parser.parse_args()
    quizzes = QUIZZES if args.quiz == "all" else [args.quiz]
    found = False
    for quiz in quizzes:
        folder = args.directory / quiz
        if not folder.is_dir():
            if args.quiz == "all":
                continue
            parser.error(f"Missing results folder {folder}")
        rows = read_answers(folder, args.after, args.through)
        if rows:
            found = True
            print(quiz, "through", rows[-1]["timestamp"], "UTC")
            print("Exact answers, excluding linked retries:", stats(rows))
            report(rows)
    if not found:
        print("No matching graded answers.")


def session_files(folder, after, through):
    start = after.date().isoformat() if after else date.min.isoformat()
    end = through.date().isoformat() if through else date.max.isoformat()

    # Exclude entire years and months before listing individual sessions.
    for year in folder.glob("[0-9]" * 4):
        if not start[:4] <= year.name <= end[:4]:
            continue
        for month in year.glob("[0-9]" * 2):
            prefix = f"{year.name}-{month.name}"
            if not start[:7] <= prefix <= end[:7]:
                continue
            for day in month.glob("[0-9]" * 2):
                if start <= f"{prefix}-{day.name}" <= end:
                    yield from day.glob("*.json")

    # A session stays under its first received answer's day. An offline
    # batch can extend its range in either direction, even across years.
    index = folder / "cross-date.json"
    if (after or through) and index.is_file():
        for session, span in json.loads(index.read_text(encoding="utf-8")).items():
            if start <= span["day"] <= end or span["last"] < start or span["first"] > end:
                continue
            if not re.fullmatch("[a-f0-9]{32}", session):
                continue
            day = date.fromisoformat(span["day"])
            path = folder / day.isoformat().replace("-", "/") / f"{session}.json"
            if path.is_file():
                yield path


def read_answers(folder, after, through):
    answers = {}
    for path in session_files(folder, after, through):
        for row in json.loads(path.read_text(encoding="utf-8")):
            if row["quizId"] != folder.name or row.get("retryOf"):
                continue
            stamp = instant(row["timestamp"])
            if (after and stamp <= after) or (through and stamp > through):
                continue
            answers[row["id"]] = row
    return sorted(answers.values(), key=lambda row: instant(row["timestamp"]))


if __name__ == "__main__":
    main()
