// Field mapping and contact validation. Documents are read by verifier/ingest.py.
// Regexes locate candidates only; dedicated parsers/validators decide validity.

import { parsePhoneNumberFromString } from "libphonenumber-js";
import validator from "validator";
import { normalizePastedText, trimPastedUrl } from "./text-normalization.mjs";
import { classifyCategory } from "./ingestion-classifier.mjs";

const CATEGORY_SLUGS = [
  "child-abduction",
  "victim-rights-compensation",
  "domestic-violence-family-violence",
  "family-advocacy-trauma-recovery",
  "protective-parent-family-court",
  "gaslighting-darvo-institutional-betrayal",
  "parental-alienation-fathers-rights",
  "legal-aid-court-access",
  "attorneys-firms",
  "disability-medical-advocacy",
  "victim-linked-programs",
  "lyme-co-infections",
  "housing-financial-aid",
];

const ALIASES = {
  name: ["name", "organization", "organisation", "organizationname", "resourcename", "title"],
  acronym: ["acronym", "abbr", "abbreviation"],
  description: ["description", "summary", "about", "details", "mission"],
  category: ["category", "categoryslug", "type", "resourcecategory"],
  subcategory: ["subcategory", "subtype"],
  phoneRaw: ["phoneraw", "phone", "telephone", "tel", "hotline"],
  email: ["email", "emailaddress", "contactemail"],
  address: ["address", "streetaddress", "location", "mailingaddress"],
  website: ["website", "url", "site", "web", "link"],
  tags: ["tags", "tag", "keywords", "labels"],
  priority: ["priority", "prioritylevel"],
  verified: ["verified", "isverified", "sourceverified"],
  published: ["published", "ispublished", "public"],
  sourceNote: ["sourcenote", "source", "provenance", "citation", "notes"],
  status: ["status", "verificationstatus", "viability", "entitystatus"],
  identityMismatch: ["identitymismatch", "wrongentity", "entitymismatch"],
  offTopic: ["offtopic", "irrelevant", "nonresource"],
  httpStatus: ["httpstatus", "statuscode", "httpcode"],
};

const PHONE_CANDIDATE_RE = /(?:\+?1[\s./-]*)?(?:\(?\d{3}\)?[\s./-]*)\d{3}[\s./-]*\d{4}(?:\s*(?:x|ext\.?|extension)\s*\d+)?|\b1[\s-]*800[\s-]*[A-Z0-9-]{7,}\b/gi;

export class ResourceDocumentError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "ResourceDocumentError";
    this.code = code;
  }
}

export function tolerantResourceMapping(source) {
  if (!source || typeof source !== "object" || Array.isArray(source)) return {};
  const entries = flattenPrimitiveEntries(source);
  const mapped = {};
  for (const [target, aliases] of Object.entries(ALIASES)) {
    const found = entries.find(([key]) => aliases.includes(key));
    if (found) mapped[target] = found[1];
  }

  const direct = source;
  for (const key of ["id", "sourceCategory", "phoneNormalized", "phoneDisplay", "piipassAt", "piipassNotes", "sourceDatasetHash", "sourceRow", "createdAt", "updatedAt"]) {
    if (Object.prototype.hasOwnProperty.call(direct, key)) mapped[key] = direct[key];
  }
  return mapped;
}

export function canonicalizeResourceCandidate(candidate) {
  const value = candidate && typeof candidate === "object" ? candidate : {};
  const category = canonicalCategory(value.category, `${toText(value.name)} ${toText(value.description)}`);
  const canonical = {
    name: cleanString(value.name),
    acronym: cleanNullable(value.acronym),
    description: cleanNullable(value.description),
    category,
    subcategory: cleanNullable(value.subcategory),
    phoneRaw: cleanNullable(value.phoneRaw),
    email: cleanNullable(value.email)?.toLowerCase() ?? null,
    address: cleanNullable(value.address),
    website: normalizeWebsiteCandidate(value.website),
    tags: normalizeTags(value.tags),
    priority: normalizePriority(value.priority),
    verified: toBoolean(value.verified),
    published: toBoolean(value.published),
    sourceNote: cleanNullable(value.sourceNote),
  };

  return {
    canonical,
    signals: {
      status: cleanString(value.status).toLowerCase().replace(/[\s-]+/g, "_"),
      identityMismatch: toBoolean(value.identityMismatch),
      offTopic: toBoolean(value.offTopic),
      httpStatus: value.httpStatus == null ? null : Number(value.httpStatus),
    },
  };
}

