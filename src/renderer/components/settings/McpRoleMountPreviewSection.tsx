import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  ConsoleProjectItem,
  McpRoleScopeTarget,
  ResolveMcpRoleMountResponse,
} from '../../api/types';
import { TW_BTN_SECONDARY, TW_CARD, TW_FOCUS_RING, TW_INPUT } from '../../styles/twTokens';
import {
  buildWorkspaceOptions,
  MCP_ROLE_SCOPE_OPTIONS,
  resolveWorkspaceNames,
} from './mcpCatalogValidation';

export interface McpRoleMountPreviewSectionProps {
  readonly previewRole: McpRoleScopeTarget;
  readonly previewWorkspaceId: string;
  readonly projects: readonly ConsoleProjectItem[];
  readonly activeWorkspaceId?: string | null | undefined;
  readonly activeProjectName?: string | null | undefined;
  readonly mountPreview: ResolveMcpRoleMountResponse | null;
  readonly busy: boolean;
  readonly online: boolean;
  readonly onSelectRole: (role: McpRoleScopeTarget) => void;
  readonly onSelectWorkspaceId: (workspaceId: string) => void;
  readonly onRunPreview: () => void;
}

export function McpRoleMountPreviewSection({
  previewRole,
  previewWorkspaceId,
  projects,
  activeWorkspaceId,
  activeProjectName,
  mountPreview,
  busy,
  online,
  onSelectRole,
  onSelectWorkspaceId,
  onRunPreview,
}: McpRoleMountPreviewSectionProps): ReactElement {
  const { t } = useTranslation();
  const workspaceOptions = buildWorkspaceOptions(projects, activeWorkspaceId, activeProjectName);

  const previewWorkspaceLabel =
    mountPreview === null
      ? ''
      : mountPreview.workspaceId !== null
        ? resolveWorkspaceNames(
            [mountPreview.workspaceId],
            projects,
            activeWorkspaceId,
            activeProjectName,
          )
        : t('mcpCatalog.previewGlobalOnly');

  return (
    <section className={`${TW_CARD} space-y-2.5 p-4`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-[var(--foreground)]">
          {t('mcpCatalog.rolePreviewTitle')}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={t('mcpCatalog.previewWorkspaceAria')}
            data-testid="mcp-workspace-preview-select"
            value={previewWorkspaceId}
            onChange={(e) => {
              onSelectWorkspaceId(e.target.value);
            }}
            className={`${TW_INPUT} w-auto`}
          >
            <option value="">{t('mcpCatalog.previewGlobalOnly')}</option>
            {workspaceOptions.map((ws) => (
              <option key={ws.workspaceId} value={ws.workspaceId}>
                {ws.displayName}
              </option>
            ))}
          </select>

          <select
            aria-label={t('mcpCatalog.previewRoleAria')}
            data-testid="mcp-role-preview-select"
            value={previewRole}
            onChange={(e) => {
              const matched = MCP_ROLE_SCOPE_OPTIONS.find((r) => r === e.target.value);
              if (matched !== undefined) onSelectRole(matched);
            }}
            className={`${TW_INPUT} w-auto`}
          >
            {MCP_ROLE_SCOPE_OPTIONS.map((role) => (
              <option key={role} value={role}>
                {role}
              </option>
            ))}
          </select>

          <button
            type="button"
            data-testid="mcp-role-preview-btn"
            disabled={busy || !online}
            onClick={onRunPreview}
            className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} cursor-pointer`}
          >
            {t('mcpCatalog.rolePreviewRun')}
          </button>
        </div>
      </div>

      {mountPreview !== null ? (
        <div
          data-testid="mcp-role-preview-result"
          className="space-y-1 rounded-xl bg-[var(--sidebar)] px-3 py-2 text-[11px]"
        >
          <span className="font-mono font-semibold text-[var(--foreground)]">
            {mountPreview.role} · {previewWorkspaceLabel} ·{' '}
            {t(
              mountPreview.readOnlyEnforced
                ? 'mcpCatalog.rolePreviewReadOnly'
                : 'mcpCatalog.rolePreviewWritable',
            )}
          </span>
          <p className="text-[var(--muted-foreground)]">
            {t('mcpCatalog.rolePreviewMounted', {
              names:
                mountPreview.mountedServers.map((s) => s.serverId).join(', ') ||
                t('mcpCatalog.noneLabel'),
            })}
          </p>
          <p
            data-testid="mcp-role-preview-out-of-scope"
            className="text-[var(--muted-foreground)]"
          >
            {t('mcpCatalog.rolePreviewOutOfScope', {
              names:
                mountPreview.outOfScopeServerIds.join(', ') || t('mcpCatalog.noneLabel'),
            })}
          </p>
          <p
            data-testid="mcp-role-preview-excluded"
            className="text-[var(--muted-foreground)]"
          >
            {t('mcpCatalog.rolePreviewExcluded', {
              names:
                mountPreview.excludedServerIds.join(', ') || t('mcpCatalog.noneLabel'),
            })}
          </p>
        </div>
      ) : null}
    </section>
  );
}
