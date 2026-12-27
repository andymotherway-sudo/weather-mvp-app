#!/usr/bin/env bash
set -euo pipefail

# Keeps the internal probe token out of shell history, source, and output.
read -r -s -p "WeatherPower probe token: " TOKEN
echo
trap 'unset TOKEN' EXIT

curl --silent --show-error --fail-with-body \
  -H "Authorization: Bearer $TOKEN" \
  "https://omniwx-api.omniwx.workers.dev/internal/weatherpower/mrms-products-probe"
echo