export function validateContactCandidates(canonical) {
  const issues = [];
  let email = canonical.email;
  let website = canonical.website;
  let phoneNormalized = null;

  if (email && !validator.isEmail(email, { allow_utf8_local_part: false, require_tld: true })) {
    issues.push("invalid_email");
    email = null;
  }

  if (website) {
    try {
      const parsed = new URL(website);
      if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) {
        throw new Error("unsafe URL structure");
      }
      website = parsed.toString();
      if (website.endsWith("/") && parsed.pathname === "/" && !parsed.search && !parsed.hash) {
        website = website.slice(0, -1);
      }
    } catch {
      issues.push("invalid_url");
      website = null;
    }
  }

  if (canonical.phoneRaw) {
    const phoneText = canonical.phoneRaw.replace(/[‐‑‒–—−]/g, "-");
    const candidates = phoneText.match(PHONE_CANDIDATE_RE) ?? [];
    const valid = [];
    for (const raw of candidates) {
      const phone = parsePhoneCandidate(raw);
      if (phone && !valid.includes(phone)) valid.push(phone);
    }
    const shortCode = phoneText.match(/(?:^|[/|;:]\s*|\b(?:call|dial|text)\s+)(988|211|741741)(?![\w-])/i)?.[1];
    if (shortCode && !valid.includes(shortCode)) valid.push(shortCode);
    if (valid.length === 0) issues.push("invalid_phone");
    else phoneNormalized = valid.join(" | ");
  }

  return {
    canonical: { ...canonical, email, website },
    phoneNormalized,
    issues,
  };
}

export function resourceIdentityKeys(resource, phoneNormalized = null) {
  const name = identityToken(resource.name);
  if (!name) return [];
  const keys = [];
  if (resource.website) {
    try {
      const url = new URL(resource.website);
      const host = url.hostname.toLowerCase().replace(/^www\./, "");
      const path = url.pathname.replace(/\/+$/, "") || "/";
      keys.push(`name+url:${name}|${host}${path}`);
    } catch {
      // Invalid URLs never become identity keys.
    }
  }
  if (resource.email) keys.push(`name+email:${name}|${resource.email.toLowerCase()}`);
  for (const phone of String(phoneNormalized ?? "").split("|").map((part) => part.trim()).filter(Boolean)) {
    keys.push(`name+phone:${name}|${phone}`);
  }
  return [...new Set(keys)];
}

export function findBatchDuplicate(prepared) {
  const owners = new Map();
  for (let index = 0; index < prepared.length; index += 1) {
    for (const key of prepared[index].identityKeys ?? []) {
      const prior = owners.get(key);
      if (prior !== undefined) return { key, firstIndex: prior, secondIndex: index };
      owners.set(key, index);
    }
  }
  return null;
}

export function classifyResourceViability({ signals, issues, hasContact, offTopic = false }) {
  const status = String(signals?.status ?? "");
  if (signals?.identityMismatch || status === "identity_mismatch") return "identity_mismatch";
  if (signals?.offTopic || status === "off_topic" || offTopic) return "off_topic";
  if (status === "invalid" || issues.length > 0) return "invalid";
  if (!hasContact) return "pending";
  // Deliberately ignore signals.httpStatus. Network reachability never proves
  // that the page belongs to the claimed resource entity.
  return "viable";
}

