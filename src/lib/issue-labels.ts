// Plain wording for the codes the checks produce.
const LABELS: Record<string, string> = {
  PHONE_NOT_ON_SITE: "Phone number was not found on the website",
  EMAIL_NOT_ON_SITE: "Email was not found on the website",
  PHONE_NOT_CHECKED: "Phone number could not be checked",
  NO_WEBSITE_TO_CHECK_AGAINST: "No website, so nothing could be confirmed",
  WEBSITE_NOT_CONFIRMED: "Website could not be reached or confirmed",
  WEBSITE_DEAD_REPORTED: "Website appears to be gone",
  NAME_IS_URL_LIKE: "Name looks like a web address",
  COMPOUND_OR_MALFORMED_NAME: "Name looks like more than one thing",
  COMPOUND_MULTI_DOMAIN_RECORD: "May be several organizations in one entry",
  SUGGESTED_NAME: "The website uses a different name",
  UNRESOLVED_PLACEHOLDER: "Text still contains a placeholder",
  FALSE_PHONE_FROM_URL_ID: "A number inside a web address was mistaken for a phone",
  UPLOAD_MISSING_NAME: "No name found in the file",
  UPLOAD_NO_CONTACT_DETAILS: "No contact details in the file",
  UPLOAD_REPAIRED_FROM_MALFORMED_JSON: "The file text was broken and had to be repaired",
  UPLOAD_UNREADABLE_JSON_BLOCK: "Part of the file could not be read",
  UPLOAD_UNTERMINATED_QUOTE: "A quotation mark in the table was never closed",
  UPLOAD_COLUMN_COUNT_MISMATCH: "Table row has the wrong number of columns",
  UPLOAD_NAME_TOO_LONG: "Name is unusually long",
  UPLOAD_CONFLICTING_NAME: "The entry gives two different names",
};

export function issueLabel(code: string): string {
  return LABELS[code] ?? code.replace(/^UPLOAD_/, "").replace(/_/g, " ").toLowerCase();
}
