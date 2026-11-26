"""Arduino toolchain (arduino-cli + avr core + Servo/Firmata), installed lazily on first use
into ARDUINO_HOME so it works in any container (x86_64 or ARM64) without an image change."""

import asyncio
import os
import platform
import re
import shutil
import tarfile
import tempfile
import urllib.request
from pathlib import Path

ARDUINO_HOME = Path(os.environ.get("ARDUINO_HOME", str(Path.home() / ".roboedu-arduino")))
CLI = ARDUINO_HOME / "arduino-cli"
ENV = {
    **os.environ,
    "HOME": os.environ.get("HOME", str(ARDUINO_HOME)),
    "ARDUINO_DIRECTORIES_DATA": str(ARDUINO_HOME / "data"),
    "ARDUINO_DIRECTORIES_DOWNLOADS": str(ARDUINO_HOME / "dl"),
    "ARDUINO_DIRECTORIES_USER": str(ARDUINO_HOME / "user"),
}

BOARDS = {
    "uno": "arduino:avr:uno",
    "nano": "arduino:avr:nano:cpu=atmega328",
    "nano_old": "arduino:avr:nano:cpu=atmega328old",
    "mega": "arduino:avr:mega:cpu=atmega2560",
}

_install_lock = asyncio.Lock()
_compile_slots = asyncio.Semaphore(2)
_state = {"ready": False, "installing": False, "error": ""}
_firmata_cache: dict[str, str] = {}

# Only `#include <Name.h>` of plain library headers — no paths, no quoted includes.
_INCLUDE = re.compile(r'^\s*#\s*include\s*(.*)$', re.M)
_SAFE_INCLUDE = re.compile(r'^<[A-Za-z0-9_]+(\.h)?>\s*(//.*)?$')


def status() -> dict:
    return dict(_state)


async def _run(*args: str, timeout: int = 600) -> tuple[int, str]:
    proc = await asyncio.create_subprocess_exec(
        *args, env=ENV, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT
    )
    try:
        out, _ = await asyncio.wait_for(proc.communicate(), timeout)
    except asyncio.TimeoutError:
        proc.kill()
        return 124, "Waktu kompilasi habis"
    return proc.returncode or 0, out.decode(errors="replace")


def _download_cli() -> None:
    arch = "ARM64" if platform.machine().lower() in ("aarch64", "arm64") else "64bit"
    url = f"https://downloads.arduino.cc/arduino-cli/arduino-cli_latest_Linux_{arch}.tar.gz"
    ARDUINO_HOME.mkdir(parents=True, exist_ok=True)
    tgz = ARDUINO_HOME / "cli.tgz"
    urllib.request.urlretrieve(url, tgz)
    with tarfile.open(tgz) as t:
        t.extract("arduino-cli", ARDUINO_HOME)
    tgz.unlink(missing_ok=True)
    CLI.chmod(0o755)


async def ensure_toolchain() -> bool:
    if _state["ready"]:
        return True
    async with _install_lock:
        if _state["ready"]:
            return True
        _state.update(installing=True, error="")
        try:
            if not CLI.exists():
                await asyncio.to_thread(_download_cli)
            code, out = await _run(str(CLI), "core", "list")
            if "arduino:avr" not in out:
                await _run(str(CLI), "core", "update-index")
                code, out = await _run(str(CLI), "core", "install", "arduino:avr")
                if code != 0:
                    raise RuntimeError(out[-500:])
            code, out = await _run(str(CLI), "lib", "list")
            if "Servo" not in out or "Firmata" not in out:
                await _run(str(CLI), "lib", "install", "Servo", "Firmata")
            _state["ready"] = True
        except Exception as exc:  # surfaced via /arduino/status
            _state["error"] = str(exc)[:500]
        finally:
            _state["installing"] = False
    return _state["ready"]


def unsafe_include(code: str) -> str | None:
    for m in _INCLUDE.finditer(code):
        if not _SAFE_INCLUDE.match(m.group(1).strip()):
            return m.group(0).strip()
    return None


def _clean_output(out: str, tmp: str) -> str:
    return out.replace(tmp, "").replace(str(ARDUINO_HOME), "~")[-6000:]


async def compile_sketch(code: str, board: str) -> tuple[bool, str, str]:
    """Return (ok, intel_hex, log)."""
    if not await ensure_toolchain():
        return False, "", "Toolchain Arduino belum siap: " + _state["error"]
    async with _compile_slots:
        tmp = tempfile.mkdtemp(prefix="rb-")
        try:
            sketch = Path(tmp) / "sketch"
            sketch.mkdir()
            (sketch / "sketch.ino").write_text(code)
            outdir = Path(tmp) / "out"
            rc, out = await _run(str(CLI), "compile", "-b", BOARDS[board], "--output-dir", str(outdir), str(sketch), timeout=120)
            log = _clean_output(out, tmp)
            if rc != 0:
                return False, "", log
            return True, (outdir / "sketch.ino.hex").read_text(), log
        finally:
            shutil.rmtree(tmp, ignore_errors=True)


async def firmata_hex(board: str) -> tuple[bool, str, str]:
    if board in _firmata_cache:
        return True, _firmata_cache[board], "cached"
    if not await ensure_toolchain():
        return False, "", "Toolchain Arduino belum siap: " + _state["error"]
    src = ARDUINO_HOME / "user" / "libraries" / "Firmata" / "examples" / "StandardFirmata" / "StandardFirmata.ino"
    ok, hx, log = await compile_sketch(src.read_text(), board)
    if ok:
        _firmata_cache[board] = hx
    return ok, hx, log
