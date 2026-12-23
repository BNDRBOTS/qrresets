/**
 * Applies reviewed evidence to packaged listings: process, validate, publish.
 * Only empty fields are filled, and a listing an administrator already decided
 * on (verified or overridden) keeps that decision.
 */

/** Returns the database update for one listing, or null when nothing applies. */
export function evidenceUpdate(entry, row, dataset) {
  if (!row || !entry.publish) return null;
  const data = {};
  for (const [field, value] of Object.entries(entry.set)) {
    const untouched = !row[field] || row[field] === dataset?.[field];
    const replacesPlaceholder = field === "description" && /^UNVERIFIED/i.test(row[field] ?? "");
    if ((!row[field] || replacesPlaceholder || (field === "website" && untouched)) && row[field] !== value) data[field] = value;
  }
  if (entry.addTags && !(row.tags ?? "").includes(entry.addTags)) {
    data.tags = [row.tags, entry.addTags].filter(Boolean).join(", ");
  }
  const contactable = ["phoneRaw", "email", "website"].some((field) => data[field] ?? row[field]);
  if (!row.verified && contactable && entry.checked) {
    data.verified = true;
    data.published = true;
    data.sourceNote = `Checked ${entry.checked} (${entry.method}): ${entry.sources.map((s) => s.url).join(" ")}`;
  }
  return Object.keys(data).length ? data : null;
}
