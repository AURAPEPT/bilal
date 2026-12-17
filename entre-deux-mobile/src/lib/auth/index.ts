export { AuthProvider, useAuth, type AuthContextValue } from './AuthProvider'
export { isAppleSignInAvailable, requestAppleAuthorizationCode, signInWithApple } from './apple'
export { gateHref, resolveGate, type AuthStatus, type Gate, type ProfileState } from './gate'
export { isGoogleSignInEnabled, signInWithGoogle } from './google'
export { createAppleNonce, sha256Hex, type AppleNonce } from './nonce'
export {
  CODE_INVALID_MESSAGE,
  OTP_LENGTH,
  OTP_RESEND_DELAY_SECONDS,
  normalizeCode,
  sendEmailCode,
  verifyEmailCode,
} from './otp'
export {
  PROVISIONAL_DISPLAY_NAME,
  PROVISIONAL_USERNAME,
  fetchMyProfile,
  isOnboarded,
  isSuspended,
  type MyProfile,
} from './profile'
export type { SignInResult } from './result'
