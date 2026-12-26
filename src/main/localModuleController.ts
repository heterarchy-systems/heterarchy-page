import { LOCAL_MODULE_IDS, decodeLocalModuleId, type LocalModuleId, type LocalModuleRestartResult, type LocalModuleStatus } from '../shared/localModules';

export interface LocalModuleHost {
  readonly inspect: (module: LocalModuleId) => Promise<LocalModuleStatus>;
  readonly assertIdle: (module: LocalModuleId) => Promise<void>;
  readonly restart: (module: LocalModuleId, previous: LocalModuleStatus) => Promise<void>;
  readonly waitForReplacement: (module: LocalModuleId, previous: LocalModuleStatus) => Promise<void>;
}

/** Owns one operator restart at a time, independently of renderer navigation. */
export class LocalModuleController {
  private restarting: LocalModuleId | null = null;
  private completion: Promise<void> = Promise.resolve();
  private complete: (() => void) | null = null;

  private readonly isEnabledFn: () => boolean;

  public constructor(
    private readonly host: LocalModuleHost,
    enabled: boolean | (() => boolean),
  ) {
    this.isEnabledFn = typeof enabled === 'function' ? enabled : () => enabled;
  }

  public isRestarting(): boolean { return this.restarting !== null; }

  public whenIdle(): Promise<void> { return this.completion; }

  public async statuses(): Promise<readonly LocalModuleStatus[]> {
    if (!this.isEnabledFn()) {
      return LOCAL_MODULE_IDS.map((module) => ({ module, available: false, healthy: false,
        restarting: false, pid: null, reason: '로컬 macOS Gateway 연결에서 사용할 수 있습니다.' }));
    }
    return Promise.all(LOCAL_MODULE_IDS.map(async (module) => ({
      ...await this.host.inspect(module), restarting: this.restarting === module,
    })));
  }

  public async restart(rawModule: unknown, confirm: (module: LocalModuleId) => Promise<boolean>): Promise<LocalModuleRestartResult> {
    const module = decodeLocalModuleId(rawModule);
    if (!this.isEnabledFn()) return { module, outcome: 'failed', message: '로컬 모듈 재기동을 지원하지 않는 연결입니다.' };
    if (this.restarting !== null) return { module, outcome: 'failed', message: '다른 재기동이 진행 중입니다. 완료 후 다시 시도하세요.' };
    this.restarting = module;
    this.completion = new Promise<void>((resolve) => { this.complete = resolve; });
    try {
      const initial = await this.host.inspect(module);
      if (!initial.available) throw new Error(initial.reason);
      if (!await confirm(module)) return { module, outcome: 'cancelled', message: '재기동을 취소했습니다.' };
      await this.host.assertIdle(module);
      // Reinspect after the native dialog; never act on its earlier process snapshot.
      const previous = await this.host.inspect(module);
      if (!previous.available) throw new Error(previous.reason);
      await this.host.restart(module, previous);
      await this.host.waitForReplacement(module, previous);
      return { module, outcome: 'restarted', message: '새 프로세스와 정상 응답을 확인했습니다.' };
    } catch (error: unknown) {
      return { module, outcome: 'failed', message: error instanceof Error ? error.message : '재기동 결과를 확인하지 못했습니다. 상태를 새로고침하세요.' };
    } finally {
      this.restarting = null;
      this.complete?.();
      this.complete = null;
    }
  }
}
