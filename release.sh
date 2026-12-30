#!/bin/sh
# Usage: ./release.sh 8   Sets the version number everywhere before a push.
set -e
sed -i "s/^const VERSION = '[^']*'/const VERSION = '$1'/" sw.js
sed -i "s/?v=[0-9]*\"/?v=$1\"/g; s/const VERSION='[^']*'/const VERSION='$1'/" index.html
