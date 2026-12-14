import type { Dispatch, ReactElement, SetStateAction } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  ConsoleProjectItem,
  McpAccessClass,
  McpRegistryTransport,
} from '../../api/types';
import {
  TW_BTN_PRIMARY,
  TW_BTN_SECONDARY,
  TW_CARD,
  TW_FIELD_LABEL,
  TW_FOCUS_RING,
  TW_INPUT,
} from '../../styles/twTokens';
import { CheckIcon, FolderClosedIcon, PlusIcon } from '../icons/MonolineIcons';
import { buildWorkspaceOptions, type McpCatalogFormState } from './mcpCatalogValidation';

export interface McpServerFormSectionProps {
  readonly form: McpCatalogFormState;
  readonly setForm: Dispatch<SetStateAction<McpCatalogFormState>>;
  readonly editingId: string | null;
  readonly projects: readonly ConsoleProjectItem[];
  readonly activeWorkspaceId?: string | null | undefined;
  readonly activeProjectName?: string | null | undefined;
  readonly busy: boolean;
  readonly canSave: boolean;
  readonly onCancelEdit: () => void;
  readonly onSave: () => void;
}

function toggleWorkspaceSelection(
  current: readonly string[],
  targetId: string,
): readonly string[] {
  const exists = current.some((id) => id.toLowerCase() === targetId.toLowerCase());
  if (exists) {
    return current.filter((id) => id.toLowerCase() !== targetId.toLowerCase());
  }
  return [...current, targetId];
}

