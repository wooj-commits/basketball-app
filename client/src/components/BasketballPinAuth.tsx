import React, { useState } from "react";
import { Button, Form, Spinner } from "react-bootstrap";
import { getBasketballSupabase } from "../lib/supabaseBasketball";
import {
	mapHoopsPinAuthError,
	normalizeEmail,
	normalizeFourDigitPin,
	pinToSupabasePassword,
} from "../lib/basketballPinAuth";
import {
	buildApiUrl,
	describeHoopsRegisterNetworkFailure,
	formatHoopsApiUrlForError,
	getHoopsApiBaseIssueMessage,
} from "../utils/api";
import hoopsLoginBg from "../assets/hoops-login-bg.png";

type AuthMode = "signin" | "register";

/** Match `BasketballLabsApp` home / bottom nav tokens */
const HOOPS_PAGE_BG = "#0A0A0B";
const NAV_CORAL = "#FF4B55";
const NAV_INACTIVE = "#717171";
const NAV_BAR_BG = "#05070A";
const HOOPS_HERO_DISPLAY_FONT = '"Bebas Neue", Impact, "Arial Narrow", sans-serif';
const HOOPS_HERO_UI_FONT = "Inter, system-ui, -apple-system, sans-serif";
const HOOPS_HOME_PRIMARY_CTA =
	"linear-gradient(135deg, #F04B4B 0%, #D4243A 48%, #B50020 100%)";

const inputHoopsAuthBase: React.CSSProperties = {
	backgroundColor: "rgba(15, 23, 42, 0.65)",
	color: "#f8fafc",
	border: "1px solid rgba(148, 163, 184, 0.28)",
	borderRadius: 12,
	textAlign: "center",
};

const emailInputStyle: React.CSSProperties = {
	...inputHoopsAuthBase,
};

const pinInputStyle: React.CSSProperties = {
	...inputHoopsAuthBase,
	letterSpacing: "0.25em",
	fontSize: "1.15rem",
};

const labelStyle: React.CSSProperties = {
	color: "#d1d5db",
	display: "block",
	textAlign: "left",
	width: "100%",
	fontFamily: HOOPS_HERO_UI_FONT,
	fontWeight: 500,
};

const primaryCtaButtonStyle: React.CSSProperties = {
	borderRadius: 20,
	padding: "14px 16px",
	fontWeight: 800,
	background: HOOPS_HOME_PRIMARY_CTA,
	color: "#ffffff",
	textAlign: "center",
	border: "none",
	boxShadow: "0 8px 24px rgba(240, 75, 75, 0.4)",
	fontFamily: HOOPS_HERO_UI_FONT,
};

const secondaryOutlineButtonStyle: React.CSSProperties = {
	borderRadius: 20,
	padding: "12px 16px",
	fontWeight: 700,
	background: "transparent",
	border: "1px solid rgba(255, 75, 85, 0.45)",
	color: NAV_CORAL,
	fontFamily: HOOPS_HERO_UI_FONT,
	textAlign: "center",
};

const otpInputStyle: React.CSSProperties = {
	...inputHoopsAuthBase,
	letterSpacing: "0.12em",
	fontSize: "1.05rem",
};

type ResetStep = "email" | "code" | "newpin";

/**
 * Email + 4-digit PIN via Supabase Email provider (PIN stored as derived password).
 */
