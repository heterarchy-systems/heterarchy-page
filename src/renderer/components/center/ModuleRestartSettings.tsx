import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { LOCAL_MODULE_LABELS, type LocalModuleId, type LocalModuleRestartResult, type LocalModuleStatus } from '../../../shared/localModules';
import { fetchLocalModules, restartLocalModule } from '../../api/localModuleControl';
import { RefreshIcon } from '../icons/MonolineIcons';

function messageFor(error: unknown): string {
  return error instanceof Error ? error.message : '모듈 상태를 확인하지 못했습니다.';
}

export function ModuleRestartSettings(): ReactElement {
  const [modules, setModules] = useState<readonly LocalModuleStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<LocalModuleId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<LocalModuleRestartResult | null>(null);
  const mounted = useRef(false);
  const requestPending = useRef(false);
  const refreshPending = useRef(false);

  const refresh = useCallback((): Promise<void> => {
    if (refreshPending.current) return Promise.resolve();
    refreshPending.current = true;
    return fetchLocalModules().then((current) => {
      if (mounted.current) { setModules(current); setError(null); }
    }).catch((reason: unknown) => {
      if (mounted.current) setError(messageFor(reason));
    }).finally(() => {
      refreshPending.current = false;
      if (mounted.current) setLoading(false);
    });
  }, []);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    return () => { mounted.current = false; };
  }, [refresh]);

  const restarting = modules.some((module) => module.restarting);
  useEffect(() => {
    if (!restarting) return;
    const timer = window.setInterval(() => { void refresh(); }, 2_000);
    return () => { window.clearInterval(timer); };
  }, [refresh, restarting]);

  async function restart(module: LocalModuleId): Promise<void> {
    if (requestPending.current) return;
    requestPending.current = true;
    setPending(module); setResult(null); setError(null);
    try {
      const response = await restartLocalModule(module);
      if (mounted.current) setResult(response);
    } catch (reason: unknown) {
      if (mounted.current) setError(messageFor(reason));
    } finally {
      requestPending.current = false;
      if (mounted.current) { setPending(null); await refresh(); }
    }
  }

  return (
    <section aria-label="모듈 재기동" className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[var(--foreground)]">모듈 재기동</h3>
          <p className="mt-1 text-xs text-[var(--muted-foreground)]">이 Mac에서 실행 중인 모듈을 개별로 재기동합니다.</p>
        </div>
        <button type="button" onClick={() => { setLoading(true); void refresh(); }} disabled={loading || pending !== null}
          className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs hover:bg-[var(--secondary)] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2">
          {loading ? '확인 중…' : '상태 새로고침'}
        </button>
      </div>
      <div className="mt-3 divide-y divide-[var(--card-border)]">
        {modules.map((module) => (
          <div key={module.module} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-[var(--foreground)]">{LOCAL_MODULE_LABELS[module.module]}</span>
                <span className="text-[var(--muted-foreground)]">{module.restarting ? '재기동 중' : module.healthy ? '연결됨' : '확인 필요'}</span>
              </div>
              {module.reason.length > 0 ? <p className="mt-1 text-xs text-[var(--muted-foreground)]">{module.reason}</p> : null}
            </div>
            <button type="button" aria-label={`${LOCAL_MODULE_LABELS[module.module]} 재기동`}
              disabled={!module.available || pending !== null || restarting || loading}
              onClick={() => { void restart(module.module); }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs hover:bg-[var(--secondary)] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2">
              <RefreshIcon className="h-3.5 w-3.5" />
              {pending === module.module || module.restarting ? '재기동 중…' : '재기동'}
            </button>
          </div>
        ))}
      </div>
      {error === null ? null : <p role="alert" className="mt-3 text-xs text-[var(--error)]">{error}</p>}
      {result === null ? null : <p role={result.outcome === 'failed' ? 'alert' : 'status'}
        className={`mt-3 text-xs ${result.outcome === 'failed' ? 'text-[var(--error)]' : 'text-[var(--muted-foreground)]'}`}>
        {LOCAL_MODULE_LABELS[result.module]}: {result.message}
      </p>}
    </section>
  );
}
