// Login and password texts (REQ-005, REQ-009): always our own English sentences, never the server's text.

export const MIN_PASSWORD_LENGTH = 12;

type AuthErrorLike = { code?: string; status?: number; message?: string };

export function loginErrorMessage(error: AuthErrorLike): string {
  if (error.status === 429 || error.code === "over_request_rate_limit") {
    return "Too many attempts. Please wait a few minutes and try again.";
  }
  if (error.code === "invalid_credentials" || error.code === "email_not_confirmed") {
    return "Email or password is incorrect.";
  }
  return "Login failed. Please try again.";
}

export function passwordErrorMessage(error: AuthErrorLike): string {
  if (error.code === "weak_password") return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (error.code === "same_password") return "Choose a password different from the current one.";
  if (error.status === 429) return "Too many attempts. Please wait a few minutes and try again.";
  return "The password could not be changed. Please try again.";
}

/** null when the new password may be sent. */
export function checkNewPassword(password: string, confirm: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (password !== confirm) return "The two passwords do not match.";
  return null;
}
