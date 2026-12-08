export const SELECTED_ORGANIZATION_STORAGE_KEY = 'heterarchy:selected-organization:v1';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Last organization the user opened on the Organization screen; independent of the sidebar project. */
export function loadPersistedOrganizationId(): string | null {
  try {
    if (typeof window === 'undefined') {
      return null;
    }
    const raw = window.localStorage.getItem(SELECTED_ORGANIZATION_STORAGE_KEY);
    return raw !== null && UUID_PATTERN.test(raw) ? raw.toLowerCase() : null;
  } catch {
    return null;
  }
}

export function savePersistedOrganizationId(organizationId: string | null): void {
  try {
    if (typeof window === 'undefined') {
      return;
    }
    if (organizationId === null) {
      window.localStorage.removeItem(SELECTED_ORGANIZATION_STORAGE_KEY);
    } else {
      window.localStorage.setItem(SELECTED_ORGANIZATION_STORAGE_KEY, organizationId);
    }
  } catch {
    // Ignore storage quota or sandboxed localStorage errors.
  }
}
