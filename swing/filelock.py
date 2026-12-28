"""One writer at a time for a shared file, on any operating system.

Two analyses can finish at the same moment (a range session, and swings added on their own). Each reads
history.json, adds its row and writes it back, so without a lock one row could be lost.
"""

import contextlib
import os
import time
from collections.abc import Iterator

STALE_S = 30  # a lock older than this was left behind by a program that stopped


@contextlib.contextmanager
def locked(path: str, wait_s: float = 40) -> Iterator[None]:
    """Hold `<path>.lock` while the block runs. Raises TimeoutError when it can't be had in `wait_s` seconds."""
    lock, end = path + ".lock", time.monotonic() + wait_s
    while True:
        try:
            os.close(os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY))
            break
        except (FileExistsError, PermissionError):  # Windows says "permission" while the file is going away
            with contextlib.suppress(OSError):
                if time.time() - os.path.getmtime(lock) > STALE_S:
                    os.remove(lock)
                    continue
            if time.monotonic() > end:
                raise TimeoutError(f"{lock} is still held") from None
            time.sleep(0.05)
    try:
        yield
    finally:
        with contextlib.suppress(OSError):
            os.remove(lock)
