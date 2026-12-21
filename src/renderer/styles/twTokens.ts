/**
 * Canonical Tailwind CSS v4 class presets enforcing `.agents/TAILWIND_CONVENTIONS.md`.
 *
 * Constrains border radius (5 levels), typography scale (4 levels), 4px spacing grid,
 * and semantic CSS custom properties so Tailwind utilities remain disciplined across views.
 */

/** Backdrop overlay for modal dialogs (`전체 액세스를 켤까요?`, `새 조직 팀 결성`, etc.). */
export const TW_MODAL_BACKDROP =
  'fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/25 backdrop-blur-[1px]';

/** Codex-benchmarked 24px (`rounded-3xl`) dialog card surface. */
export const TW_MODAL_SURFACE =
  'w-full max-w-[500px] p-6 rounded-3xl border border-[var(--border)] bg-[var(--card)] shadow-[var(--shadow-modal)] space-y-4 text-left';

/** Grouped inner container inside Codex dialogs (`rounded-2xl bg-[var(--modal-group-bg)]`). */
export const TW_MODAL_GROUP_LIST =
  'rounded-2xl bg-[var(--modal-group-bg)] px-4 py-1 divide-y divide-[var(--card-border)]';

/** Codex pill cancel button (`취소`). */
export const TW_BTN_CANCEL_PILL =
  'inline-flex items-center justify-center px-5 py-2 rounded-full bg-[var(--secondary)] hover:bg-[var(--secondary-hover)] text-xs font-semibold text-[var(--foreground)] transition-colors duration-150 cursor-pointer';

/** Codex soft danger confirmation pill button (`[!] 확인`). */
export const TW_BTN_DANGER_CONFIRM_PILL =
  'inline-flex items-center justify-center gap-1.5 px-5 py-2 rounded-full bg-[var(--danger-pill-bg)] hover:bg-[var(--danger-pill-bg-hover)] text-xs font-semibold text-[var(--danger-pill-fg)] transition-colors duration-150 cursor-pointer';

/** Standard card surface (`rounded-2xl`). */
export const TW_CARD =
  'rounded-2xl border border-[var(--card-border)] bg-[var(--card)]';

/** Subtle inner sidebar/panel card (`rounded-xl`). */
export const TW_SUB_CARD =
  'rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)]';

/** Primary solid action pill button. */
export const TW_BTN_PRIMARY =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--foreground)] text-[var(--background)] text-xs font-medium hover:opacity-90 disabled:opacity-45 transition-opacity duration-150';

/** Secondary bordered action pill button. */
export const TW_BTN_SECONDARY =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] disabled:opacity-45 transition-colors duration-150';

/** Destructive outline action pill button (`Abort run`, `Mark failed & reset`). */
export const TW_BTN_DESTRUCTIVE_PILL =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--error)]/40 bg-[var(--card)] hover:bg-[var(--error)]/10 text-xs font-medium text-[var(--error)] disabled:opacity-45 transition-colors duration-150';

/** Standard form input control (`rounded-xl`). */
export const TW_INPUT =
  'w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none';

/** Compact 36px form control (Control radius `rounded-xl`) that lines up with seat model pickers inside cards. */
export const TW_INPUT_COMPACT =
  'h-9 w-full px-3 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:border-[var(--link)] focus:outline-none disabled:opacity-60';

/** Small field caption shown above a form control. */
export const TW_FIELD_LABEL = 'block text-[11px] font-medium text-[var(--muted-foreground)]';

/** Shared accessible keyboard focus ring across buttons, cards, and navigation rows. */
export const TW_FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--foreground)]';