export function McpServerFormSection({
  form,
  setForm,
  editingId,
  projects,
  activeWorkspaceId,
  activeProjectName,
  busy,
  canSave,
  onCancelEdit,
  onSave,
}: McpServerFormSectionProps): ReactElement {
  const { t } = useTranslation();
  const workspaceOptions = buildWorkspaceOptions(projects, activeWorkspaceId, activeProjectName);

  return (
    <section className={`${TW_CARD} space-y-3 p-5`}>
      <h4 className="text-xs font-semibold text-[var(--foreground)]">
        {editingId !== null
          ? t('mcpCatalog.editHeading', { id: editingId })
          : t('mcpCatalog.addHeading')}
      </h4>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="space-y-1">
          <span className={TW_FIELD_LABEL}>{t('mcpCatalog.serverId')}</span>
          <input
            type="text"
            data-testid="mcp-form-server-id"
            disabled={busy || editingId !== null}
            value={form.serverId}
            placeholder={t('mcpCatalog.serverIdHint')}
            onChange={(e) => {
              setForm((prev) => ({ ...prev, serverId: e.target.value }));
            }}
            className={TW_INPUT}
          />
        </label>

        <label className="space-y-1">
          <span className={TW_FIELD_LABEL}>{t('mcpCatalog.displayName')}</span>
          <input
            type="text"
            data-testid="mcp-form-display-name"
            disabled={busy}
            value={form.displayName}
            onChange={(e) => {
              setForm((prev) => ({ ...prev, displayName: e.target.value }));
            }}
            className={TW_INPUT}
          />
        </label>

        <label className="space-y-1">
          <span className={TW_FIELD_LABEL}>{t('mcpCatalog.transport')}</span>
          <select
            data-testid="mcp-form-transport"
            disabled={busy}
            value={form.transport}
            onChange={(e) => {
              const value: McpRegistryTransport =
                e.target.value === 'streamable_http' ? 'streamable_http' : 'stdio';
              setForm((prev) => ({ ...prev, transport: value }));
            }}
            className={TW_INPUT}
          >
            <option value="stdio">{t('mcpCatalog.transportStdio')}</option>
            <option value="streamable_http">{t('mcpCatalog.transportHttp')}</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className={TW_FIELD_LABEL}>{t('mcpCatalog.accessClass')}</span>
          <select
            data-testid="mcp-form-access-class"
            disabled={busy}
            value={form.accessClass}
            onChange={(e) => {
              const value: McpAccessClass =
                e.target.value === 'write_capable' ? 'write_capable' : 'read_only';
              setForm((prev) => ({ ...prev, accessClass: value }));
            }}
            className={TW_INPUT}
          >
            <option value="read_only">{t('mcpCatalog.accessReadOnly')}</option>
            <option value="write_capable">{t('mcpCatalog.accessWriteCapable')}</option>
          </select>
        </label>

        <div className="space-y-1.5 sm:col-span-2">
          <span className={TW_FIELD_LABEL}>{t('mcpCatalog.scopeLabel')}</span>
          <div
            role="radiogroup"
            aria-label={t('mcpCatalog.scopeLabel')}
            className="grid grid-cols-1 gap-2 sm:grid-cols-2"
          >
            <button
              type="button"
              role="radio"
              aria-checked={form.scope === 'global'}
              data-testid="mcp-form-scope-global"
              disabled={busy}
              onClick={() => {
                setForm((prev) => ({ ...prev, scope: 'global', workspaceIds: [] }));
              }}
              className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING} ${
                form.scope === 'global'
                  ? 'border-[var(--foreground)] bg-[var(--secondary)] font-semibold text-[var(--foreground)]'
                  : 'border-[var(--card-border)] bg-[var(--background)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              <span>{t('mcpCatalog.scopeGlobalTitle')}</span>
              {form.scope === 'global' ? <CheckIcon className="size-3.5 shrink-0" /> : null}
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={form.scope === 'workspace'}
              data-testid="mcp-form-scope-workspace"
              disabled={busy}
              onClick={() => {
                setForm((prev) => ({ ...prev, scope: 'workspace' }));
              }}
              className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING} ${
                form.scope === 'workspace'
                  ? 'border-[var(--foreground)] bg-[var(--secondary)] font-semibold text-[var(--foreground)]'
                  : 'border-[var(--card-border)] bg-[var(--background)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              <span>{t('mcpCatalog.scopeWorkspaceTitle')}</span>
              {form.scope === 'workspace' ? <CheckIcon className="size-3.5 shrink-0" /> : null}
            </button>
          </div>
        </div>

        {form.scope === 'workspace' ? (
          <div className="space-y-1.5 sm:col-span-2" data-testid="mcp-form-workspace-targets">
            <span className={TW_FIELD_LABEL}>{t('mcpCatalog.workspaceTargetsLabel')}</span>
            {workspaceOptions.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {workspaceOptions.map((ws) => {
                  const selected = form.workspaceIds.some(
                    (id) => id.toLowerCase() === ws.workspaceId.toLowerCase(),
                  );
                  return (
                    <button
                      key={ws.workspaceId}
                      type="button"
                      aria-pressed={selected}
                      data-testid={`mcp-form-workspace-pill-${ws.workspaceId}`}
                      disabled={busy}
                      onClick={() => {
                        setForm((prev) => ({
                          ...prev,
                          workspaceIds: toggleWorkspaceSelection(prev.workspaceIds, ws.workspaceId),
                        }));
                      }}
                      className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-left text-xs transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING} ${
                        selected
                          ? 'border-[var(--link)] bg-[var(--link-soft)] font-semibold text-[var(--link)]'
                          : 'border-[var(--card-border)] bg-[var(--background)] text-[var(--foreground)] hover:bg-[var(--secondary)]'
                      }`}
                    >
                      <FolderClosedIcon className="size-3.5 shrink-0" />
                      <span>{ws.displayName}</span>
                      {ws.hostPath.length > 0 ? (
                        <span className="max-w-48 truncate font-mono text-[11px] text-[var(--muted-foreground)]">
                          {ws.hostPath}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-1">
                <input
                  type="text"
                  data-testid="mcp-form-workspace-ids-input"
                  disabled={busy}
                  value={form.workspaceIds.join(', ')}
                  placeholder={t('mcpCatalog.workspaceIdsFallbackPlaceholder')}
                  onChange={(e) => {
                    const parsed = e.target.value
                      .split(',')
                      .map((item) => item.trim())
                      .filter((item) => item.length > 0);
                    setForm((prev) => ({ ...prev, workspaceIds: parsed }));
                  }}
                  className={TW_INPUT}
                />
                <p className="text-[11px] text-[var(--muted-foreground)]">
                  {t('mcpCatalog.workspaceIdsFallbackHint')}
                </p>
              </div>
            )}
          </div>
        ) : null}

        {form.transport === 'stdio' ? (
          <>
            <label className="space-y-1">
              <span className={TW_FIELD_LABEL}>{t('mcpCatalog.command')}</span>
              <input
                type="text"
                data-testid="mcp-form-command"
                disabled={busy}
                value={form.command}
                placeholder="npx"
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, command: e.target.value }));
                }}
                className={TW_INPUT}
              />
            </label>
            <label className="space-y-1">
              <span className={TW_FIELD_LABEL}>{t('mcpCatalog.args')}</span>
              <input
                type="text"
                data-testid="mcp-form-args"
                disabled={busy}
                value={form.argsText}
                placeholder="-y, @modelcontextprotocol/server-filesystem"
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, argsText: e.target.value }));
                }}
                className={TW_INPUT}
              />
            </label>
          </>
        ) : (
          <label className="space-y-1 sm:col-span-2">
            <span className={TW_FIELD_LABEL}>{t('mcpCatalog.url')}</span>
            <input
              type="url"
              data-testid="mcp-form-url"
              disabled={busy}
              value={form.url}
              placeholder="https://mcp.example.com/mcp"
              onChange={(e) => {
                setForm((prev) => ({ ...prev, url: e.target.value }));
              }}
              className={TW_INPUT}
            />
          </label>
        )}

        <label className="space-y-1 sm:col-span-2">
          <span className={TW_FIELD_LABEL}>{t('mcpCatalog.envKeys')}</span>
          <input
            type="text"
            data-testid="mcp-form-env-keys"
            disabled={busy}
            value={form.envKeysText}
            placeholder={t('mcpCatalog.envKeysHint')}
            onChange={(e) => {
              setForm((prev) => ({ ...prev, envKeysText: e.target.value }));
            }}
            className={TW_INPUT}
          />
        </label>

        <label className="space-y-1 sm:col-span-2">
          <span className={TW_FIELD_LABEL}>{t('mcpCatalog.description')}</span>
          <input
            type="text"
            data-testid="mcp-form-description"
            disabled={busy}
            value={form.description}
            onChange={(e) => {
              setForm((prev) => ({ ...prev, description: e.target.value }));
            }}
            className={TW_INPUT}
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--foreground)]">
          <input
            type="checkbox"
            data-testid="mcp-form-enabled"
            checked={form.enabled}
            disabled={busy}
            onChange={(e) => {
              setForm((prev) => ({ ...prev, enabled: e.target.checked }));
            }}
            className="accent-[var(--foreground)]"
          />
          <span>{t('mcpCatalog.enabled')}</span>
        </label>

        <div className="flex items-center gap-2">
          {editingId !== null ? (
            <button
              type="button"
              disabled={busy}
              onClick={onCancelEdit}
              className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} cursor-pointer`}
            >
              {t('mcpCatalog.cancelEdit')}
            </button>
          ) : null}
          <button
            type="button"
            data-testid="mcp-form-submit-btn"
            disabled={busy || !canSave}
            onClick={onSave}
            className={`${TW_BTN_PRIMARY} ${TW_FOCUS_RING} cursor-pointer`}
          >
            <PlusIcon className="size-3.5 shrink-0" />
            <span>
              {busy
                ? t('mcpCatalog.saving')
                : editingId !== null
                  ? t('mcpCatalog.update')
                  : t('mcpCatalog.save')}
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}
