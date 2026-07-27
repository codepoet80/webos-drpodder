#!/bin/bash
# Package the Enyo rebuild of drPodder Redux into an ipk.
# Requires the legacy webOS SDK (palm-package). Output lands in ../_bin.
DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" >/dev/null && pwd )"
mkdir -p "$DIR/../_bin"
palm-package "$DIR" -o "$DIR/../_bin"
