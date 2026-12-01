# heterarchy-page 작업 지침

작업 전에 [.agents/DEVELOPMENT_RULES.md](.agents/DEVELOPMENT_RULES.md)와 [.agents/typescript_dev_harness/README.md](.agents/typescript_dev_harness/README.md) 및 [PROJECT_PROFILE.md](.agents/typescript_dev_harness/PROJECT_PROFILE.md)를 읽고 적용한다. 최신 사용자 정정이 충돌하는 공용 하네스 예외보다 우선한다.

본 프로젝트는 OpenAI Codex 데스크톱 앱과 동일한 **`Electron + React 19 + TypeScript + Vite`** 스택(`npm` + `package-lock.json` 단일 정본)을 사용한다. 기능별 계획을 Alexandria에 저장·확인한 뒤 개발하며, `codebase-refactor-guardian`과 UI 작업 시 `impeccable`을 참고한다. 완료 보고는 실제 실행한 검증 범위에 한정한다.
