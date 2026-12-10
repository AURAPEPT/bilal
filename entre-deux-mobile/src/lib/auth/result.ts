/** Issue d'une tentative de connexion : réussie, annulée par la personne, ou en erreur (message français). */
export type SignInResult = { status: 'signed-in' } | { status: 'cancelled' } | { status: 'error'; message: string }
