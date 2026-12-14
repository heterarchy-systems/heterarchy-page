import { useCallback, useEffect, useState, type Dispatch, type ReactElement, type SetStateAction } from 'react';
import { useTranslation } from 'react-i18next';
import type { GatewayClient } from '../../api/gatewayClient';
import type {
  ConsoleMcpRegistryResponse,
  ConsoleMcpServerItem,
  McpAccessClass,
  McpRegistryTransport,
  McpRoleScopeTarget,
  ResolveMcpRoleMountResponse,
} from '../../api/types';
import {
  TW_BTN_PRIMARY,
  TW_BTN_SECONDARY,
  TW_CARD,
  TW_FIELD_LABEL,
  TW_INPUT,
} from '../../styles/twTokens';
import {
  EditPencilIcon,
  PlusIcon,
  RefreshIcon,
  ShieldIcon,
  TrashIcon,
} from '../icons/MonolineIcons';
import type { GatewayHealthTone } from '../rail/LeftIconRail';
import {
  EMPTY_MCP_FORM,
  MCP_ROLE_SCOPE_OPTIONS,
  validateMcpFormDraft,
  type McpCatalogFormState,
} from './mcpCatalogValidation';

export type McpCatalogClient = Partial<
  Pick<
    GatewayClient,
    'listMcpRegistry' | 'upsertMcpRegistryServer' | 'deleteMcpRegistryServer' | 'resolveMcpRoleMount'
  >
>;

export interface McpCatalogSettingsCardProps {
  readonly active?: boolean | undefined;
  readonly client?: McpCatalogClient | undefined;
  readonly gatewayHealth: GatewayHealthTone;
}

function serverToForm(server: ConsoleMcpServerItem): McpCatalogFormState {
  return {
    serverId: server.serverId,
    displayName: server.displayName,
    transport: server.transport,
    command: server.command ?? '',
    argsText: server.args.join(', '),
    url: server.url ?? '',
    envKeysText: server.envKeys.join(', '),
    accessClass: server.accessClass,
    enabled: server.enabled,
    description: server.description,
  };
}

