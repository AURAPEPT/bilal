import { Fragment } from 'react'
import { splitLinks } from '@/components/post/rich-text'
import { cn } from '@/lib/cn'

/**
 * Texte d'un message : jamais de HTML interprété (React échappe tout), retours à la ligne
 * conservés, seules les URL https:// deviennent des liens (nouvel onglet, rel ugc).
 * `onAccent` : lien lisible sur une bulle corail (même couleur que le texte, souligné).
 */
export function MessageText({ text, onAccent = false, className }: { text: string; onAccent?: boolean; className?: string }) {
  const parts = splitLinks(text)
  return (
    <p className={cn('whitespace-pre-wrap break-words [overflow-wrap:anywhere]', className)}>
      {parts.map((part, index) =>
        part.type === 'text' ? (
          <Fragment key={index}>{part.value}</Fragment>
        ) : (
          <a
            key={index}
            href={part.href}
            target="_blank"
            rel="noopener noreferrer nofollow ugc"
            title={part.href}
            className={
              onAccent
                ? 'font-semibold underline decoration-2 underline-offset-2 hover:decoration-[3px]'
                : 'link'
            }
          >
            {part.label}
            <span className="sr-only"> (lien externe, nouvel onglet)</span>
          </a>
        ),
      )}
    </p>
  )
}
