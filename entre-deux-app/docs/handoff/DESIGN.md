# Passation DESIGN (à lire avant d'écrire une page)

Lire aussi `docs/DESIGN.md` (tokens, règles, microcopie, checklist accessibilité) et la galerie `src/app/(public)/design/page.tsx` (exemples d'usage réels).

## Direction
Bricolage Grotesque (titres, `font-display`) + Figtree (texte). Sombre par défaut « nuit indigo », clair « papier crème », accent corail. Ombres « sticker », avatars squircle. Thème : `prefers-color-scheme`, forçable via `data-theme` (cookie `ed-theme`).

## Imports
```ts
import { Button, IconButton, SubmitButton, DropdownMenu, Field, Input, Textarea, Select, Checkbox, Switch,
  Card, CardHeader, Badge, CategoryBadge, ContractBadge, Chip, CATEGORY_LABELS, CATEGORY_OPTIONS, CONTRACT_LABELS, CONTRACT_OPTIONS,
  Avatar, AvatarStack, UserChip, RelativeTime, MediaGrid, Lightbox, EmptyState, Skeleton, SkeletonPost, Spinner, Divider, Logo,
  TabsNav, Tabs, TabList, Tab, TabPanel, Dialog, Sheet, ConfirmDialog, useToast, ThemeSwitch } from '@/components/ui'
import { Page, PageHeader, RightRail, RailSection, useShellBadges } from '@/components/shell'
```
- `Button` : variant `primary` (une seule par zone) / `secondary` / `soft` / `ghost` / `danger` ; size `sm|md|lg` ; `icon`, `iconRight`, `loading`, `loadingText`, `block` ; `href` → lien.
- `IconButton` : `icon`, `label` (obligatoire), `badge` (décoratif ; mettre le compte dans `label`), `href`, `aria-pressed` pour les bascules.
- `SubmitButton` : formulaires de Server Actions (`useFormStatus`).
- `DropdownMenu` : `label`, `items: Array<{label, icon?, onSelect? | href?, tone?: 'danger'} | {separator: true}>` (onSelect ⇒ composant client).
- `Field` : `label`, `hint`, `error` (chaîne ou tableau zod), `required`, `optional`, `hideLabel` (ARIA automatique). `Input` (`icon`, `trailing`, `pill`), `Textarea` (`showCount` + `maxLength`, `autoGrow`), `Select` (`options`, `placeholder`).
- `Card` variant `default|muted|outline|sticker|accent`. `CategoryBadge category`, `ContractBadge contract`, `Chip` (filtre bouton ou lien).
- `Avatar` (`src`, `name`, `seed` = pseudo, size `xs…2xl`, `decorative`), `UserChip`, `RelativeTime` (ISO, `long|compact`), `MediaGrid` (URL **déjà signées**, 1–4 images ou 1 vidéo) + `Lightbox`.
- `ConfirmDialog` : `onConfirm` async ; retourner `false` garde ouvert. `useToast()` : `success|error|info|toast({action})`.
- Serveur/client : les props `icon` fonctionnent depuis un Server Component ; `onSelect/onClick`, `Dialog`, `Tabs`, `useToast`, `useShellBadges` exigent `'use client'`.

## Tokens (la palette Tailwind par défaut est désactivée : `bg-red-500` ne compile pas)
`bg-bg`, `bg-surface`, `bg-surface-2`, `bg-surface-3`, `border-line`, `border-line-strong`, `text-ink`, `text-muted` ; accent : `bg-accent text-accent-ink`, **texte corail = `text-accent-text`** (jamais `text-accent`), `bg-accent-soft` ; `danger|success|warning` (+ `-soft`) ; stickers `bg-sun` etc. **toujours avec `text-sticker-ink`** ; catégories `bg-tip-soft text-tip-ink`… ; contrats `bg-cdi`… ; `rounded-card|field|sticker` ; `shadow-card|pop|sticker|sticker-sm|glow` ; `text-display`, `text-title`, `font-display`, `max-w-feed` (640 px) ; utilitaires `glass`, `link`, `tap-target`, `pt-safe`, `pb-safe`, `h-shell`, `min-h-shell`, `animate-pop-in|sheet-in|rise-in`. Ne jamais utiliser le corail seul comme indicateur sur fond clair (contraste 2,9:1).

## Mise en page d'une page (app)
```tsx
<Page rail={<RightRail><RailSection title="…">…</RailSection></RightRail>}>   // width: 'feed' (défaut) | 'wide' | 'full'
  <PageHeader title="…" description eyebrow backHref actions tabs sticky />   // seul <h1> de la page
  …
</Page>
```
- Rail droit visible seulement ≥ 1280 px : rien d'indispensable dedans.
- Mode immersif (conversation) : `<Page immersive width="full">` + conteneur `h-shell pt-safe pb-safe` (masque barres mobiles et pied).
- Badges : `useShellBadges().setUnreadMessages(n => …)` / `setUnreadNotifications`, puis `router.refresh()` après « marquer comme lu ».
- Bouton Poster → `/fil?compose=1`. Déconnexion → formulaire `POST /auth/deconnexion`.
- `src/app/(app)/layout.tsx` appelle `requireUser()` (pas `requireProfile()`, sinon boucle avec /bienvenue) ; si `onboarded_at` est nul il n'affiche pas la coquille. **Chaque page (app) hors /bienvenue doit appeler `requireProfile()` elle-même** (sous `<Suspense>`).
