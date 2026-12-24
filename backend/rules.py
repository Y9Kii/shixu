"""Evaluate the bundled, version-matched pure domain rules. Data never becomes code."""
import json
import threading
from functools import lru_cache
from pathlib import Path

import quickjs

_local = threading.local()


@lru_cache(maxsize=1)
def source():
    return (Path(__file__).parent / "generated/rules.js").read_text("utf-8")


def rule(name, data):
    if not hasattr(_local, "run"):
        vm = quickjs.Context()
        vm.set_memory_limit(192 * 1024 * 1024)
        vm.set_max_stack_size(1024 * 1024)
        vm.set_time_limit(10)
        vm.eval(source())
        _local.run = vm.get("runRule")
        _local.vm = vm
    try:
        payload = json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
        return json.loads(_local.run(name, payload))
    except (quickjs.JSException, UnicodeError, RecursionError, ValueError):
        raise ValueError("invalid input") from None
