import type { TFunction } from 'i18next';
import type { DiscussionOpener } from '../../api/types';
import { ROLE_LABEL_KEYS, ROLE_TO_BUCKET } from '../executions/workbenchRoles';

export function formatDiscussionOpener(t: TFunction, openedBy: DiscussionOpener): string {
  return openedBy.kind === 'operator'
    ? t('discussionArena.opener.operator')
    : t('discussionArena.opener.member', {
        name: openedBy.rosterName,
        role: t(ROLE_LABEL_KEYS[ROLE_TO_BUCKET[openedBy.roleKind]]),
      });
}
