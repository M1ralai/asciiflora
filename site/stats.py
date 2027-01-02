"""How often something was made, opened or saved: the events of the live site, each with its time (site/migrations/0002_events.sql).

    python site/stats.py               sums, and the last 20 events
    python site/stats.py --last 200    more of them
    python site/stats.py --local       of the database on this computer
"""
import argparse
import datetime
import json
import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
WHAT = dict(mcp_try="assistant read the guide", mcp="made by an assistant", form="made in a form", done="finished in the editor", open="link opened", envelope="envelope opened", link="link copied or sent", short="short link made",
            mp4="MP4 saved", png="picture saved", toml="piece.toml saved", ascii="video to ASCII saved", plain="text flower copied")
HOUR, DAY = 3600, 86400


def ask(sql, where):
    r = subprocess.run(["npx", "wrangler", "d1", "execute", "DB", where, "--json", "--command", sql], cwd=HERE, capture_output=True, text=True, stdin=subprocess.DEVNULL)
    try:
        return [x["results"] for x in json.loads(r.stdout)]
    except (ValueError, KeyError, TypeError):
        sys.exit((r.stderr or r.stdout).strip()[-800:])


def main():
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--last", type=int, default=20)
    p.add_argument("--local", action="store_true")
    a, t = p.parse_args(), int(time.time())
    sums, last, kept = ask(f"SELECT what, sum(at > {t - HOUR}) h, sum(at > {t - DAY}) d, sum(at > {t - 7 * DAY}) w, count(*) n FROM events GROUP BY what; "
                           f"SELECT at, what, lang FROM events ORDER BY at DESC, rowid DESC LIMIT {max(0, a.last)}; "
                           "SELECT (SELECT count(*) FROM users) users, (SELECT count(*) FROM pieces) pieces", "--local" if a.local else "--remote")
    of = {r["what"]: r for r in sums}
    print(f"{'':28}{'1 hour':>9}{'24 hours':>10}{'7 days':>9}{'all':>9}")
    for what, name in WHAT.items():
        r = of.get(what, {})
        print(f"{name:28}{r.get('h', 0):>9}{r.get('d', 0):>10}{r.get('w', 0):>9}{r.get('n', 0):>9}")
    print(f"\naccounts {kept[0]['users']}, saved pieces {kept[0]['pieces']}\n")
    for r in last:
        print(f"{datetime.datetime.fromtimestamp(r['at']):%Y-%m-%d %H:%M:%S}  {r['lang']}  {WHAT.get(r['what'], r['what'])}")


if __name__ == "__main__":
    main()