const BasketballPinAuth = () => {
	const [mode, setMode] = useState<AuthMode>("signin");
	const [emailRaw, setEmailRaw] = useState("");
	const [pinRaw, setPinRaw] = useState("");
	const [pinConfirmRaw, setPinConfirmRaw] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [resetOpen, setResetOpen] = useState(false);
	const [resetStep, setResetStep] = useState<ResetStep>("email");
	const [resetEmailNorm, setResetEmailNorm] = useState<string | null>(null);
	const [otpRaw, setOtpRaw] = useState("");
	const [resetPinRaw, setResetPinRaw] = useState("");
	const [resetPinConfirmRaw, setResetPinConfirmRaw] = useState("");
	const [resetError, setResetError] = useState<string | null>(null);

	const clearErrors = () => setError(null);

	const closeResetPin = () => {
		setResetOpen(false);
		setResetStep("email");
		setResetEmailNorm(null);
		setOtpRaw("");
		setResetPinRaw("");
		setResetPinConfirmRaw("");
		setResetError(null);
	};

	const switchMode = (m: AuthMode) => {
		setMode(m);
		setError(null);
		setPinRaw("");
		setPinConfirmRaw("");
		closeResetPin();
	};

	const doRegister = async (e: React.FormEvent) => {
		e.preventDefault();
		clearErrors();
		const email = normalizeEmail(emailRaw);
		const pin = normalizeFourDigitPin(pinRaw);
		const pin2 = normalizeFourDigitPin(pinConfirmRaw);
		if (!email) {
			setError("Enter a valid email address.");
			return;
		}
		if (!pin || !pin2) {
			setError("PIN must be exactly 4 digits (numbers only).");
			return;
		}
		if (pin !== pin2) {
			setError("PINs do not match.");
			return;
		}
		const apiMisconfig = getHoopsApiBaseIssueMessage();
		if (apiMisconfig) {
			setError(apiMisconfig);
			return;
		}
		setBusy(true);
		try {
			const sb = getBasketballSupabase();
			const password = pinToSupabasePassword(pin);

			try {
				const registerUrl = buildApiUrl("/api/labs/basketball/pin-register");
				const res = await fetch(registerUrl, {
					method: "POST",
					// Omit credentials: cross-origin credentialed requests are stricter in production CORS;
					// pin-register is JSON-only and does not rely on cookies.
					credentials: "omit",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ email, pin }),
				});
				const body = (await res.json().catch(() => ({}))) as {
					code?: string;
					error?: string;
					message?: string;
					hint?: string;
				};
				const supaMsg = typeof body.message === "string" ? body.message : "";
				if (
					!res.ok &&
					(supaMsg.includes("No API key found") ||
						(typeof body.hint === "string" && body.hint.includes("apikey")))
				) {
					setError(
						"That response is from Supabase, not your Hoops API: VITE_API_BASE_URL is probably set to your *.supabase.co project URL. It must be the URL of your Express server (deploy server/). Keep the Supabase project URL only in VITE_BASKETBALL_SUPABASE_URL, rebuild, and redeploy.",
					);
					return;
				}
				if (res.status === 501 && body.code === "ADMIN_UNAVAILABLE") {
					setError(
						"Hoops sign-up runs on your API server (no confirmation email, and public “Email sign-ups” can stay off in Supabase). Add BASKETBALL_SUPABASE_URL and BASKETBALL_SUPABASE_SERVICE_ROLE_KEY to server/.env for the same Hoops project as VITE_BASKETBALL_*, restart the API, and try again.",
					);
					return;
				}
				if (!res.ok) {
					if (res.status === 404) {
						const ct = (res.headers.get("content-type") || "").toLowerCase();
						if (ct.includes("text/html")) {
							throw new Error(
								"Hoops API (404): this page is not your Express server (often static hosting or Capacitor without an API URL). Set VITE_API_BASE_URL to your API origin (e.g. http://YOUR_LAN_IP:4000), run npm run build, reinstall or clear site data. For Vite dev, run npm run server and npm run client together (proxy uses APP_API_BASE_URL, default port 4000).",
							);
						}
						throw new Error(
							`Nothing answered at ${formatHoopsApiUrlForError(registerUrl)} (404). Run npm run server (port 4000). For production, set VITE_API_BASE_URL to your deployed Express origin (not your Supabase key), rebuild, and clear PWA cache if needed.`,
						);
					}
					const msg =
						(typeof body.error === "string" && body.error) ||
						`Registration failed (${res.status})`;
					throw new Error(msg);
				}
			} catch (e) {
				if (e instanceof TypeError) {
					setError(`Could not reach the Hoops API. ${describeHoopsRegisterNetworkFailure()}`);
					return;
				}
				throw e;
			}

			const { error: inErr } = await sb.auth.signInWithPassword({ email, password });
			if (inErr) throw inErr;
		} catch (err) {
			setError(mapHoopsPinAuthError(err, "signup"));
		} finally {
			setBusy(false);
		}
	};

	const doSignIn = async (e: React.FormEvent) => {
		e.preventDefault();
		clearErrors();
		const email = normalizeEmail(emailRaw);
		const pin = normalizeFourDigitPin(pinRaw);
		if (!email) {
			setError("Enter a valid email address.");
			return;
		}
		if (!pin) {
			setError("Enter your 4-digit PIN.");
			return;
		}
		setBusy(true);
		try {
			const sb = getBasketballSupabase();
			const password = pinToSupabasePassword(pin);
			const { error: inErr } = await sb.auth.signInWithPassword({ email, password });
			if (inErr) throw inErr;
		} catch (err) {
			setError(mapHoopsPinAuthError(err, "signin"));
		} finally {
			setBusy(false);
		}
	};

	const sendResetCode = async (e: React.FormEvent) => {
		e.preventDefault();
		setResetError(null);
		const email = normalizeEmail(emailRaw);
		if (!email) {
			setResetError("Enter the email for your Hoops account.");
			return;
		}
		setBusy(true);
		try {
			const sb = getBasketballSupabase();
			const { error: oErr } = await sb.auth.signInWithOtp({
				email,
				options: { shouldCreateUser: false },
			});
			if (oErr) throw oErr;
			setResetEmailNorm(email);
			setResetStep("code");
			setOtpRaw("");
		} catch (err) {
			setResetError(mapHoopsPinAuthError(err, "reset"));
		} finally {
			setBusy(false);
		}
	};

	const verifyResetOtp = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!resetEmailNorm) return;
		const token = otpRaw.replace(/\s/g, "").trim();
		if (token.length < 6) {
			setResetError("Enter the code from your email.");
			return;
		}
		setBusy(true);
		setResetError(null);
		try {
			const sb = getBasketballSupabase();
			const { error: vErr } = await sb.auth.verifyOtp({
				email: resetEmailNorm,
				token,
				type: "email",
			});
			if (vErr) throw vErr;
			setResetStep("newpin");
			setResetPinRaw("");
			setResetPinConfirmRaw("");
		} catch (err) {
			setResetError(err instanceof Error ? err.message : "Invalid or expired code.");
		} finally {
			setBusy(false);
		}
	};

	const saveNewPinAfterReset = async (e: React.FormEvent) => {
		e.preventDefault();
		const pin = normalizeFourDigitPin(resetPinRaw);
		const pin2 = normalizeFourDigitPin(resetPinConfirmRaw);
		if (!pin || !pin2) {
			setResetError("New PIN must be exactly 4 digits.");
			return;
		}
		if (pin !== pin2) {
			setResetError("PINs do not match.");
			return;
		}
		setBusy(true);
		setResetError(null);
		try {
			const sb = getBasketballSupabase();
			const password = pinToSupabasePassword(pin);
			const { error: uErr } = await sb.auth.updateUser({ password });
			if (uErr) throw uErr;
			closeResetPin();
		} catch (err) {
			setResetError(err instanceof Error ? err.message : "Could not update PIN.");
		} finally {
			setBusy(false);
		}
	};

	const prodApiConfigHint = import.meta.env.PROD ? getHoopsApiBaseIssueMessage() : null;

	const tabBtn = (m: AuthMode, label: string) => {
		const active = mode === m;
		return (
			<button
				type="button"
				onClick={() => switchMode(m)}
				style={{
					flex: 1,
					padding: "10px 10px",
					borderRadius: 9999,
					border: "none",
					background: "transparent",
					color: active ? NAV_CORAL : NAV_INACTIVE,
					fontWeight: 700,
					fontSize: "0.72rem",
					fontFamily: HOOPS_HERO_UI_FONT,
					textTransform: "uppercase",
					letterSpacing: "0.06em",
					textAlign: "center",
					transition: "color 0.4s cubic-bezier(0, 0, 0.2, 1)",
					position: "relative",
					zIndex: 1,
				}}
			>
				{label}
			</button>
		);
	};

	return (
		<div
			style={{
				position: "relative",
				minHeight: "100dvh",
				overflow: "hidden",
				background: HOOPS_PAGE_BG,
				color: "#e2e8f0",
				boxSizing: "border-box",
			}}
		>
			{prodApiConfigHint ? (
				<div
					role="alert"
					style={{
						margin: "0.75rem 1rem 0",
						padding: "0.75rem 1rem",
						borderRadius: 12,
						background: "rgba(248, 113, 113, 0.2)",
						color: "#fecaca",
						fontSize: "0.85rem",
						lineHeight: 1.5,
						fontFamily: HOOPS_HERO_UI_FONT,
					}}
				>
					{prodApiConfigHint}
				</div>
			) : null}
			<div
				aria-hidden
				style={{
					position: "absolute",
					inset: 0,
					backgroundImage: `url(${hoopsLoginBg})`,
					backgroundSize: "cover",
					backgroundPosition: "center top",
					opacity: 0.5,
					/* Shift neon cyan/blue source art toward Hoops red/orange */
					filter: "hue-rotate(158deg) saturate(1.4) contrast(1.06) brightness(0.94)",
				}}
			/>
			<div
				aria-hidden
				style={{
					position: "absolute",
					inset: 0,
					background:
						"linear-gradient(180deg, rgba(10, 10, 11, 0.5) 0%, rgba(10, 10, 11, 0.82) 55%, rgba(10, 10, 11, 0.92) 100%)",
					pointerEvents: "none",
				}}
			/>
			<div
				style={{
					position: "relative",
					zIndex: 1,
					display: "flex",
					flexDirection: "column",
					alignItems: "center",
					justifyContent: "center",
					minHeight: "100dvh",
					padding: "1.5rem 1.25rem calc(1.5rem + env(safe-area-inset-bottom, 0px))",
					boxSizing: "border-box",
				}}
			>
			<div style={{ width: "100%", maxWidth: 380, textAlign: "center" }}>
				<h1
					style={{
						fontFamily: HOOPS_HERO_DISPLAY_FONT,
						fontSize: "clamp(1.85rem, 8vw, 2.35rem)",
						fontWeight: 400,
						letterSpacing: "0.06em",
						textTransform: "uppercase",
						color: "#ffffff",
						marginBottom: 10,
						textAlign: "center",
						lineHeight: 0.95,
						textShadow: "0 2px 24px rgba(0,0,0,0.75), 0 1px 3px rgba(0,0,0,0.9)",
					}}
				>
					Hoops sign-in
				</h1>
				<p
					className="small mb-4"
					style={{
						fontFamily: HOOPS_HERO_UI_FONT,
						color: "#d1d5db",
						lineHeight: 1.45,
						textAlign: "center",
						margin: 0,
						fontSize: "0.68rem",
						fontWeight: 400,
					}}
				>
					Use your email and a 4-digit PIN. First time? Create an account. Same email + PIN every visit.
				</p>

				<div
					className="d-flex mb-4 position-relative"
					style={{
						background: NAV_BAR_BG,
						border: "1px solid rgba(255,255,255,0.06)",
						borderRadius: 9999,
						padding: 4,
						gap: 4,
					}}
				>
					<div
						className="hoops-pin-auth-tab-slider"
						aria-hidden
						style={{
							position: "absolute",
							top: 4,
							bottom: 4,
							width: "calc(50% - 6px)",
							left: mode === "signin" ? 4 : "calc(50% + 2px)",
							borderRadius: 9999,
							background: "rgba(255, 75, 85, 0.22)",
							transition: "left 0.42s cubic-bezier(0, 0, 0.2, 1)",
							pointerEvents: "none",
							zIndex: 0,
						}}
					/>
					{tabBtn("signin", "Sign in")}
					{tabBtn("register", "New player")}
				</div>

				{error && (
					<div
						className="small mb-3 p-2"
						style={{
							background: "rgba(255, 59, 92, 0.15)",
							border: "1px solid rgba(255, 75, 85, 0.25)",
							borderRadius: 12,
							color: "#fecaca",
							lineHeight: 1.45,
							textAlign: "center",
							fontFamily: HOOPS_HERO_UI_FONT,
						}}
						role="alert"
					>
						{error}
					</div>
				)}

				{mode === "signin" && (
					<div key="signin" className="hoops-tab-panel">
						<Form onSubmit={doSignIn} className="text-center">
							<Form.Group className="mb-3">
								<Form.Label className="small" style={labelStyle}>
									Email
								</Form.Label>
								<Form.Control
									type="email"
									autoComplete="email"
									value={emailRaw}
									onChange={(ev) => setEmailRaw(ev.target.value)}
									disabled={busy}
									style={emailInputStyle}
								/>
							</Form.Group>
							<Form.Group className="mb-3">
								<Form.Label className="small" style={labelStyle}>
									4-digit PIN
								</Form.Label>
								<Form.Control
									type="password"
									inputMode="numeric"
									autoComplete="current-password"
									maxLength={4}
									placeholder="••••"
									value={pinRaw}
									onChange={(ev) => setPinRaw(ev.target.value.replace(/\D/g, "").slice(0, 4))}
									disabled={busy}
									style={pinInputStyle}
								/>
							</Form.Group>
							<Button
								type="submit"
								className="w-100 border-0"
								disabled={busy}
								style={{
									...primaryCtaButtonStyle,
									opacity: busy ? 0.85 : 1,
								}}
							>
								{busy ? <Spinner animation="border" size="sm" variant="light" /> : "Sign in"}
							</Button>
						</Form>

					<div className="mt-3">
						<button
							type="button"
							className="w-100 border-0 bg-transparent p-0"
							style={{
								fontFamily: HOOPS_HERO_UI_FONT,
								fontSize: "0.72rem",
								fontWeight: 600,
								color: NAV_CORAL,
								textDecoration: resetOpen ? "none" : "underline",
								textUnderlineOffset: 3,
							}}
							onClick={() => {
								if (resetOpen) closeResetPin();
								else {
									setResetOpen(true);
									setResetStep("email");
									setResetError(null);
								}
							}}
						>
							{resetOpen ? "Close reset PIN" : "Forgot PIN? Reset it"}
						</button>

						{resetOpen && (
							<div
								className="mt-3 pt-3"
								style={{
									borderTop: "1px solid rgba(255,255,255,0.08)",
									textAlign: "center",
								}}
							>
								<p
									className="small mb-3"
									style={{
										fontFamily: HOOPS_HERO_UI_FONT,
										color: "#94a3b8",
										lineHeight: 1.45,
										margin: 0,
										fontSize: "0.65rem",
									}}
								>
									We email you a one-time code, then you set a new 4-digit PIN. Use the same email as
									above.
								</p>

								{resetError && (
									<div
										className="small mb-3 p-2"
										style={{
											background: "rgba(255, 59, 92, 0.15)",
											border: "1px solid rgba(255, 75, 85, 0.25)",
											borderRadius: 12,
											color: "#fecaca",
											lineHeight: 1.45,
											fontFamily: HOOPS_HERO_UI_FONT,
										}}
										role="alert"
									>
										{resetError}
									</div>
								)}

								{resetStep === "email" && (
									<Form onSubmit={sendResetCode} className="text-center">
										<Button
											type="submit"
											className="w-100 border-0 mb-0"
											disabled={busy}
											style={{
												...secondaryOutlineButtonStyle,
												opacity: busy ? 0.75 : 1,
											}}
										>
											{busy ? (
												<Spinner animation="border" size="sm" style={{ color: NAV_CORAL }} />
											) : (
												"Send code to email"
											)}
										</Button>
									</Form>
								)}

								{resetStep === "code" && (
									<Form onSubmit={verifyResetOtp} className="text-center">
										<Form.Group className="mb-3">
											<Form.Label className="small" style={labelStyle}>
												Code from email
											</Form.Label>
											<Form.Control
												type="text"
												inputMode="numeric"
												autoComplete="one-time-code"
												value={otpRaw}
												onChange={(ev) =>
													setOtpRaw(ev.target.value.replace(/\s/g, "").slice(0, 12))
												}
												disabled={busy}
												style={otpInputStyle}
											/>
										</Form.Group>
										<Button
											type="submit"
											className="w-100 border-0"
											disabled={busy}
											style={{
												...secondaryOutlineButtonStyle,
												opacity: busy ? 0.75 : 1,
											}}
										>
											{busy ? (
												<Spinner animation="border" size="sm" style={{ color: NAV_CORAL }} />
											) : (
												"Verify code"
											)}
										</Button>
									</Form>
								)}

								{resetStep === "newpin" && (
									<Form onSubmit={saveNewPinAfterReset} className="text-center">
										<p
											className="small mb-3"
											style={{ color: "#86efac", fontFamily: HOOPS_HERO_UI_FONT, margin: 0 }}
										>
											Verified. Choose your new PIN.
										</p>
										<Form.Group className="mb-3">
											<Form.Label className="small" style={labelStyle}>
												New 4-digit PIN
											</Form.Label>
											<Form.Control
												type="password"
												inputMode="numeric"
												maxLength={4}
												value={resetPinRaw}
												onChange={(ev) =>
													setResetPinRaw(ev.target.value.replace(/\D/g, "").slice(0, 4))
												}
												disabled={busy}
												style={pinInputStyle}
											/>
										</Form.Group>
										<Form.Group className="mb-3">
											<Form.Label className="small" style={labelStyle}>
												Confirm new PIN
											</Form.Label>
											<Form.Control
												type="password"
												inputMode="numeric"
												maxLength={4}
												value={resetPinConfirmRaw}
												onChange={(ev) =>
													setResetPinConfirmRaw(ev.target.value.replace(/\D/g, "").slice(0, 4))
												}
												disabled={busy}
												style={pinInputStyle}
											/>
										</Form.Group>
										<Button
											type="submit"
											className="w-100 border-0"
											disabled={busy}
											style={{
												...primaryCtaButtonStyle,
												opacity: busy ? 0.85 : 1,
											}}
										>
											{busy ? <Spinner animation="border" size="sm" variant="light" /> : "Save new PIN"}
										</Button>
									</Form>
								)}
							</div>
						)}
					</div>
					</div>
				)}

				{mode === "register" && (
					<div key="register" className="hoops-tab-panel">
					<Form onSubmit={doRegister} className="text-center">
						<Form.Group className="mb-3">
							<Form.Label className="small" style={labelStyle}>
								Email
							</Form.Label>
							<Form.Control
								type="email"
								autoComplete="email"
								value={emailRaw}
								onChange={(ev) => setEmailRaw(ev.target.value)}
								disabled={busy}
								style={emailInputStyle}
							/>
						</Form.Group>
						<Form.Group className="mb-3">
							<Form.Label className="small" style={labelStyle}>
								Choose 4-digit PIN
							</Form.Label>
							<Form.Control
								type="password"
								inputMode="numeric"
								maxLength={4}
								placeholder="••••"
								value={pinRaw}
								onChange={(ev) => setPinRaw(ev.target.value.replace(/\D/g, "").slice(0, 4))}
								disabled={busy}
								style={pinInputStyle}
							/>
						</Form.Group>
						<Form.Group className="mb-3">
							<Form.Label className="small" style={labelStyle}>
								Confirm PIN
							</Form.Label>
							<Form.Control
								type="password"
								inputMode="numeric"
								maxLength={4}
								placeholder="••••"
								value={pinConfirmRaw}
								onChange={(ev) => setPinConfirmRaw(ev.target.value.replace(/\D/g, "").slice(0, 4))}
								disabled={busy}
								style={pinInputStyle}
							/>
						</Form.Group>
						<Button
							type="submit"
							className="w-100 border-0"
							disabled={busy}
							style={{
								...primaryCtaButtonStyle,
								opacity: busy ? 0.85 : 1,
							}}
						>
							{busy ? <Spinner animation="border" size="sm" variant="light" /> : "Create account"}
						</Button>
					</Form>
					</div>
				)}
			</div>
			</div>
		</div>
	);
};

export default BasketballPinAuth;
