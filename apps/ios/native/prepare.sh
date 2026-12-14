#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
# shellcheck source=common.sh
source ./common.sh
ios_acquire_work_lock
trap ios_release_work_lock EXIT
printf '%s\n' "$$" > "$ios_work_lock/pid"
node ../../../scripts/check-toolchain.mjs
[[ "$(pod --version)" == 1.16.2 ]] || { echo 'Use CocoaPods 1.16.2.' >&2; exit 1; }
mkdir -p .work
rm -f .work/prepared-inputs.sha256
npm --prefix ../../.. ci --no-audit --no-fund
ios_build_workspaces=()
for package in "${ios_workspace_paths[@]}"; do ios_build_workspaces+=("--workspace=@openpane/${package##*/}"); done
npm --prefix ../../.. run build "${ios_build_workspaces[@]}"
npm ci --no-audit --no-fund
node normalize-hermes.cjs
cp ios/Podfile.lock ios/Podfile.lock.expected
trap 'if [[ "$ios_interrupted" == 0 ]]; then rm -f ios/Podfile.lock.expected; fi; ios_release_work_lock' EXIT
(cd ios && pod install --deployment)
diff -u ios/Podfile.lock.expected ios/Podfile.lock >&2 || {
  cp ios/Podfile.lock.expected ios/Podfile.lock
  echo 'Podfile.lock changed during preparation.' >&2; exit 1;
}
{
  shasum -a 256 package.json package-lock.json ../package.json ios/Podfile ios/Podfile.lock \
    normalize-hermes.cjs metro.config.cjs ../../../package.json ../../../package-lock.json ../../../.node-version \
    ../../../tsconfig.base.json
  for script in "${ios_build_scripts[@]}"; do shasum -a 256 "../../../$script"; done
  for package in "${ios_workspace_paths[@]}"; do
    shasum -a 256 "../../../$package/package.json" ../../../"$package"/tsconfig*.json
    find "../../../$package/src" "../../../$package/dist" -type f -exec shasum -a 256 {} +
  done
} > .work/prepared-inputs.sha256.tmp
mv .work/prepared-inputs.sha256.tmp .work/prepared-inputs.sha256
