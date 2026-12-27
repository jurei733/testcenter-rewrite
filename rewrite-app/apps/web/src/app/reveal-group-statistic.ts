/** Keep a focused statistic visible beside the sticky group column. */
export function revealGroupStatistic(event: FocusEvent): void {
  const { currentTarget, target } = event;
  if (!(currentTarget instanceof HTMLElement) || currentTarget.scrollWidth <= currentTarget.clientWidth ||
      !(target instanceof HTMLElement) || !target.matches(':focus-visible')) return;
  const header = target.closest('mat-header-cell[mat-sort-header]:not(.mat-column-groupName)');
  if (!header) return;
  // Chrome can leave a partly visible sort control at the edge of the scrollport.
  requestAnimationFrame(() => {
    if (target.ownerDocument.activeElement === target) header.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
}
