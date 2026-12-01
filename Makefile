NPM := npm
PACKAGE_SCRIPT := ./scripts/package-app.sh
SKIP_BUILD ?= 0

PACKAGER_FLAGS := $(if $(filter 1 true yes,$(SKIP_BUILD)),--skip-build,)

.DEFAULT_GOAL := help

.PHONY: help package install relaunch app release open clean dev build rules architecture typecheck lint test check ci

help:
	@printf "Heterarchy Desktop (heterarchy-page) Make Targets\n\n"
	@printf "  make package       프로덕션 빌드 후 dist/mac-arm64/Heterarchy.app 생성·서명\n"
	@printf "  make install       /Applications/Heterarchy.app 빌드·서명 및 교체 설치\n"
	@printf "  make relaunch      기존 앱 종료 -> 빌드·설치 -> /Applications/Heterarchy.app 즉시 실행\n"
	@printf "  make release       전체 검증(check) 통과 후 /Applications/Heterarchy.app 정식 설치\n"
	@printf "  make open          설치된 /Applications/Heterarchy.app 실행\n"
	@printf "  make clean         out/ 및 dist/ 산출물 정리\n\n"
	@printf "  make check         하네스·아키텍처·타입·린트·테스트·빌드 일괄 검증\n"
	@printf "  make dev           개발용 Electron + Vite 서버 실행\n"
	@printf "\nOptions:\n"
	@printf "  SKIP_BUILD=1       이미 빌드된 out/ 을 재사용하여 패키징만 수행\n"

package:
	$(PACKAGE_SCRIPT) package $(PACKAGER_FLAGS)

install:
	$(PACKAGE_SCRIPT) install $(PACKAGER_FLAGS)

relaunch:
	$(PACKAGE_SCRIPT) relaunch $(PACKAGER_FLAGS)

app: relaunch

release:
	$(PACKAGE_SCRIPT) install --check

open:
	$(PACKAGE_SCRIPT) open

clean:
	$(PACKAGE_SCRIPT) clean

dev:
	$(NPM) run dev

build:
	$(NPM) run build

rules:
	$(NPM) run verify:harness

architecture:
	$(NPM) run verify:architecture

typecheck:
	$(NPM) run typecheck

lint:
	$(NPM) run lint

test:
	$(NPM) test

check:
	$(NPM) run check

ci: check
