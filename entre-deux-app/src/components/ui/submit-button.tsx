import { buttonIconClass, type ButtonProps } from './button'
import { SubmitButtonControl } from './submit-button-control'

export type SubmitButtonProps = Omit<Extract<ButtonProps, { href?: undefined }>, 'type'>

/**
 * Bouton d'envoi d'un <form action={serverAction}> : passe automatiquement en
 * chargement pendant l'envoi (useFormStatus). Doit être rendu DANS le <form>.
 * Utilisable depuis un composant serveur, icônes comprises.
 *
 * @example <SubmitButton icon={Send} loadingText="Publication…">Publier</SubmitButton>
 */
export function SubmitButton({ icon: Icon, iconRight: IconRight, size = 'md', ...props }: SubmitButtonProps) {
  const iconClass = buttonIconClass(size)
  return (
    <SubmitButtonControl
      {...props}
      size={size}
      iconNode={Icon ? <Icon className={iconClass} /> : undefined}
      iconRightNode={IconRight ? <IconRight className={iconClass} /> : undefined}
    />
  )
}