export function gateResourcePublication({
  viability,
  requestedVerified,
  requestedPublished,
  httpStatus = null,
}) {
  const eligible = viability === "viable" && httpStatus == null;
  return {
    verified: eligible && requestedVerified === true,
    published: eligible && requestedPublished === true,
  };
}

function flattenPrimitiveEntries(value, depth = 0) {
  if (!isObject(value) || depth > 4) return [];
  const entries = [];
  for (const [rawKey, rawValue] of Object.entries(value)) {
    const key = normalizeKey(rawKey);
    if (rawValue == null || ["string", "number", "boolean"].includes(typeof rawValue) || Array.isArray(rawValue)) {
      entries.push([key, rawValue]);
    } else if (isObject(rawValue)) {
      entries.push(...flattenPrimitiveEntries(rawValue, depth + 1));
    }
  }
  return entries;
}

function canonicalCategory(value, fallbackText) {
  const raw = cleanString(value).toLowerCase();
  if (CATEGORY_SLUGS.includes(raw)) return raw;
  const normalized = raw.replace(/[^a-z0-9]+/g, " ").trim();
  return classifyCategory(`${normalized} ${fallbackText}`).slug;
}

function normalizeWebsiteCandidate(value) {
  const raw = cleanNullable(trimPastedUrl(normalizePastedText(value)));
  if (!raw || raw.toLowerCase().startsWith("mailto:")) return null;
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
}

function parsePhoneCandidate(raw) {
  const ordinary = parsePhoneNumberFromString(String(raw), "US");
  if (ordinary?.isValid()) {
    return ordinary.country === "US" ? ordinary.nationalNumber : ordinary.number.replace(/^\+/, "");
  }
  const mnemonic = String(raw).toUpperCase().replace(/[A-Z]/g, (letter) => {
    const index = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".indexOf(letter);
    return index < 0 ? letter : "22233344455566677778889999"[index];
  });
  const digits = mnemonic.replace(/\D/g, "");
  const candidate = digits.length === 10 ? `+1${digits}` : digits.length === 11 && digits.startsWith("1") ? `+${digits}` : mnemonic;
  const parsed = parsePhoneNumberFromString(candidate, "US");
  if (!parsed?.isValid()) return null;
  return parsed.country === "US" ? parsed.nationalNumber : parsed.number.replace(/^\+/, "");
}

// Legacy import pipelines stamped these infrastructure markers onto rows.
// They describe the pipeline, not the resource, and are not user-facing tags.
const LEGACY_TAG_CRUFT = new Set([
  "master_extract",
  "final_help_list",
  "must_get",
  "csv_resource",
  "behavioral_medical",
  "medical_support",
]);

export function normalizeTags(value) {
  const items = Array.isArray(value) ? value : String(value ?? "").split(",");
  const kept = [];
  const seen = new Set();
  for (const item of items) {
    const cleaned = cleanString(item);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
    if (LEGACY_TAG_CRUFT.has(key)) continue;
    const dedupeKey = cleaned.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    kept.push(cleaned);
  }
  return kept.join(", ");
}

function normalizePriority(value) {
  const number = Number(value ?? 0);
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.min(10, Math.trunc(number)));
}

function toBoolean(value) {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value === 1;
  return ["true", "yes", "1", "verified", "published"].includes(cleanString(value).toLowerCase());
}

function toText(value) {
  if (Array.isArray(value)) return value.map(toText).filter(Boolean).join(", ");
  if (value == null || typeof value === "object") return "";
  return String(value);
}

function cleanString(value) {
  return normalizePastedText(toText(value)).replace(/\s+/g, " ").trim();
}

function cleanNullable(value) {
  const cleaned = cleanString(value);
  return cleaned || null;
}

function identityToken(value) {
  return cleanString(value).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

function normalizeKey(value) {
  return String(value).toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function isObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/** Category slug from the wording, or null when the evidence is not enough to decide. */
export function inferCategorySlug(...texts) {
  const value = texts.filter(Boolean).join(" ");
  return classifyCategory(value).slug || null;
}
