// Pure scheduling rule for the link-health worker (no I/O, unit-tested).

export interface ProbeTarget {
  id: string;
  website: string;
}

export interface PriorProbe {
  resourceId: string;
  website: string;
  checkedAt: string;
}

/**
 * A full probe pass is due when any current URL has never been checked (new or
 * edited resource) or its last check is older than the interval. Judging by
 * per-URL age means a manual single-row re-check cannot postpone the rest.
 */
export function isProbeDue(
  targets: ProbeTarget[],
  prior: PriorProbe[],
  now: number,
  intervalMs: number,
): boolean {
  const checked = new Map(prior.map((p) => [p.resourceId, p]));
  return targets.some((target) => {
    const last = checked.get(target.id);
    if (!last || last.website !== target.website) return true;
    return now - Date.parse(last.checkedAt) >= intervalMs;
  });
}
