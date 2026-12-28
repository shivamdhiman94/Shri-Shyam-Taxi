export const OTP_LENGTH = 6;
export const RESEND_SECONDS = 30;
export const PASSWORD_HINT = 'At least 8 characters, with a letter and a number.';

// Keeps digits only, and drops the 91 country code when a full number is pasted or autofilled.
export const toMobileNumber = (text: string) =>
  text.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '').slice(0, 10);

export const isMobileNumber = (phone: string) => /^[6-9]\d{9}$/.test(phone);

// The server checks the same rule: "auth" in supabase/config.jsonc.
export const isGoodPassword = (password: string) =>
  password.length >= 8 && /[A-Za-z]/.test(password) && /\d/.test(password);
