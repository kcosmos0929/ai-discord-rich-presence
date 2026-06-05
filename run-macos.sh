#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")"

if [ ! -f config.json ]; then
  echo "config.json not found."
  echo "Copying config.example.json to config.json..."
  cp config.example.json config.json
  echo
  echo "Edit config.json and set your Discord Application Client ID before running again."
  exit 1
fi

node src/index.js
