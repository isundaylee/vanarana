"""Read the shared queue, or append graded exercises in the given order."""
import argparse
import json
import os
from urllib.request import Request, urlopen


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--add", nargs=2, metavar=("TITLE", "LINK"), action="append",
                        help="Append one exercise. Repeat for an ordered block.")
    parser.add_argument("--origin", default=os.environ.get("VANARANA_QUEUE_ORIGIN", "http://10.88.10.214:5173"))
    args = parser.parse_args()
    items = []
    for title, link in args.add or []:
        href = link.removeprefix("https://vanarana.ljh.me/")
        if not href.startswith("#quizzes/ear-training/"):
            parser.error("Use a Vanarana practice link or its #quizzes/ear-training/ fragment")
        items.append({"title": title, "href": href})
    payload = json.dumps({"action": "append", "items": items}).encode() if items else None
    req = Request(args.origin.rstrip("/") + "/api/quiz-results/queue", data=payload,
                  headers={"Content-Type": "application/json"})
    with urlopen(req, timeout=10) as response:
        pending = json.load(response)["items"]
    print("https://vanarana.ljh.me/#quizzes/practice-plan")
    print(len(pending), "queued")
    for index, item in enumerate(pending, 1):
        print(index, item["title"], item["href"])


if __name__ == "__main__":
    main()