function McpServerRow({
  server,
  busy,
  onToggleEnabled,
  onEdit,
  onDelete,
}: {
  readonly server: ConsoleMcpServerItem;
  readonly busy: boolean;
  readonly onToggleEnabled: (server: ConsoleMcpServerItem) => void;
  readonly onEdit: (server: ConsoleMcpServerItem) => void;
  readonly onDelete: (serverId: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const isReadOnly = server.accessClass === 'read_only';
  return (
    <div
      data-testid={`mcp-catalog-row-${server.serverId}`}
      className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[var(--card-border)] bg-[var(--background)] p-3 text-xs"
    >
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono font-semibold text-[var(--foreground)]">
            {server.displayName}
          </span>
          <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
            {server.serverId}
          </span>
          <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--foreground)]">
            {server.transport}
          </span>
          <span
            data-testid={`mcp-access-badge-${server.serverId}`}
            className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold ${
              isReadOnly
                ? 'bg-[var(--success-soft)] text-[var(--success)]'
                : 'bg-[var(--warning-soft)] text-[var(--warning)]'
            }`}
          >
            {server.accessClass}
          </span>
          {!server.enabled ? (
            <span className="rounded-full bg-[var(--secondary)] px-2 py-0.5 text-[11px] text-[var(--muted-foreground)]">
              disabled
            </span>
          ) : null}
        </div>
        <p className="truncate font-mono text-[11px] text-[var(--muted-foreground)]">
          {server.transport === 'stdio'
            ? `${server.command ?? ''} ${server.args.join(' ')}`.trim()
            : server.url ?? ''}
        </p>
        {server.envKeys.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1">
            {server.envKeys.map((key) => (
              <span
                key={key}
                className="rounded-lg border border-[var(--card-border)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]"
              >
                {key}
              </span>
            ))}
          </div>
        ) : null}
        {server.description.length > 0 ? (
          <p className="text-[11px] text-[var(--muted-foreground)]">{server.description}</p>
        ) : null}
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        <button
          type="button"
          data-testid={`mcp-toggle-btn-${server.serverId}`}
          disabled={busy}
          onClick={() => {
            onToggleEnabled(server);
          }}
          className={`${TW_BTN_SECONDARY} cursor-pointer`}
        >
          {t(server.enabled ? 'mcpCatalog.toggleOn' : 'mcpCatalog.toggleOff')}
        </button>
        <button
          type="button"
          data-testid={`mcp-edit-btn-${server.serverId}`}
          disabled={busy}
          onClick={() => {
            onEdit(server);
          }}
          className={`${TW_BTN_SECONDARY} cursor-pointer`}
        >
          <EditPencilIcon className="size-3 shrink-0" />
          <span>{t('mcpCatalog.edit')}</span>
        </button>
        <button
          type="button"
          data-testid={`mcp-delete-btn-${server.serverId}`}
          disabled={busy}
          onClick={() => {
            onDelete(server.serverId);
          }}
          className={`${TW_BTN_SECONDARY} cursor-pointer text-[var(--error)]`}
        >
          <TrashIcon className="size-3 shrink-0" />
          <span>{t('mcpCatalog.delete')}</span>
        </button>
      </div>
    </div>
  );
}

export function McpCatalogSettingsCard({
  active = true,
  client,
  gatewayHealth,
}: McpCatalogSettingsCardProps): ReactElement | null {
  const { t } = useTranslation();
  const [registry, setRegistry] = useState<ConsoleMcpRegistryResponse | null>(null);
  const [form, setForm] = useState<McpCatalogFormState>(EMPTY_MCP_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [previewRole, setPreviewRole] = useState<McpRoleScopeTarget>('RESEARCHER');
  const [mountPreview, setMountPreview] = useState<ResolveMcpRoleMountResponse | null>(null);

  const refreshRegistry = useCallback(async (signal?: AbortSignal): Promise<void> => {
    const fetchList = client?.listMcpRegistry;
    if (gatewayHealth !== 'online' || fetchList === undefined) return;
    try {
      const next = await fetchList.call(client, signal);
      if (!signal?.aborted) {
        setRegistry(next);
        setErrorText(null);
      }
    } catch (error: unknown) {
      if (!signal?.aborted) {
        setErrorText(error instanceof Error ? error.message : t('errors.unknownGateway'));
      }
    }
  }, [client, gatewayHealth, t]);

  useEffect(() => {
    const fetchList = client?.listMcpRegistry;
    if (!active || gatewayHealth !== 'online' || fetchList === undefined) {
      return undefined;
    }
    const controller = new AbortController();
    void fetchList
      .call(client, controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) {
          setRegistry(next);
          setErrorText(null);
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setErrorText(error instanceof Error ? error.message : t('errors.unknownGateway'));
        }
      });
    return () => {
      controller.abort();
    };
  }, [active, client, gatewayHealth, t]);

  const runMcpAction = async (action: () => Promise<void>): Promise<void> => {
    setBusy(true);
    setErrorText(null);
    try {
      await action();
    } catch (error: unknown) {
      setErrorText(error instanceof Error ? error.message : t('errors.unknownGateway'));
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async (): Promise<void> => {
    const upsert = client?.upsertMcpRegistryServer;
    if (upsert === undefined || gatewayHealth !== 'online') return;
    const validated = validateMcpFormDraft(form, t);
    if (!validated.ok) {
      setErrorText(validated.error);
      return;
    }
    await runMcpAction(async () => {
      const updated = await upsert.call(client, validated.request);
      setRegistry(updated);
      setForm(EMPTY_MCP_FORM);
      setEditingId(null);
    });
  };

  const handleToggleEnabled = async (server: ConsoleMcpServerItem): Promise<void> => {
    const upsert = client?.upsertMcpRegistryServer;
    if (upsert === undefined || gatewayHealth !== 'online') return;
    await runMcpAction(async () => {
      const updated = await upsert.call(client, {
        serverId: server.serverId,
        displayName: server.displayName,
        transport: server.transport,
        command: server.command,
        args: server.args,
        url: server.url,
        envKeys: server.envKeys,
        accessClass: server.accessClass,
        enabled: !server.enabled,
        description: server.description,
      });
      setRegistry(updated);
    });
  };

  const handleDelete = async (serverId: string): Promise<void> => {
    const del = client?.deleteMcpRegistryServer;
    if (del === undefined || gatewayHealth !== 'online') return;
    await runMcpAction(async () => {
      const updated = await del.call(client, serverId);
      setRegistry(updated);
      if (editingId === serverId) {
        setEditingId(null);
        setForm(EMPTY_MCP_FORM);
      }
    });
  };

  const handlePreviewRoleMount = async (): Promise<void> => {
    const resolveMount = client?.resolveMcpRoleMount;
    if (resolveMount === undefined || gatewayHealth !== 'online') return;
    await runMcpAction(async () => {
      const resolved = await resolveMount.call(client, { role: previewRole });
      setMountPreview(resolved);
    });
  };

  if (!active) {
    return null;
  }

  return (
    <div data-testid="mcp-catalog-settings-card" className="space-y-5 text-xs">
      <section className={`${TW_CARD} space-y-4 p-5`}>
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-[var(--foreground)]">
                {t('mcpCatalog.title')}
              </h3>
              {registry !== null ? (
                <span className="rounded-full bg-[var(--secondary)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
                  {t('mcpCatalog.profileHash', { hash: registry.catalogProfileHash.slice(0, 12) })}
                </span>
              ) : null}
            </div>
            <p className="text-[11px] text-[var(--muted-foreground)]">{t('mcpCatalog.subtitle')}</p>
            <p className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--sidebar)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--foreground)]">
              <ShieldIcon className="size-3.5 shrink-0 text-[var(--link)]" />
              <span>{t('mcpCatalog.policyNote')}</span>
            </p>
          </div>
          <button
            type="button"
            data-testid="mcp-catalog-refresh-btn"
            disabled={gatewayHealth !== 'online' || busy}
            onClick={() => {
              void refreshRegistry();
            }}
            className={`${TW_BTN_SECONDARY} shrink-0 cursor-pointer`}
          >
            <RefreshIcon className="size-3.5" />
            <span>{t('mcpCatalog.refresh')}</span>
          </button>
        </header>

        {errorText !== null ? (
          <p data-testid="mcp-catalog-error" role="alert" className="text-xs text-[var(--error)]">
            {errorText}
          </p>
        ) : null}

        {registry === null || registry.servers.length === 0 ? (
          <p data-testid="mcp-catalog-empty" className="py-2 text-xs text-[var(--muted-foreground)]">
            {t('mcpCatalog.empty')}
          </p>
        ) : (
          <div className="space-y-2">
            {registry.servers.map((server) => (
              <McpServerRow
                key={server.serverId}
                server={server}
                busy={busy}
                onToggleEnabled={(s) => {
                  void handleToggleEnabled(s);
                }}
                onEdit={(s) => {
                  setEditingId(s.serverId);
                  setForm(serverToForm(s));
                  setErrorText(null);
                }}
                onDelete={(id) => {
                  void handleDelete(id);
                }}
              />
            ))}
          </div>
        )}
      </section>

      <McpServerFormSection
        form={form}
        setForm={setForm}
        editingId={editingId}
        busy={busy}
        canSave={gatewayHealth === 'online' && client?.upsertMcpRegistryServer !== undefined}
        onCancelEdit={() => {
          setEditingId(null);
          setForm(EMPTY_MCP_FORM);
        }}
        onSave={() => {
          void handleSave();
        }}
      />

      {client?.resolveMcpRoleMount !== undefined ? (
        <McpRoleMountPreviewSection
          previewRole={previewRole}
          mountPreview={mountPreview}
          busy={busy}
          online={gatewayHealth === 'online'}
          onSelectRole={setPreviewRole}
          onRunPreview={() => {
            void handlePreviewRoleMount();
          }}
        />
      ) : null}
    </div>
  );
}

function McpServerFormSection({
  form,
  setForm,
  editingId,
  busy,
  canSave,
  onCancelEdit,
  onSave,
}: {
  readonly form: McpCatalogFormState;
  readonly setForm: Dispatch<SetStateAction<McpCatalogFormState>>;
  readonly editingId: string | null;
  readonly busy: boolean;
  readonly canSave: boolean;
  readonly onCancelEdit: () => void;
  readonly onSave: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <section className={`${TW_CARD} space-y-3 p-5`}>
      <h4 className="text-xs font-semibold text-[var(--foreground)]">
        {editingId !== null
          ? t('mcpCatalog.editHeading', { id: editingId })
          : t('mcpCatalog.addHeading')}
      </h4>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="space-y-1">
          <span className={TW_FIELD_LABEL}>
            {t('mcpCatalog.serverId')}
          </span>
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
          <span className={TW_FIELD_LABEL}>
            {t('mcpCatalog.displayName')}
          </span>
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
          <span className={TW_FIELD_LABEL}>
            {t('mcpCatalog.transport')}
          </span>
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
          <span className={TW_FIELD_LABEL}>
            {t('mcpCatalog.accessClass')}
          </span>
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

        {form.transport === 'stdio' ? (
          <>
            <label className="space-y-1">
              <span className={TW_FIELD_LABEL}>
                {t('mcpCatalog.command')}
              </span>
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
              <span className={TW_FIELD_LABEL}>
                {t('mcpCatalog.args')}
              </span>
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
            <span className={TW_FIELD_LABEL}>
              {t('mcpCatalog.url')}
            </span>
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
          <span className={TW_FIELD_LABEL}>
            {t('mcpCatalog.envKeys')}
          </span>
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
          <span className={TW_FIELD_LABEL}>
            {t('mcpCatalog.description')}
          </span>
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
              className={`${TW_BTN_SECONDARY} cursor-pointer`}
            >
              {t('mcpCatalog.cancelEdit')}
            </button>
          ) : null}
          <button
            type="button"
            data-testid="mcp-form-submit-btn"
            disabled={busy || !canSave}
            onClick={onSave}
            className={`${TW_BTN_PRIMARY} cursor-pointer`}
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

function McpRoleMountPreviewSection({
  previewRole,
  mountPreview,
  busy,
  online,
  onSelectRole,
  onRunPreview,
}: {
  readonly previewRole: McpRoleScopeTarget;
  readonly mountPreview: ResolveMcpRoleMountResponse | null;
  readonly busy: boolean;
  readonly online: boolean;
  readonly onSelectRole: (role: McpRoleScopeTarget) => void;
  readonly onRunPreview: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <section className={`${TW_CARD} space-y-2.5 p-4`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-[var(--foreground)]">
          {t('mcpCatalog.rolePreviewTitle')}
        </span>
        <div className="flex items-center gap-2">
          <select
            data-testid="mcp-role-preview-select"
            value={previewRole}
            onChange={(e) => {
              const matched = MCP_ROLE_SCOPE_OPTIONS.find((r) => r === e.target.value);
              if (matched !== undefined) onSelectRole(matched);
            }}
            className={TW_INPUT}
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
            className={`${TW_BTN_SECONDARY} cursor-pointer`}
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
            {mountPreview.role} ·{' '}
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
          <p className="text-[var(--muted-foreground)]">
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
