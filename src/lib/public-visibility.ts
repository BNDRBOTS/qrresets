// The single definition of what the public may see: a card must be published and
// either have passed verification or carry an explicit per-card admin override.
export const PUBLIC_RESOURCE_WHERE = {
  published: true,
  AND: [{ OR: [{ verified: true }, { adminOverride: true }] }],
};

export function isPubliclyVisible(row: {
  published: boolean;
  verified: boolean;
  adminOverride?: boolean | null;
}): boolean {
  return row.published && (row.verified || row.adminOverride === true);
}
