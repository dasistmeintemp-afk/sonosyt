# Everything GitHub checks on every push, runnable locally:  make check
PYTHON ?= .venv/bin/python
RUFF ?= .venv/bin/ruff

.PHONY: install lint test e2e check simulator

install:            ## development setup (Python part; the browser tests need Playwright + Chromium)
	python3 -m venv .venv
	$(PYTHON) -m pip install -e '.[dev]'

lint:               ## code style and common mistakes (Python: Ruff, web UI: ESLint)
	$(RUFF) check .
	npx --no-install eslint

test:               ## unit, HTTP and architecture tests
	$(PYTHON) -m pytest -q

e2e:                ## the web UI in Chromium against the simulator
	PYTHON=$(PYTHON) node --test --test-concurrency=1 tests/e2e/ui.test.cjs

check: lint test e2e

simulator:          ## the UI with simulated speakers on http://127.0.0.1:8397/
	$(PYTHON) tests/e2e/simulator.py 8397 .simulator-cache
