"""Tell Bing, Yandex and the other search engines behind IndexNow which pages are new or changed. Run it after a deploy.

    python site/indexnow.py                  every page of the sitemap
    python site/indexnow.py /tr/ /editor/    only these
    python site/indexnow.py --dry            show what would be sent

The key is public by design: site/src/<key>.txt on the site proves that the sender may speak for it. Google does not take part."""
import glob
import json
import os
import re
import sys
import urllib.error
import urllib.request

HOST = "asciiflora.com"
SITE = f"https://{HOST}"


def read(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "asciiflora-indexnow"}), timeout=30).read().decode()


def key():
    found = [k for k in (os.path.basename(p)[:-4] for p in glob.glob(os.path.join(os.path.dirname(os.path.abspath(__file__)), "src", "*.txt"))) if re.fullmatch("[0-9a-f]{32}", k)]
    if len(found) != 1:
        sys.exit("There should be exactly one key file in site/src: <32 hex digits>.txt")
    return found[0]


def main(args):
    k, paths = key(), [a for a in args if a != "--dry"]
    urls = [SITE + "/" + p.lstrip("/") for p in paths] or re.findall(r"<loc>([^<]+)</loc>", read(SITE + "/sitemap.xml"))
    body = dict(host=HOST, key=k, keyLocation=f"{SITE}/{k}.txt", urlList=urls)
    print("\n".join(urls))
    if "--dry" in args:
        return
    try:
        live = read(body["keyLocation"]).strip()
    except urllib.error.HTTPError:
        live = ""
    if live != k:
        sys.exit("The key file is not on the site yet: deploy first.")
    request = urllib.request.Request("https://api.indexnow.org/indexnow", json.dumps(body).encode(), {"Content-Type": "application/json; charset=utf-8", "User-Agent": "asciiflora-indexnow"})
    try:
        print("sent:", urllib.request.urlopen(request, timeout=30).status)        # 200 taken, 202 taken and the key is still being checked
    except urllib.error.HTTPError as e:
        sys.exit(f"refused: {e.code} {e.read().decode()[:300]}")


if __name__ == "__main__":
    main(sys.argv[1:])
