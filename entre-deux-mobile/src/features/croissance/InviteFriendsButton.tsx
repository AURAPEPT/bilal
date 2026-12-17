/**
 * Points d'entrée « Inviter des potes » : bouton pour les états vides (amis, messages, groupes)
 * et hook pour les lignes de menu (Mon espace). Ouvre la feuille de partage d'iOS (./invite.ts).
 * Propriétaire : CROISSANCE.
 */
import UserPlus from 'lucide-react-native/icons/user-plus'
import { useCallback } from 'react'
import { Button, useToast, type ButtonProps } from '@/ui'
import { inviteFriends } from './invite'

export const INVITE_LABEL = 'Inviter des potes'
export const INVITE_HINT = 'Ouvre le partage pour envoyer le lien d’Entre-Deux.'

/** Lance l'invitation ; message clair si le lien du site n'est pas configuré. */
export function useInviteFriends(): () => Promise<void> {
  const toast = useToast()
  return useCallback(async () => {
    const opened = await inviteFriends()
    if (!opened) toast.show({ message: 'Le partage n’est pas disponible pour le moment.', tone: 'danger' })
  }, [toast])
}

export function InviteFriendsButton({ variant = 'secondary', testID = 'invite-friends' }: Pick<ButtonProps, 'variant' | 'testID'>) {
  const invite = useInviteFriends()
  return <Button label={INVITE_LABEL} icon={UserPlus} variant={variant} size="sm" accessibilityHint={INVITE_HINT} onPress={() => void invite()} testID={testID} />
}
