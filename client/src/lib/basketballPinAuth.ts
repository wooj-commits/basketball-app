import type { User } from "@supabase/supabase-js";

const PIN_PASSWORD_PREFIX = "HoopsPin1:";

/** Maps 4-digit PIN to the Supabase Auth password string (never store the PIN alone). */
export function pinToSupabasePassword(fourDigitPin: string): string {
	const digits = fourDigitPin.replace(/\D/g, "").slice(0, 4);
	if (digits.length !== 4) {
		throw new Error("PIN must be exactly 4 digits.");
	}
	return `${PIN_PASSWORD_PREFIX}${digits}`;
}

/** Returns 4 digit string or null. */
export function normalizeFourDigitPin(raw: string): string | null {
	const d = raw.replace(/\D/g, "").slice(0, 4);
	return d.length === 4 ? d : null;
}

export function normalizeEmail(raw: string): string | null {
	const t = raw.trim().toLowerCase();
	if (t.length < 5 || t.length > 254) return null;
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) return null;
	return t;
}

function maskEmailForDisplay(email: string): string {
	const at = email.indexOf("@");
	if (at < 1) return email;
	const local = email.slice(0, at);
	const domain = email.slice(at + 1);
	if (!domain) return email;
	const keep = Math.min(2, local.length);
	return `${local.slice(0, keep)}•••@${domain}`;
}

/** Logged-in Hoops user: Email provider with a stored `email`. */
export function isHoopsPinSessionUser(user: User | null | undefined): boolean {
	if (!user || user.is_anonymous || !user.email) return false;
	return user.identities?.some((i) => i.provider === "email") ?? false;
}

export function formatHoopsAccountLabel(user: User): string {
	if (user.email) return maskEmailForDisplay(user.email);
	return "Player";
}

export function mapHoopsPinAuthError(err: unknown, context: "signin" | "signup" | "reset"): string {
	const raw = err instanceof Error ? err.message : String(err);
	const lower = raw.toLowerCase();
	if (context === "signin") {
		if (lower.includes("invalid login credentials") || lower.includes("invalid credentials")) {
			return "Incorrect email or PIN.";
		}
		if (lower.includes("email not confirmed")) {
			return "This account is not active yet. If you just registered, try again in a moment or contact support.";
		}
	}
	if (context === "signup") {
		if (lower.includes("already registered") || lower.includes("user already")) {
			return "That email already has an account — use Sign in instead.";
		}
		if (lower.includes("email signups are disabled") || lower.includes("signup is disabled")) {
			return "Public email sign-up is off in Supabase. Hoops uses server-side registration instead: set BASKETBALL_SUPABASE_URL and BASKETBALL_SUPABASE_SERVICE_ROLE_KEY on the API (see server/.env.example).";
		}
	}
	if (context === "reset") {
		if (lower.includes("user not found") || lower.includes("signups not allowed for otp")) {
			return "No Hoops account found for that email, or OTP is not enabled. Use New player to register.";
		}
	}
	if (
		lower.includes("rate limit") ||
		lower.includes("too many") ||
		raw.includes("over_email_send_rate_limit")
	) {
		return context === "reset"
			? "Too many emails sent. Wait before requesting another code, or check your inbox."
			: "Too many attempts. Wait a bit and try again.";
	}
	return raw;
}
