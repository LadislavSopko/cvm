#!/bin/bash
# Runs the planexecutor scenarios through MCP on the built server.
# Usage, from anywhere: bash test/programs/run-plan-scenarios.sh ["<scenario name>"|all]
# What the scenarios are and how to add one: test/programs/tddab/README.md
set -euo pipefail

scenario="${1:-all}"
cd "$(dirname -- "$0")/../.."

npx nx run-many --target=build --all

cd test/integration
CVM_SANDBOX_PATHS="$(pwd)"
export CVM_SANDBOX_PATHS
npx tsx mcp-test-client.ts "--scenario=$scenario"
