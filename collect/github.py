"""Small GitHub REST client. It uses only the Python standard library."""

import json
import os
import shutil
import ssl
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

API = "https://api.github.com/"
RAW = "https://raw.githubusercontent.com/"


def _ssl_context():
    # The python.org macOS build has no CA bundle. Use certifi or the system file.
    try:
        import certifi  # type: ignore

        return ssl.create_default_context(cafile=certifi.where())
    except ImportError:
        pass
    for path in ("/etc/ssl/cert.pem", "/etc/ssl/certs/ca-certificates.crt"):
        if os.path.exists(path):
            return ssl.create_default_context(cafile=path)
    return ssl.create_default_context()


def _token():
    tok = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")
    if tok:
        return tok
    if shutil.which("gh"):
        out = subprocess.run(["gh", "auth", "token"], capture_output=True, text=True)
        if out.returncode == 0 and out.stdout.strip():
            return out.stdout.strip()
    sys.exit("No GitHub token. Set GITHUB_TOKEN or log in with `gh auth login`.")


class GitHub:
    def __init__(self):
        self.token = _token()
        self.ctx = _ssl_context()
        self.lock = threading.Lock()
        self.calls = 0

    def _request(self, url, accept):
        req = urllib.request.Request(url, headers={
            "Authorization": "Bearer " + self.token,
            "Accept": accept,
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "software-survey-collector",
        })
        for attempt in range(5):
            try:
                with urllib.request.urlopen(req, timeout=60, context=self.ctx) as r:
                    with self.lock:
                        self.calls += 1
                    self._respect_limit(r.headers)
                    return r.read()
            except urllib.error.HTTPError as e:
                if e.code in (403, 429) and self._wait_for_limit(e.headers):
                    continue
                if e.code in (404, 403, 409, 410, 422, 451):
                    return None  # not found, empty repo, dependency graph off, ...
                time.sleep(2 * (attempt + 1))
            except (urllib.error.URLError, TimeoutError, ConnectionError):
                time.sleep(2 * (attempt + 1))
        print(f"  giving up on {url}", file=sys.stderr)
        return None

    @staticmethod
    def _respect_limit(headers):
        remaining = headers.get("X-RateLimit-Remaining")
        if remaining is not None and int(remaining) < 20:
            GitHub._sleep_until(headers.get("X-RateLimit-Reset"))

    @staticmethod
    def _wait_for_limit(headers):
        if headers.get("Retry-After"):
            time.sleep(int(headers["Retry-After"]) + 1)
            return True
        if headers.get("X-RateLimit-Remaining") == "0":
            GitHub._sleep_until(headers.get("X-RateLimit-Reset"))
            return True
        return False

    @staticmethod
    def _sleep_until(reset):
        if not reset:
            return
        wait = max(0, int(reset) - int(time.time())) + 5
        print(f"  rate limit low; waiting {wait} s", file=sys.stderr)
        time.sleep(wait)

    def get(self, path):
        url = path if path.startswith("http") else API + path.lstrip("/")
        data = self._request(url, "application/vnd.github+json")
        return json.loads(data) if data else None

    def paged(self, path):
        sep = "&" if "?" in path else "?"
        page, items = 1, []
        while True:
            batch = self.get(f"{path}{sep}per_page=100&page={page}")
            if not batch:
                return items
            items += batch
            if len(batch) < 100:
                return items
            page += 1

    def raw(self, full_name, ref, path):
        """Read a file through raw.githubusercontent.com. It does not use the REST quota."""
        quoted = urllib.parse.quote(path, safe="/")
        data = self._request(f"{RAW}{full_name}/{urllib.parse.quote(ref, safe='')}/{quoted}", "*/*")
        return data.decode("utf-8", "replace") if data else None
