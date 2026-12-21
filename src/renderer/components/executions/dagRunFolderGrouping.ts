import type { NativeOrganizationLedger } from '../../api/nativeOrganizationTypes';
import type { DagRun } from '../../api/types';

export interface OrganizationDagTeamInfo {
  readonly teamId: string;
  readonly teamName: string;
  readonly organizationId: string;
  readonly organizationName: string;
  readonly isCurrentOrganization: boolean;
  readonly isRetiredTeam: boolean;
}

export interface OrganizationDagMeta {
  readonly organizationId: string;
  readonly organizationName: string;
  readonly isCurrentOrganization: boolean;
}

export interface OrganizationDagDirectory {
  readonly currentOrganizationId: string | null;
  readonly organizationsById: ReadonlyMap<string, OrganizationDagMeta>;
  readonly teamsById: ReadonlyMap<string, OrganizationDagTeamInfo>;
}

export interface CleanedDagRunTitle {
  readonly title: string;
  readonly isCollab: boolean;
  readonly roundBadge: string | null;
}

export interface DagRunFolderGroup {
  readonly folderKey: string;
  readonly teamId: string | null;
  readonly teamName: string | null;
  readonly isSharedOrgFolder: boolean;
  readonly isRetiredTeam: boolean;
  readonly defaultExpanded: boolean;
  readonly activeCount: number;
  readonly hasReview: boolean;
  readonly latestUpdatedAtMs: number;
  readonly runs: readonly DagRun[];
}

export interface DagRunOrganizationSection {
  readonly sectionKey: string;
  readonly kind: 'organization' | 'standalone';
  readonly organizationId: string | null;
  readonly organizationName: string | null;
  readonly isCurrentOrganization: boolean;
  readonly defaultExpanded: boolean;
  readonly totalRuns: number;
  readonly activeCount: number;
  readonly latestUpdatedAtMs: number;
  readonly folders: readonly DagRunFolderGroup[];
}

