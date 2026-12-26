import type { Dispatch, ReactElement, SetStateAction } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type {
  ConsoleProjectItem,
  McpAccessClass,
  McpCliEngineTarget,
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
import { FolderClosedIcon, PlusIcon, ShieldIcon } from '../icons/MonolineIcons';
import { McpCliTargetSelector } from './McpCliSyncPills';
import { McpPinnedToolsEditor } from './McpPinnedToolsEditor';
import { McpQuickPasteBox } from './McpQuickPasteBox';
import { resolveActiveScopeLabel, resolveWorkspaceNames, type McpCatalogScopeMode } from './mcpCatalogDataOps';
import type { McpCatalogFormState } from './mcpCatalogValidation';
import type { ParsedQuickMcpDraft } from './mcpQuickPasteParser';

export interface McpServerFormSectionProps {
  readonly scopeMode: McpCatalogScopeMode;
  readonly form: McpCatalogFormState;
  readonly setForm: Dispatch<SetStateAction<McpCatalogFormState>>;
  readonly editingId: string | null;
  readonly projects: readonly ConsoleProjectItem[];
  readonly activeWorkspaceId?: string | null | undefined;
  readonly activeProjectName?: string | null | undefined;
  readonly activeHostPath?: string | null | undefined;
  readonly busy: boolean;
  readonly canSave: boolean;
  readonly pinnedToolsReviewRequired: boolean;
  readonly selectedFormClis?: readonly McpCliEngineTarget[] | undefined;
  readonly onChangeFormClis?: ((next: readonly McpCliEngineTarget[]) => void) | undefined;
  readonly onQuickConnect?:
    | ((
        drafts: readonly ParsedQuickMcpDraft[],
        accessClass: McpAccessClass,
        targetClis: readonly McpCliEngineTarget[],
      ) => Promise<boolean>)
    | undefined;
  readonly onSyncPins?: ((serverId: string) => void) | undefined;
  readonly onCancelEdit: () => void;
  readonly onSave: () => void;
}

function resolveFormHeading(
  scopeMode: McpCatalogScopeMode,
  editingId: string | null,
  activeName: string,
  t: TFunction,
): string {
  if (scopeMode === 'global') {
    return editingId !== null
      ? t('mcpCatalog.editGlobalHeading', { id: editingId })
      : t('mcpCatalog.addGlobalHeading');
  }
  return editingId !== null
    ? t('mcpCatalog.editProjectHeading', { name: activeName, id: editingId })
    : t('mcpCatalog.addProjectHeading', { name: activeName });
}

function applyQuickDraftToForm(
  prev: McpCatalogFormState,
  draft: ParsedQuickMcpDraft,
  accessClass: McpAccessClass,
): McpCatalogFormState {
  return {
    ...prev,
    serverId: draft.serverId,
    displayName: draft.displayName,
    transport: draft.transport,
    command: draft.command ?? '',
    argsText: draft.args.join(', '),
    url: draft.url ?? '',
    envKeysText: draft.envKeys.join(', '),
    accessClass,
    description: draft.description,
    reviewedPinsForTarget: false,
  };
}

function McpFormFooterActions({
  form,
  setForm,
  editingId,
  busy,
  canSave,
  selectedFormClis,
  onChangeFormClis,
  onCancelEdit,
  onSave,
}: {
  readonly form: McpCatalogFormState;
  readonly setForm: Dispatch<SetStateAction<McpCatalogFormState>>;
  readonly editingId: string | null;
  readonly busy: boolean;
  readonly canSave: boolean;
  readonly selectedFormClis?: readonly McpCliEngineTarget[] | undefined;
  readonly onChangeFormClis?: ((next: readonly McpCliEngineTarget[]) => void) | undefined;
  readonly onCancelEdit: () => void;
  readonly onSave: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const submitLabel = busy
    ? t('mcpCatalog.saving')
    : editingId !== null
      ? t('mcpCatalog.update')
      : t('mcpCatalog.save');

  return (
    <>
      {editingId === null && selectedFormClis !== undefined && onChangeFormClis !== undefined ? (
        <div className="pt-1">
          <McpCliTargetSelector
            selectedClis={selectedFormClis}
            onChange={onChangeFormClis}
            label={t('mcpCatalog.formConnectClisLabel')}
            disabled={busy || !canSave}
            testIdPrefix="mcp-form-cli-target"
          />
        </div>
      ) : null}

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
            <span>{submitLabel}</span>
          </button>
        </div>
      </div>
    </>
  );
}

export function McpServerFormSection({
  scopeMode,
  form,
  setForm,
  editingId,
  projects,
  activeWorkspaceId,
  activeProjectName,
  activeHostPath,
  busy,
  canSave,
  pinnedToolsReviewRequired,
  selectedFormClis,
  onChangeFormClis,
  onQuickConnect,
  onSyncPins,
  onCancelEdit,
  onSave,
}: McpServerFormSectionProps): ReactElement {
  const { t } = useTranslation();
  const activeName = resolveActiveScopeLabel(
    projects,
    activeWorkspaceId,
    activeProjectName,
    t('mcpCatalog.currentFolderFallback'),
  );
  const trimmedHostPath = activeHostPath?.trim() ?? '';
  const heading = resolveFormHeading(scopeMode, editingId, activeName, t);
  const remainingWorkspaceNames = resolveWorkspaceNames(
    form.workspaceIds,
    projects,
    activeWorkspaceId,
    activeProjectName,
  );
  const httpsPinsUnsupported =
    form.transport === 'streamable_http' && form.url.trim().toLowerCase().startsWith('https://');

  return (
    <section className={`${TW_CARD} space-y-3 p-5`}>
      <div className="space-y-1.5">
        <h4 className="text-xs font-semibold text-[var(--foreground)]">{heading}</h4>
        <div
          data-testid="mcp-form-static-scope"
          className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-3 py-2 text-[11px] text-[var(--foreground)]"
        >
          {scopeMode === 'project' ? (
            <FolderClosedIcon className="size-3.5 shrink-0 text-[var(--link)]" />
          ) : (
            <ShieldIcon className="size-3.5 shrink-0 text-[var(--foreground)]" />
          )}
          <span className="font-medium">
            {form.pendingUnbind
              ? t('mcpCatalog.pinnedToolsAfterUnbind', { names: remainingWorkspaceNames })
              : scopeMode === 'global'
                ? t('mcpCatalog.formScopeGlobalStatic')
                : t('mcpCatalog.formScopeProjectStatic', { name: activeName })}
          </span>
          {scopeMode === 'project' && !form.pendingUnbind && trimmedHostPath.length > 0 ? (
            <span className="truncate font-mono text-[var(--muted-foreground)]">
              {trimmedHostPath}
            </span>
          ) : null}
        </div>
      </div>

      {editingId === null && onQuickConnect !== undefined ? (
        <McpQuickPasteBox
          defaultTargetClis={selectedFormClis}
          busy={busy}
          disabled={!canSave}
          onQuickConnect={onQuickConnect}
          onFillForm={(draft, accessClass, targetClis) => {
            setForm((prev) => applyQuickDraftToForm(prev, draft, accessClass));
            onChangeFormClis?.(targetClis);
          }}
        />
      ) : null}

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
              setForm((prev) => ({ ...prev, transport: value, reviewedPinsForTarget: false }));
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
              setForm((prev) => ({ ...prev, accessClass: value, reviewedPinsForTarget: false }));
            }}
            className={TW_INPUT}
          >
            <option value="read_only">{t('mcpCatalog.accessReadOnly')}</option>
            <option value="write_capable">{t('mcpCatalog.accessWriteCapable')}</option>
          </select>
        </label>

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
                  setForm((prev) => ({ ...prev, command: e.target.value, reviewedPinsForTarget: false }));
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
                  setForm((prev) => ({ ...prev, argsText: e.target.value, reviewedPinsForTarget: false }));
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
                  setForm((prev) => ({ ...prev, url: e.target.value, reviewedPinsForTarget: false }));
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

        <McpPinnedToolsEditor
          form={form}
          setForm={setForm}
          busy={busy}
          reviewRequired={pinnedToolsReviewRequired}
          httpsUnsupported={httpsPinsUnsupported}
          onSyncPins={
            editingId !== null && onSyncPins !== undefined
              ? () => {
                  onSyncPins(editingId);
                }
              : undefined
          }
        />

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

      <McpFormFooterActions
        form={form}
        setForm={setForm}
        editingId={editingId}
        busy={busy}
        canSave={canSave}
        selectedFormClis={selectedFormClis}
        onChangeFormClis={onChangeFormClis}
        onCancelEdit={onCancelEdit}
        onSave={onSave}
      />
    </section>
  );
}
