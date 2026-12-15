// Modules serveur sans équivalent dans la version test (mail, PDF, QR code)
const unavailable = () => { throw new Error('Fonction indisponible dans la version test.'); };
export const createTransport = unavailable;
export const toDataURL = unavailable;
export const toString = unavailable;
export const chromium = { launch: unavailable };
export default { createTransport, toDataURL, toString, chromium };