const COLLAB_PREFIX_RE = /^\[collab\]\s*/i;
const TRAILING_ROUND_RE = /\s*\((R\d+)\)\s*$/i;
const TITLE_TEAM_TAIL_RE = /(?:—|-|:)\s*([가-힣A-Za-z0-9·\s]{2,24}팀)(?:\s*\(R\d+\))?\s*$/;
const TITLE_TEAM_HEAD_RE = /^(?:\[collab\]\s*)?(?:E2E\s*#[A-Za-z0-9]+:\s*)?([가-힣A-Za-z0-9·]{2,20}팀)(?:\s+|—|:)/i;

function indexLedgerIntoMaps(
  ledger: NativeOrganizationLedger,
  isCurrent: boolean,
  organizationsById: Map<string, OrganizationDagMeta>,
  teamsById: Map<string, OrganizationDagTeamInfo>,
): void {
  const orgId = ledger.organization.organizationId;
  const orgName = ledger.organization.displayName;
  organizationsById.set(orgId, {
    organizationId: orgId,
    organizationName: orgName,
    isCurrentOrganization: isCurrent,
  });
  for (const entry of ledger.teams) {
    teamsById.set(entry.team.teamId, {
      teamId: entry.team.teamId,
      teamName: entry.team.name,
      organizationId: orgId,
      organizationName: orgName,
      isCurrentOrganization: isCurrent,
      isRetiredTeam: entry.team.state === 'retired',
    });
  }
}

export function buildOrganizationDagDirectory(
  activeLedger: NativeOrganizationLedger | null | undefined,
  archivedLedgers: readonly NativeOrganizationLedger[] = [],
): OrganizationDagDirectory {
  const organizationsById = new Map<string, OrganizationDagMeta>();
  const teamsById = new Map<string, OrganizationDagTeamInfo>();
  const currentOrgId =
    activeLedger !== null &&
    activeLedger !== undefined &&
    activeLedger.organization.state === 'ACTIVE'
      ? activeLedger.organization.organizationId
      : null;

  if (activeLedger !== null && activeLedger !== undefined) {
    indexLedgerIntoMaps(activeLedger, currentOrgId !== null, organizationsById, teamsById);
  }
  for (const archived of archivedLedgers) {
    if (archived.organization.organizationId === currentOrgId) continue;
    indexLedgerIntoMaps(archived, false, organizationsById, teamsById);
  }

  return { currentOrganizationId: currentOrgId, organizationsById, teamsById };
}

export function isDagRunActiveOrReview(run: DagRun): boolean {
  return run.state !== 'SETTLED' && run.state !== 'ABORTED';
}

export function isDagRunReview(run: DagRun): boolean {
  return run.state === 'HUMAN_REVIEW' || run.state === 'CANDIDATE_READY';
}

export function cleanDagRunDisplayTitle(
  rawTitle: string,
  folderTeamName?: string | null,
): CleanedDagRunTitle {
  let text = rawTitle.trim();
  const isCollab = COLLAB_PREFIX_RE.test(text);
  if (isCollab) {
    text = text.replace(COLLAB_PREFIX_RE, '').trim();
  }
  let roundBadge: string | null = null;
  const roundMatch = TRAILING_ROUND_RE.exec(text);
  if (roundMatch?.[1] !== undefined) {
    roundBadge = roundMatch[1].toUpperCase();
    text = text.slice(0, roundMatch.index).trim();
  }
  const team = folderTeamName?.trim() ?? '';
  if (team.length > 0 && text.startsWith(team)) {
    const rest = text.slice(team.length).replace(/^(?:\s*[—:-]\s*|\s+)/, '').trim();
    if (rest.length >= 4) text = rest;
  }
  return { title: text.length > 0 ? text : rawTitle.trim(), isCollab, roundBadge };
}

function inferTeamNameFromRuns(runs: readonly DagRun[]): string | null {
  for (const run of runs) {
    const tail = TITLE_TEAM_TAIL_RE.exec(run.title);
    if (tail?.[1] !== undefined) return tail[1].trim();
    const head = TITLE_TEAM_HEAD_RE.exec(run.title);
    if (head?.[1] !== undefined) return head[1].trim();
  }
  return null;
}

function buildFolderGroup(params: {
  readonly folderKey: string;
  readonly teamId: string | null;
  readonly teamName: string | null;
  readonly isSharedOrgFolder: boolean;
  readonly isRetiredTeam: boolean;
  readonly defaultExpanded: boolean;
  readonly runs: readonly DagRun[];
}): DagRunFolderGroup {
  const sortedRuns = [...params.runs].sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  const activeCount = sortedRuns.filter(isDagRunActiveOrReview).length;
  const hasReview = sortedRuns.some(isDagRunReview);
  const latestUpdatedAtMs = sortedRuns[0]?.updatedAtMs ?? 0;
  return {
    folderKey: params.folderKey,
    teamId: params.teamId,
    teamName: params.teamName,
    isSharedOrgFolder: params.isSharedOrgFolder,
    isRetiredTeam: params.isRetiredTeam,
    defaultExpanded: params.defaultExpanded || activeCount > 0,
    activeCount,
    hasReview,
    latestUpdatedAtMs,
    runs: sortedRuns,
  };
}

const ORG_SHARED_KEY = '__org_shared__';
const UNKNOWN_ORG_PREFIX = 'unknown-org-';

interface PartitionedRuns {
  readonly standaloneRuns: readonly DagRun[];
  readonly orgBuckets: ReadonlyMap<string, ReadonlyMap<string, readonly DagRun[]>>;
}

function partitionRunsByOrgAndTeam(
  runs: readonly DagRun[],
  directory: OrganizationDagDirectory | undefined,
): PartitionedRuns {
  const standaloneRuns: DagRun[] = [];
  const orgBuckets = new Map<string, Map<string, DagRun[]>>();
  for (const run of runs) {
    const teamId = run.teamId ?? null;
    const orgId = run.organizationId ?? (teamId !== null ? directory?.teamsById.get(teamId)?.organizationId : undefined) ?? null;
    if (orgId === null && teamId === null) {
      standaloneRuns.push(run);
      continue;
    }
    const orgKey = orgId ?? `${UNKNOWN_ORG_PREFIX}${teamId ?? 'shared'}`;
    const teamKey = teamId ?? ORG_SHARED_KEY;
    const byTeam = orgBuckets.get(orgKey) ?? new Map<string, DagRun[]>();
    orgBuckets.set(orgKey, byTeam);
    const list = byTeam.get(teamKey);
    if (list !== undefined) list.push(run);
    else byTeam.set(teamKey, [run]);
  }
  return { standaloneRuns, orgBuckets };
}

function compareFolderGroups(a: DagRunFolderGroup, b: DagRunFolderGroup): number {
  const aActive = a.activeCount > 0;
  const bActive = b.activeCount > 0;
  if (aActive !== bActive) return aActive ? -1 : 1;
  if (a.isRetiredTeam !== b.isRetiredTeam) return a.isRetiredTeam ? 1 : -1;
  return b.latestUpdatedAtMs - a.latestUpdatedAtMs;
}

function buildFolderForTeamEntry(
  orgKey: string,
  teamKey: string,
  bucketRuns: readonly DagRun[],
  isCurrentOrg: boolean,
  directory: OrganizationDagDirectory | undefined,
): DagRunFolderGroup {
  const isShared = teamKey === ORG_SHARED_KEY;
  const teamInfo = isShared ? undefined : directory?.teamsById.get(teamKey);
  const teamName = isShared ? null : (teamInfo?.teamName ?? inferTeamNameFromRuns(bucketRuns));
  return buildFolderGroup({
    folderKey: `${orgKey}:${teamKey}`,
    teamId: isShared ? null : teamKey,
    teamName,
    isSharedOrgFolder: isShared,
    isRetiredTeam: teamInfo?.isRetiredTeam ?? false,
    defaultExpanded: isCurrentOrg,
    runs: bucketRuns,
  });
}

function buildOrganizationSection(
  orgKey: string,
  byTeam: ReadonlyMap<string, readonly DagRun[]>,
  directory: OrganizationDagDirectory | undefined,
): DagRunOrganizationSection {
  const orgMeta = directory?.organizationsById.get(orgKey);
  const isCurrent = orgMeta?.isCurrentOrganization ?? (orgKey === directory?.currentOrganizationId);
  const folders = Array.from(byTeam.entries(), ([teamKey, bucketRuns]) =>
    buildFolderForTeamEntry(orgKey, teamKey, bucketRuns, isCurrent, directory),
  ).sort(compareFolderGroups);

  const totalRuns = folders.reduce((sum, f) => sum + f.runs.length, 0);
  const activeCount = folders.reduce((sum, f) => sum + f.activeCount, 0);
  const latestUpdatedAtMs = folders.reduce((max, f) => Math.max(max, f.latestUpdatedAtMs), 0);
  return {
    sectionKey: `org:${orgKey}`,
    kind: 'organization',
    organizationId: orgKey.startsWith(UNKNOWN_ORG_PREFIX) ? null : orgKey,
    organizationName: orgMeta?.organizationName ?? null,
    isCurrentOrganization: isCurrent,
    defaultExpanded: isCurrent || activeCount > 0,
    totalRuns,
    activeCount,
    latestUpdatedAtMs,
    folders,
  };
}

function buildStandaloneSection(standaloneRuns: readonly DagRun[]): DagRunOrganizationSection {
  const folder = buildFolderGroup({
    folderKey: 'standalone:personal',
    teamId: null,
    teamName: null,
    isSharedOrgFolder: false,
    isRetiredTeam: false,
    defaultExpanded: true,
    runs: standaloneRuns,
  });
  return {
    sectionKey: 'standalone',
    kind: 'standalone',
    organizationId: null,
    organizationName: null,
    isCurrentOrganization: false,
    defaultExpanded: true,
    totalRuns: folder.runs.length,
    activeCount: folder.activeCount,
    latestUpdatedAtMs: folder.latestUpdatedAtMs,
    folders: [folder],
  };
}

export function groupDagRunsIntoFolders(
  runs: readonly DagRun[],
  directory?: OrganizationDagDirectory,
): readonly DagRunOrganizationSection[] {
  const { standaloneRuns, orgBuckets } = partitionRunsByOrgAndTeam(runs, directory);
  const allOrgSections = Array.from(orgBuckets.entries(), ([orgKey, byTeam]) =>
    buildOrganizationSection(orgKey, byTeam, directory),
  );
  const currentOrgSections = allOrgSections.filter((s) => s.isCurrentOrganization);
  const archivedOrgSections = allOrgSections
    .filter((s) => !s.isCurrentOrganization)
    .sort((a, b) => b.latestUpdatedAtMs - a.latestUpdatedAtMs);

  return [
    ...currentOrgSections,
    ...(standaloneRuns.length > 0 ? [buildStandaloneSection(standaloneRuns)] : []),
    ...archivedOrgSections,
  ];
}
