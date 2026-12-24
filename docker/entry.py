"""One image, two unprivileged processes. Stop both if either exits."""
import signal
import subprocess
import sys
import time

children = []


def stop(*_):
    for proc in children:
        if proc.poll() is None:
            proc.terminate()


signal.signal(signal.SIGTERM, stop)
signal.signal(signal.SIGINT, stop)
try:
    children.append(subprocess.Popen([sys.executable, "-m", "backend", "--origin", "http://127.0.0.1",
                                      "--origin", "http://localhost"]))
    children.append(subprocess.Popen(["nginx", "-g", "daemon off;"]))
    while all(p.poll() is None for p in children):
        time.sleep(0.25)
    sys.exit(next(p.returncode for p in children if p.returncode is not None))
finally:
    stop()
    for child in children:
        child.wait(timeout=8)
