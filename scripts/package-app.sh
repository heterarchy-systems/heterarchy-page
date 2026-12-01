#!/usr/bin/env bash
set -euo pipefail

# Heterarchy Desktop (macOS) packaging & installation shell entrypoint.
# Can be invoked directly (`./scripts/package-app.sh [command] [options]`) or via `make`.

export PATH="/opt/homebrew/bin:/usr/local/bin:${HOME}/.local/bin:/usr/bin:/bin:/usr/sbin:/sbin:${PATH:-}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
APP_BUNDLE_ID="systems.heterarchy.desktop"
APP_INSTALL_PATH="/Applications/Heterarchy.app"
APP_EXEC_PATH="${APP_INSTALL_PATH}/Contents/MacOS/Heterarchy"

usage() {
  cat <<'EOF'
Usage: ./scripts/package-app.sh [command] [options]

Commands:
  package     프로덕션 번들 빌드 후 dist/mac-arm64/Heterarchy.app 생성·서명 (기본값)
  install     실행 중인 앱 종료 후 /Applications/Heterarchy.app 에 정식 설치
  relaunch    install 수행 후 새 /Applications/Heterarchy.app 즉시 실행
  open        설치된 /Applications/Heterarchy.app 실행
  clean       out/ 및 dist/ 패키징 산출물 삭제
  help        도움말 출력

Options:
  --check       패키징 전에 전체 하네스·타입·린트·테스트(npm run check) 먼저 실행
  --skip-build  기존 out/ 산출물을 재사용해 electron-vite build 단계 생략
  -h, --help    도움말 출력
EOF
}

ensure_macos_and_tools() {
  if [[ "$(uname -s)" != "Darwin" ]]; then
    echo "Error: macOS(Darwin) 환경에서만 .app 패키징을 지원합니다." >&2
    exit 1
  fi
  for bin in node npm ditto plutil iconutil swift codesign xattr; do
    if ! command -v "${bin}" >/dev/null 2>&1; then
      echo "Error: 필수 도구 '${bin}' 를 PATH에서 찾을 수 없습니다." >&2
      exit 1
    fi
  done
}

stop_running_installed_app() {
  if ! pgrep -f "${APP_EXEC_PATH}" >/dev/null 2>&1; then
    return 0
  fi

  echo "-> 실행 중인 Heterarchy.app 종료 요청 중..."
  osascript -e "tell application id \"${APP_BUNDLE_ID}\" to quit" >/dev/null 2>&1 || true

  for _ in {1..20}; do
    if ! pgrep -f "${APP_EXEC_PATH}" >/dev/null 2>&1; then
      return 0
    fi
    sleep 0.25
  done

  echo "-> 정상 종료 대기 초과로 프로세스에 SIGTERM 전송..."
  pkill -TERM -f "${APP_EXEC_PATH}" >/dev/null 2>&1 || true
  sleep 0.5
}

COMMAND="package"
RUN_CHECK=0
SKIP_BUILD=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    package|install|relaunch|open|clean|help)
      COMMAND="$1"
      shift
      ;;
    --check)
      RUN_CHECK=1
      shift
      ;;
    --skip-build)
      SKIP_BUILD=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Error: 알 수 없는 인자입니다: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

cd "${PROJECT_ROOT}"

case "${COMMAND}" in
  help)
    usage
    exit 0
    ;;
  clean)
    echo "-> out/ 및 dist/ 빌드 산출물 정리 중..."
    rm -rf "${PROJECT_ROOT}/out" "${PROJECT_ROOT}/dist"
    echo "완료."
    exit 0
    ;;
  open)
    if [[ ! -d "${APP_INSTALL_PATH}" ]]; then
      echo "Error: ${APP_INSTALL_PATH} 이 아직 설치되지 않았습니다. 먼저 'make install'을 실행하세요." >&2
      exit 1
    fi
    open -a "${APP_INSTALL_PATH}"
    exit 0
    ;;
esac

ensure_macos_and_tools

PACKAGER_ARGS=()
if [[ "${RUN_CHECK}" -eq 1 ]]; then
  echo "-> 전체 검증 게이트(npm run check) 실행 중..."
  npm run check
  PACKAGER_ARGS+=("--skip-build")
elif [[ "${SKIP_BUILD}" -eq 1 ]]; then
  PACKAGER_ARGS+=("--skip-build")
fi

case "${COMMAND}" in
  package)
    node "${SCRIPT_DIR}/package-macos-app.mjs" "${PACKAGER_ARGS[@]+"${PACKAGER_ARGS[@]}"}"
    ;;
  install)
    stop_running_installed_app
    PACKAGER_ARGS+=("--install")
    node "${SCRIPT_DIR}/package-macos-app.mjs" "${PACKAGER_ARGS[@]+"${PACKAGER_ARGS[@]}"}"
    ;;
  relaunch)
    stop_running_installed_app
    PACKAGER_ARGS+=("--install")
    node "${SCRIPT_DIR}/package-macos-app.mjs" "${PACKAGER_ARGS[@]+"${PACKAGER_ARGS[@]}"}"
    echo "-> ${APP_INSTALL_PATH} 실행 중..."
    open -a "${APP_INSTALL_PATH}"
    ;;
esac
