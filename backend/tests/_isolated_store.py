"""
Import this before `main` (or `storage`) in any test that builds the app's store.

It points RECOZA_STORE_PATH at a throwaway file, so tests never read or write the real
backend/data/user_store.json. The file is deleted when the test process exits.
"""
import atexit
import os
import shutil
import tempfile

import sys

if "storage" in sys.modules:  # imported earlier: its default path was already fixed before we could redirect it
    raise RuntimeError("`storage` was imported before _isolated_store; import _isolated_store first.")

_dir = tempfile.mkdtemp(prefix="recoza_test_store_")
os.environ["RECOZA_STORE_PATH"] = os.path.join(_dir, "user_store.json")
atexit.register(shutil.rmtree, _dir, ignore_errors=True)

REAL_STORE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "user_store.json")


def assert_isolated(store_path: str) -> None:
    """Fails loudly if a store ever points at the real file (e.g. `storage` was imported before this module)."""
    if os.path.abspath(store_path) == os.path.abspath(REAL_STORE):
        raise RuntimeError("Tests must not use backend/data/user_store.json: import _isolated_store before main/storage.")
