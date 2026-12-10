/**
 * Self-registration role rules. Pure, so the age gates are unit tested.
 *
 * - teen:  13 to 17, confirmed by checkbox. If an (optional) date of birth
 *          is sent: under 13 is refused; 18+ becomes an adult player.
 * - adult: 18+, confirmed by checkbox. An optional DOB under 18 is refused.
 * - parent / teacher / hunt_creator: no age gate.
 * - anything else falls back to parent (unchanged legacy behavior).
 */

export const SELF_REGISTER_ROLES = ["teen", "adult", "parent", "teacher", "hunt_creator"] as const;
export type SelfRegisterRole = (typeof SELF_REGISTER_ROLES)[number];

export type RoleResolution =
  | { ok: true; role: SelfRegisterRole }
  | { ok: false; status: 400 | 403; message: string };

const YEAR_MS = 365.25 * 24 * 60 * 60 * 1000;

export function ageInYears(dateOfBirth: string, now: number = Date.now()): number {
  return Math.floor((now - new Date(dateOfBirth).getTime()) / YEAR_MS);
}

/**
 * How a teen or adult shows their age. Sign-up asks only for a checkbox
 * confirming the age range (App Store 5.1.1(v): a date of birth may not be
 * required). A date of birth is still honored if an older client sends one.
 */
export interface AgeEvidence {
  ageConfirmed?: unknown;
  dateOfBirth?: string | null;
}

export function resolveSelfRegisterRole(
  requested: unknown,
  evidence: AgeEvidence,
  now: number = Date.now()
): RoleResolution {
  const role: SelfRegisterRole = (SELF_REGISTER_ROLES as readonly string[]).includes(requested as string)
    ? (requested as SelfRegisterRole)
    : "parent";

  const { dateOfBirth } = evidence;
  if (role !== "teen" && role !== "adult") {
    if (dateOfBirth) {
      const age = ageInYears(dateOfBirth, now);
      if (age < 13) {
        return { ok: false, status: 403, message: "Users under 13 need a parent to create their account" };
      }
      if (age < 18) {
        return { ok: false, status: 403, message: `You must be 18 or older to register as a ${role}` };
      }
    }
    return { ok: true, role };
  }
  if (!dateOfBirth) {
    return evidence.ageConfirmed === true
      ? { ok: true, role }
      : {
          ok: false,
          status: 400,
          message:
            role === "adult"
              ? "Please confirm you are 18 or older"
              : "Please confirm you are 13 or older",
        };
  }
  const age = ageInYears(dateOfBirth, now);

  if (role === "adult") {
    return age >= 18
      ? { ok: true, role }
      : { ok: false, status: 403, message: "Adult accounts are for players 18 or older. Choose Teen instead." };
  }
  if (age < 13) {
    return {
      ok: false,
      status: 403,
      message:
        "You must be 13 or older to create your own account. Please ask a parent or teacher for help.",
    };
  }
  return { ok: true, role: age >= 18 ? "adult" : "teen" };
}

/** Canonical form for every email we store, look up or rate limit by. */
export function normalizeEmail(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

/** Cheap shape check; the confirmation email is the real validation. */
export function isPlausibleEmail(email: string): boolean {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/**
 * Escape an exact value for a case-insensitive `.ilike()` match, so rows that
 * were stored with mixed case before emails were normalized are still found.
 */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

/** How far the auth server's clock may trail ours and still count as "now". */
const CREATED_SKEW_MS = 30_000;

/**
 * Whether an auth user was created by the current request rather than being a
 * pre-existing unconfirmed account that generateLink handed back. Only a user
 * this request created may ever be rolled back.
 */
export function wasCreatedDuringRequest(
  createdAt: string | null | undefined,
  requestStartedAt: number
): boolean {
  if (!createdAt) return false;
  const created = new Date(createdAt).getTime();
  return Number.isFinite(created) && created >= requestStartedAt - CREATED_SKEW_MS;
}
/**
 * Full name at sign-up, stored as users.metadata.real_name (the field the
 * privacy page's "Full Name" row controls and the admin real-names view reads).
 *
 * Asked of every self-registered role except teens: minors are never asked
 * for or shown a real name (children are registered by a parent through
 * register-child, which never collects one). Required where it is asked, so
 * the privacy setting has something to control.
 */
export const FULL_NAME_MAX = 120;

export function asksFullName(role: unknown): boolean {
  return role !== "teen" && role !== "child";
}

/**
 * Unicode format characters (category Cf) other than the zero-width non-joiner
 * and joiner (U+200C, U+200D): zero-width space (U+200B), word joiner (U+2060),
 * BOM (U+FEFF), soft hyphen, bidi controls and the like. They render as
 * nothing. ZWNJ/ZWJ are kept because names in Persian, Malayalam, Sinhala and
 * other scripts need them to display correctly.
 */
const INVISIBLE_FORMAT_CHARS = /(?![‌‍])\p{Cf}/gu;
/** A name must contain at least one letter or digit to count as filled in. */
const HAS_LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

/**
 * Canonical full name: invisible format characters removed (ZWNJ/ZWJ kept),
 * then trimmed with inner whitespace collapsed. A value with no letter or digit
 * left (only spaces, joiners or other invisible characters) becomes "".
 * Non-strings become "". Shared by sign-up and the profile route so both treat
 * an invisible-only name as empty.
 */
export function normalizeFullName(value: unknown): string {
  if (typeof value !== "string") return "";
  const cleaned = value.replace(INVISIBLE_FORMAT_CHARS, "").trim().replace(/\s+/g, " ");
  return HAS_LETTER_OR_DIGIT.test(cleaned) ? cleaned : "";
}

export type FullNameResolution =
  | { ok: true; value: string | null }
  | { ok: false; message: string };

export function resolveSignupFullName(role: SelfRegisterRole, value: unknown): FullNameResolution {
  // Never stored for a minor, whatever a client sends.
  if (!asksFullName(role)) return { ok: true, value: null };
  const trimmed = normalizeFullName(value);
  if (!trimmed) return { ok: false, message: "Please enter your full name" };
  if (trimmed.length > FULL_NAME_MAX) {
    return { ok: false, message: `Full name must be ${FULL_NAME_MAX} characters or fewer` };
  }
  return { ok: true, value: trimmed };
}
