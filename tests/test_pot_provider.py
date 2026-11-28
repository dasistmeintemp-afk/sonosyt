import subprocess

from sonosyt.adapters.pot_provider import PotProvider


class Proc:
    def __init__(self, code=1, err=b"boom"):
        self.returncode, self.err = code, err

    def communicate(self):
        return b"", self.err


def make_home(tmp_path):
    (tmp_path / "server" / "src").mkdir(parents=True)
    (tmp_path / "server" / "node_modules").mkdir()
    (tmp_path / "server" / "src" / "main.ts").write_text("")
    return tmp_path


def test_not_installed_means_not_started(tmp_path):
    assert PotProvider(tmp_path).start() is False


def test_restarts_with_growing_pause_and_leaves_a_running_one_alone(tmp_path):
    home = make_home(tmp_path)
    started, pauses, answers = [], [], [None, None, None, {"version": "2.0.2"}]
    provider = PotProvider(home, deno="sh", popen=lambda cmd, **kw: started.append((cmd, kw["cwd"])) or Proc(),
                           ping=lambda port: answers.pop(0) if answers else provider.stopped.set(),
                           sleep=pauses.append)
    assert provider.available()
    provider.run()
    assert len(started) == 3 and started[0][1] == home / "server" / "node_modules"
    assert "--port" in started[0][0] and "../src/main.ts" in started[0][0]
    assert pauses == [10, 20, 40, 60]   # backoff after each crash; then another provider answers


def test_runs_the_real_provider_when_present(tmp_path):
    """With deno and an installed provider (as in the Docker image) it answers /ping."""
    import os
    import shutil
    import time

    import pytest

    home = os.environ.get("SONOSYT_TEST_POT_HOME")
    deno = shutil.which("deno") or os.environ.get("SONOSYT_TEST_DENO")
    if not home or not deno:
        pytest.skip("no PO-token provider installed here")
    from sonosyt.adapters.pot_provider import ping

    provider = PotProvider(home, deno=deno, port=4431)
    provider.start()
    for _ in range(40):
        if ping(4431):
            break
        time.sleep(0.5)
    answer = ping(4431)
    provider.stopped.set()
    subprocess.run(["pkill", "-f", "--port 4431"], check=False)
    assert answer and answer["version"]
