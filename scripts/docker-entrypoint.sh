#!/bin/sh
set -eu

# Railway injects PORT. Local Docker and Compose keep the historical 8000 default.
PORT="${PORT:-8000}"
exec uvicorn app.main:app --host 0.0.0.0 --port "$PORT"
