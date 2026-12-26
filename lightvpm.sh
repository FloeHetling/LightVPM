#!/bin/sh
exec node "$(dirname "$0")/lvpm.ts" serve --open
