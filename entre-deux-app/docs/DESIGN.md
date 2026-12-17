# Entre-Deux — design system

> Source de vérité visuelle : `src/app/globals.css` (tokens) et `src/components/ui/*` (composants).
> Galerie vivante (développement uniquement) : **`/design`** et aperçu de la coquille : **`/design/coquille`**.
> Propriétaire : agent DESIGN. Si un composant manque ou ne convient pas, demande-le plutôt que d'en recréer un.

---

## 1. Intention

Entre-Deux s'adresse à des jeunes de 16 à 29 ans qui cherchent du travail (intérim, CDD, CDI, alternance,
saisonnier). 9 utilisateurs sur 10 sont sur téléphone. Le produit doit donner envie de revenir **sans
infantiliser ni culpabiliser** : on est entre pairs, on s'entraide.

| Principe | Ce que ça veut dire concrètement |
|---|---|
| **Chaleureux, pas gadget** | Couleurs vives et formes rondes, mais une seule touche « fun » par écran (un sticker, un badge incliné). Le contenu des membres reste la star. |
| **Lisible d'abord** | Contraste AA partout, texte courant ≥ 15 px, 16 px dans les champs sur mobile, interlignage généreux, jamais d'info portée par la couleur seule. |
| **Mobile d'abord** | Conçu à 390 px puis étendu. Cibles tactiles ≥ 44 px, actions principales à portée de pouce (barre du bas, bouton « Poster » central). |
| **Une identité à nous** | Ni X, ni Instagram, ni TikTok, ni Discord : indigo nuit + corail, typo display condensée (Bricolage Grotesque), stickers à ombre dure, avatars en « squircle ». |
| **Calme** | Micro-interactions sobres (150–340 ms), aucune animation en boucle hors chargement, tout est coupé avec `prefers-reduced-motion`. |
| **Sûr** | Signaler, bloquer, supprimer sont toujours à portée et formulés sans dramatiser. |

---

## 2. Thèmes

- **Sombre par défaut** (« nuit indigo »), **clair soigné** (« papier crème »).
- Le clair s'applique si l'appareil le préfère (`prefers-color-scheme: light`) ou si `<html data-theme="light">`.
  `data-theme="dark"` force le sombre.
- Le choix de l'utilisateur est stocké dans le cookie **`ed-theme`** (`system` | `light` | `dark`) :
  `ThemeScript` (dans `<head>`, avant le premier rendu : pas de flash) pose `data-theme`, `ThemeSync` garde
  le tout cohérent entre onglets.
- Réglage utilisateur : `<ThemeSwitch />` (Auto / Sombre / Clair). Déjà présent dans le pied de page public
  et le panneau « Mon espace » mobile ; **à placer dans `/parametres`** (agent COMPTES).
- Les composants n'utilisent **que les tokens sémantiques** : ils changent de thème tout seuls.
  Les variantes `dark:` / `light:` existent mais sont un dernier recours.

---

## 3. Couleurs

La palette par défaut de Tailwind est **désactivée** (`--color-*: initial`) : `bg-red-500` ne compile pas.
On utilise les classes générées par nos tokens : `bg-surface`, `text-muted`, `border-line`, `bg-accent`…

### 3.1 Surfaces et texte

| Token (classe) | Rôle | Sombre | Clair |
|---|---|---|---|
| `bg` | Fond de page | `#0e0d22` | `#fbf7f0` |
| `surface` | Cartes, barre latérale, fenêtres | `#17163a` | `#ffffff` |
| `surface-2` | Champs, blocs en retrait, survol | `#211f4b` | `#f3eee5` |
| `surface-3` | Survol sur `surface-2`, pastilles neutres | `#2b2859` | `#e9e2d5` |
| `line` | Bordures et séparateurs discrets | `#2f2c60` | `#e6dece` |
| `line-strong` | Bordures de champs (≥ 3:1) | `#736dae` | `#8a84ae` |
| `ink` | Texte principal | `#f6f2ea` | `#1d1b4b` |
| `muted` | Texte secondaire (méta, aides, dates) | `#b4b0d8` | `#57547c` |
| `overlay` | Fond derrière les fenêtres | indigo 72 % | indigo 45 % |

### 3.2 Accent et états

| Token | Rôle | Sombre | Clair |
|---|---|---|---|
| `accent` | Corail de marque : action principale, bouton « Poster » | `#ff5a46` | `#ff5a46` |
| `accent-hover` | Survol | `#ff7360` | `#ff6e5c` |
| `accent-ink` | Texte **sur** le corail | `#1a1033` | `#1d1b4b` |
| `accent-soft` | Fond teinté corail | `#3c213c` | `#ffe8e5` |
| `accent-text` | Texte corail lisible (liens, sur-titres) | `#ff8b7a` | `#b42c1a` |
| `danger` / `danger-ink` / `danger-soft` | Destructif, erreurs | `#ff6b81` | `#b8193a` |
| `success` / `success-soft` | Succès | `#4fe3a6` | `#0d7148` |
| `warning` / `warning-soft` | Attention | `#ffd84d` | `#7a5200` |
| `ring` | Anneau de focus | jaune `#ffd84d` | indigo `#1d1b4b` |

Règles :
- **Texte corail = `text-accent-text`**, jamais `text-accent` (illisible sur fond clair).
- **Fond corail = `bg-accent text-accent-ink`** (5,2:1 à 5,8:1).
- Une seule action `primary` (corail) par zone visible.

### 3.3 Stickers (identiques dans les deux thèmes)

`sun #ffd84d` · `mint #5ee6b0` · `sky #86cdff` · `lilac #bfaeff` · `rose #ffa6c9` · `tangerine #ffaa5c`,
toujours avec du texte **`text-sticker-ink`** (`#1d1b4b`, ≥ 8:1). Ombre dure : `shadow-sticker` / `shadow-sticker-sm`.

### 3.4 Catégories de posts et contrats

Chaque catégorie/contrat a trois classes : vive (`bg-tip`), douce (`bg-tip-soft`) et texte sur douce (`text-tip-ink`).

| Valeur | Libellé | Couleur | | Valeur | Libellé | Couleur |
|---|---|---|---|---|---|---|
| `tip` | Astuce | sun | | `interim` | Intérim | tangerine |
| `discut` | Discut' | sky | | `cdd` | CDD | lilac |
| `sortie` | Sortie | mint | | `cdi` | CDI | mint |
| `moral` | Moral | rose | | `alternance` | Alternance | sky |
| | | | | `saisonnier` | Saisonnier | sun |

Libellés officiels : `CATEGORY_LABELS`, `CONTRACT_LABELS` ; listes pour `<Select>` : `CATEGORY_OPTIONS`,
`CONTRACT_OPTIONS` (exportés par `@/components/ui`). Si le schéma change de valeurs, préviens DESIGN.

### 3.5 Contrastes vérifiés (WCAG 2.2 AA)

Texte `ink` ≥ 12:1, `muted` ≥ 5,5:1, `accent-text` ≥ 4,9:1 et `danger` ≥ 4,9:1 sur toutes les surfaces,
dans les deux thèmes. Bordures de champs `line-strong` ≥ 3:1 sur `bg`, `surface` et `surface-2`.
Si tu poses du texte sur une couleur, reste dans les couples ci-dessus (ou vérifie à 4,5:1).

---

## 4. Typographie

| Usage | Police | Classes |
|---|---|---|
| Titres, logo, chiffres | **Bricolage Grotesque** (axes `opsz`, `wdth`), `font-display` | `h1`–`h4` l'utilisent d'office |
| Texte, interface | **Figtree**, `font-sans` (défaut du `body`) | — |

Chargées par `next/font/google` dans `src/app/layout.tsx` (auto-hébergées, `display: swap`).

| Niveau | Rendu | Classes |
|---|---|---|
| Hero (landing seulement) | 44 → 88 px, condensé | `display-tight text-display` |
| Titre de page (`PageHeader`) | 28 px → 32 px (md) | intégré au composant |
| Titre de section | 24 → 30 px | `text-title` |
| Titre de carte | 18 px gras | `text-lg font-bold` (`CardHeader`) |
| Texte courant | 16 px (15 px dans les listes denses) | `text-base` / `text-[0.9375rem]` |
| Méta, aides | 14 px, `text-muted` | `text-sm text-muted` |
| Micro (badges, sur-titres) | 12–13 px gras | `text-xs font-bold` |

- `display-tight` : Bricolage condensé (`wdth 84`), 800, approche serrée. Réservé aux très gros titres.
- Titres : `text-wrap: balance` ; paragraphes : `text-wrap: pretty` (déjà en base).
- Champs : **16 px sur mobile** (pas de zoom iOS), 15 px à partir de `sm`.
- Chiffres alignés : `tabular-nums` (compteurs, pastilles).
- Pas de texte en capitales sauf les **sur-titres** (`text-xs font-bold uppercase tracking-[0.14em] text-accent-text`).

---

## 5. Espacements, mise en page, rayons, ombres

### Espacements
Grille de 4 px (échelle Tailwind). Repères : 8 px entre éléments liés, 12–16 px dans une carte,
16–24 px entre cartes et sections, 48–96 px entre sections de la landing.
Marges latérales de page : **16 px** mobile, **24 px** à partir de `md` (variable `--page-px`).

### Points de rupture

| Largeur | Coquille |
|---|---|
| < 768 px | Barre du haut (logo, notifications, « Mon espace ») + barre d'onglets en bas (Fil, Taff, **Poster**, Messages, Groupes) |
| ≥ 768 px (`md`) | Barre latérale à icônes (88 px) |
| ≥ 1024 px (`lg`) | Barre latérale complète avec libellés (256 px) |
| ≥ 1280 px (`xl`) | + rail droit (304 px) si la page en fournit un |

Largeurs de contenu : `max-w-feed` (**640 px**, lecture), `max-w-5xl` (1024 px, pages larges),
`w-(--container-rail)` (304 px). Zones sûres iPhone : `pt-safe`, `pb-safe`.

### Rayons

| Token | Valeur | Usage |
|---|---|---|
| `rounded-field` | 14 px | Champs, sélecteurs |
| `rounded-card` | 24 px | Cartes, posts, blocs du rail |
| `rounded-sticker` | 10 px | Vignettes, petites pastilles carrées |
| `rounded-full` | — | Boutons, chips, onglets (forme « pilule ») |
| `rounded-[35%]` | — | Avatars « squircle » (géré par `Avatar`) |
| `rounded-[1.75rem]` | 28 px | Fenêtres, panneaux, barre latérale |

### Ombres

| Classe | Usage |
|---|---|
| `shadow-card` | Cartes (douce ; quasi invisible en sombre, légère en clair) |
| `shadow-pop` | Menus, fenêtres, toasts |
| `shadow-sticker` / `shadow-sticker-sm` | Ombre dure décalée (3 px / 2 px) des stickers. À doser : 1–2 par écran |
| `shadow-glow` | Halo corail (rare : mise en avant ponctuelle) |

### Mouvement

| Classe | Durée | Usage |
|---|---|---|
| `animate-fade-in` | 180 ms | Apparition simple |
| `animate-pop-in` | 240 ms, ressort | Menus, fenêtres |
| `animate-rise-in` | 320 ms | Entrée d'un élément dans une liste |
| `animate-sheet-in` | 340 ms | Panneau qui monte du bas |
| `animate-wiggle` | 520 ms | Réaction ponctuelle (like) |
| `animate-shimmer` | boucle | Squelettes de chargement uniquement |

Courbes : `ease-out-soft`, `ease-spring`. **Tout est neutralisé** sous `prefers-reduced-motion: reduce` (base CSS) :
n'ajoute pas d'animation en JS sans tester `matchMedia('(prefers-reduced-motion: reduce)')`.

### Utilitaires maison
`glass` (fond flouté des barres collantes) · `link` (lien dans un texte) · `tap-target` (zone tactile ≥ 44 px
autour d'un petit élément) · `scrollbar-none` · `pt-safe` / `pb-safe` · `display-tight` · `text-nowrap-ellipsis` ·
`h-shell` / `min-h-shell` (hauteur visible entre les barres de la coquille).

---

## 6. Composants

Tout s'importe depuis le point d'entrée unique :

```tsx
import { Button, Card, Field, Input, useToast } from '@/components/ui'
import { Page, PageHeader, RightRail, RailSection, useShellBadges } from '@/components/shell'
import { cn } from '@/lib/cn'
```

### 6.0 Règle serveur / client (important)

Les composants marqués « client » ci-dessous ne peuvent pas recevoir de **fonction** depuis un Server Component
(`onClick`, `onSelect`, `onOpenChange`…). Les icônes lucide sont des fonctions : les composants qui prennent
`icon={…}` sont donc **utilisables côté serveur** (`Button`, `IconButton`, `Input`, `SubmitButton`,
`DropdownMenu`, `Badge`, `Chip`, `EmptyState`) — ils rendent l'icône avant de passer la frontière.
`Dialog`, `Sheet`, `ConfirmDialog`, `Tabs`, `useToast`, `useShellBadges` et tout `onX` demandent un composant `'use client'`.

### 6.1 Actions

**`Button`** — `variant`: `primary` (défaut, corail : **une par zone**) · `secondary` · `soft` (mise en avant
douce : « Intéressé·e », « Rejoindre ») · `ghost` (annuler, voir plus) · `danger` (après confirmation) ;
`size`: `sm` (36 px + zone tactile 44) · `md` (44 px) · `lg` (52 px) ; `icon`, `iconRight` (lucide) ; `loading`,
`loadingText` ; `block` ; `href` → lien (`<Link>` interne, `<a target="_blank" rel="noopener noreferrer">` externe).

```tsx
<Button href={COMPOSE_HREF} icon={Plus}>Poster</Button>
<Button variant="ghost" onClick={close}>Annuler</Button>
<Button variant="danger" loading={pending} loadingText="Suppression…">Supprimer le post</Button>
```

`buttonVariants({ variant, size, block })` donne les classes pour styler un autre élément (ex. `<label>` d'upload).

**`IconButton`** — bouton rond à icône seule. **`label` obligatoire** (nom accessible + infobulle).
`variant`: `ghost` (défaut) · `secondary` · `soft` · `primary` · `danger` ; `size`: `sm` 36 (+ zone tactile 44) ·
`md` 44 · `lg` 52 ; `badge` (nombre ou point, **décoratif** : mets l'info dans `label`) ; `tooltip` (défaut true) ;
`href` possible. Bouton bascule : `aria-pressed`.

```tsx
<IconButton icon={Heart} label="J'aime" aria-pressed={liked} onClick={toggle} />
<IconButton icon={Bell} label="Notifications, 3 non lues" href="/notifications" badge={3} />
```

**`SubmitButton`** — bouton `type="submit"` qui se met en chargement tout seul pendant une Server Action
(`useFormStatus`). Mêmes props que `Button` (sans `href`). Utilisable dans un formulaire serveur.

```tsx
<form action={updateProfile}>
  …
  <SubmitButton loadingText="Enregistrement…">Enregistrer</SubmitButton>
</form>
```

**`DropdownMenu`** — menu d'actions (« … ») : `label` (nom du bouton), `items` :
`{ label, icon?, onSelect?, href?, tone?: 'danger', disabled? }` ou `{ separator: true }` ; `icon` du déclencheur
(défaut `Ellipsis`), `triggerText` (bouton texte), `align` (`start` | `end`). Clavier : ↑ ↓ Début Fin Échap.
`onSelect` → appelle-le depuis un composant client ; des items avec seulement `href` marchent côté serveur.

```tsx
<DropdownMenu label="Options du post" items={[
  { label: 'Copier le lien', icon: Link2, onSelect: copy },
  { separator: true },
  { label: 'Signaler', icon: Flag, onSelect: () => setReportOpen(true) },
  { label: `Bloquer ${name}`, icon: UserX, tone: 'danger', onSelect: () => setBlockOpen(true) },
]} />
```

### 6.2 Formulaires

Chaque champ va dans un **`Field`** : label, aide, erreur et liaisons ARIA (`aria-describedby`,
`aria-invalid`, `required`) sont posés automatiquement sur l'`Input`/`Textarea`/`Select` enfant.

| Composant | Props principales |
|---|---|
| `Field` | `label`, `hint`, `error` (chaîne ou tableau zod : 1re erreur, annoncée), `required` (étoile), `optional` (« (facultatif) »), `hideLabel`, `labelAside` |
| `Input` | props natives + `icon`, `trailing` (élément à droite, ex. bouton), `pill` (recherche), `invalid` |
| `Textarea` | props natives + `showCount` (avec `maxLength`), `autoGrow` (défaut true), `invalid` |
| `Select` | natif ; `options` (`{ value, label }[]`), `placeholder` (« Choisis un contrat ») |
| `Checkbox` | `label`, `description`, `error` |
| `Switch` | `label`, `description` (case native avec `role="switch"`) — réglages qui s'appliquent tout de suite |

```tsx
<Field label="Pseudo" hint="3 à 20 caractères : lettres minuscules, chiffres ou _" error={state?.errors?.username} required>
  <Input name="username" autoComplete="username" />
</Field>
<Field label="Ville" optional>
  <Input name="city" icon={MapPin} />
</Field>
<Field label="Ton message" hideLabel>
  <Textarea name="body" maxLength={1000} showCount placeholder="Une astuce, une question, un coup de mou…" />
</Field>
```

Règles : label toujours visible (sauf barre de recherche/composeur : `hideLabel`) ; le placeholder montre un
**exemple**, jamais la consigne ; erreur affichée sous le champ **après** soumission ou sortie du champ, qui dit
quoi faire ; `autoComplete` et `inputMode` corrects (`email`, `username`, `tel`…).

### 6.3 Contenu

**`Card`** — `as` (`div` | `article` | `section` | `aside` | `li`), `variant`: `default` (posts, offres) · `muted`
(encart) · `outline` · `sticker` (mise en avant, à doser) · `accent` (appel à l'action, 1 par écran max) ;
`padding`: `none` · `sm` · `md` · `lg` ; `interactive` (survol). **`CardHeader`** : `title`, `description`,
`action`, `as` (h2/h3/h4 selon la hiérarchie).

**`Badge`** (non interactif) — `tone`: `neutral` · `accent` · `success` · `danger` · `warning` · une catégorie
· un contrat ; `variant`: `soft` (défaut) · `solid` (sticker vif) ; `size`, `icon`, `tilt`.
**`CategoryBadge category="tip"`**, **`ContractBadge contract="cdi"`** (libellés et icônes officiels).

**`Chip`** (filtre interactif) — `selected`, `tone`, `icon`, `count`. En bouton bascule (`aria-pressed`) ou en lien
(`href`, `aria-current`). Préfère les liens pour les filtres de liste (URL partageable : `/taff?contrat=cdi`).

**`Avatar`** — `src` (URL), `name`, `seed` (**mets le pseudo** : couleur stable), `size` `xs`→`2xl`, `online`,
`decorative` (quand le nom est écrit à côté). Sans image : initiales sur couleur sticker.
**`AvatarStack`** — `people`, `max`, `label`. **`UserChip`** — `user: { username, displayName, avatarUrl }`,
`meta` (ex. `<RelativeTime … variant="compact" />`), `trailing`, `href` (défaut `/u/{username}`).

**`RelativeTime`** — `date` (ISO Supabase), `variant`: `long` (« il y a 5 minutes ») · `compact` (« 5 min », lu en
version longue). Rendu serveur en date absolue (Europe/Paris), puis relatif après hydratation, mis à jour
chaque minute. Au-delà de 7 jours : « 3 déc. ». Utilitaires purs : `formatRelative`, `formatShortDate`, `formatFullDate`.

**`MediaGrid`** — `items: { url (signée), kind: 'image' | 'video', width?, height?, alt? }[]`, `label`
(« Photo de Lina »). 1 à 4 images en grille (ratio borné 4:5 → 1,91:1) ou 1 vidéo (contrôles natifs, jamais
d'autoplay). Les images s'ouvrent dans **`Lightbox`** (←/→, balayage, Échap). Erreur de chargement → « Média indisponible ».

**`EmptyState`** — `icon`, `tone` (`accent` · `sun` · `mint` · `sky` · `lilac` · `rose` · `tangerine`), `title`,
`description`, `action`, `size` (`sm` dans une carte ou le rail), `as`.

**`Skeleton`**, **`SkeletonText lines`**, **`SkeletonPost`** — fallbacks de `<Suspense>`. **`Spinner`** — `size`,
`label` (« Chargement… », lu). **`Divider`** — `label` (« ou »), `orientation`. **`VisuallyHidden`**.
**`Logo`** — `variant` (`full` · `mark` · `wordmark`), `size`, `decorative` (dans un lien qui a déjà un nom).

### 6.4 Navigation

**`TabsNav`** — onglets **liens** (une URL par onglet, `aria-current="page"`) : `items: { href, label, count?, exact? }[]`,
`label` (nom de la navigation), `activeHref` (sinon déduit de l'URL), `block` (largeur égale).

**`Tabs` + `TabList label` + `Tab value count` + `TabPanel value`** — onglets ARIA sans changement d'URL
(flèches, Début, Fin). Pour basculer entre vues d'un même écran.

### 6.5 Superpositions et retours

**`Dialog`** (centrée) / **`Sheet`** (monte du bas sur mobile, centrée dès `md`) — `<dialog>` natif : focus piégé,
Échap, fond inerte, retour du focus. Props : `open`, `onOpenChange`, **`title` (obligatoire)**, `description`,
`hideTitle`, `footer` (boutons), `dismissible`, `size`. Focus initial : élément `data-autofocus`, sinon premier
champ. Le contenu n'est monté qu'à l'ouverture.

**`ConfirmDialog`** — `title` (question précise), `description` (conséquence), `confirmLabel` (verbe + objet),
`cancelLabel`, `tone` (`danger` | `primary`), `onConfirm` (async ok : spinner ; retourne `false` pour rester
ouvert ; une exception affiche un toast d'erreur). Focus initial sur « Annuler ».

```tsx
<ConfirmDialog open={open} onOpenChange={setOpen}
  title="Supprimer ce post ?"
  description="Il disparaîtra pour tout le monde, avec ses commentaires. Impossible de revenir en arrière."
  confirmLabel="Supprimer le post" cancelLabel="Garder le post"
  onConfirm={async () => { const r = await deletePost(id); if (!r.ok) { toast.error(r.error); return false } }} />
```

**`useToast()`** (le `ToastProvider` est déjà dans le layout racine) — `success(title, description?)`,
`error(…)`, `info(…)`, `toast({ title, description, tone, duration, action: { label, onClick } })`, `dismiss(id)`.
Toasts annoncés poliment (`role="status"`), erreurs en `alert` ; ils se placent au-dessus de la barre d'onglets.

```tsx
const toast = useToast()
const result = await sendFriendRequest(userId)
result.ok ? toast.success('Demande envoyée') : toast.error(result.error)
```

### 6.6 Thème
`ThemeSwitch` (`legend`, `showLegend`), `useThemePreference()`, `setThemePreference(pref)`. `ThemeScript` et
`ThemeSync` sont déjà montés par le layout racine.

---

## 7. Coquille et pages (espace connecté)

`src/app/(app)/layout.tsx` vérifie la session et monte **`AppShell`** (barre latérale / barres mobiles,
pastilles, menu du compte, pied de page légal). **Les pages n'importent jamais `AppShell`.** Elles commencent par :

```tsx
import { Page, PageHeader, RightRail, RailSection } from '@/components/shell'

export default function AmisPage() {
  return (
    <Page rail={<RightRail><RailSection title="Suggestions">…</RailSection></RightRail>}>
      <PageHeader
        title="Amis"
        description="Tes potes et les demandes en attente"
        actions={<IconButton icon={UserPlus} label="Ajouter un ami" href="/amis/ajouter" />}
        tabs={<TabsNav label="Sections des amis" items={[{ href: '/amis', label: 'Mes amis', exact: true }, { href: '/amis/demandes', label: 'Demandes', count: 2 }]} />}
      />
      …
    </Page>
  )
}
```

**`Page`** — `width`: `feed` (défaut, 640 px : fil, post, profil, amis, notifications) · `wide` (1024 px :
paramètres, grilles) · `full` (sans marges : la page gère tout, ex. messagerie à deux volets) ; `rail` ;
`immersive` ; `className`.

**`PageHeader`** (rend le **seul `<h1>`** de la page) — `title`, `description`, `eyebrow`, `backHref` + `backLabel`
(flèche retour), `actions` (IconButton, Button `size="sm"`, DropdownMenu), `tabs`, `sticky`: `true` (défaut :
collé à partir de `md`) · `'always'` (aussi sur mobile, sous la barre du haut) · `false` ; `hideTitle`.

**Rail droit** — `<RightRail label?>` + `<RailSection title description action>` (titres en `h2`). Visible
uniquement à partir de 1280 px : **rien d'indispensable dedans** (suggestions, rappels, astuces).
Les données du rail se chargent dans leur propre `<Suspense>`.

**Mode immersif** (conversation ouverte sur mobile) — `<Page immersive width="full">` masque la barre du haut,
la barre d'onglets et le pied de page sous 768 px. La page gère sa hauteur et son retour :

```tsx
<Page immersive width="full">
  <div className="flex h-shell flex-col pt-safe md:pt-0">
    <PageHeader title="Lina" backHref="/messages" sticky={false} />
    <div className="min-h-0 flex-1 overflow-y-auto">…messages…</div>
    <form className="pb-safe">…composeur…</form>
  </div>
</Page>
```

**Pastilles** — calculées par le layout (notifications non lues, conversations non lues). En temps réel côté
client : `const { setUnreadMessages } = useShellBadges(); setUnreadMessages((n) => n + 1)`. Après un
« marquer comme lu » : `router.refresh()` (ou `refresh()` dans la Server Action) pour recalculer.

**Bouton « Poster »** — pointe vers `COMPOSE_HREF` = `/fil?compose=1` : la page `/fil` ouvre le composeur
quand ce paramètre est présent (agent FIL).

**Déconnexion** — formulaire `POST /auth/deconnexion` (route de l'agent COMPTES).

**Liens légaux** — pied de page de la coquille, panneau « Mon espace » et pied de page public :
`/regles`, `/signaler`, `/mentions-legales`, `/cgu`, `/confidentialite`, `/cookies` (pages de l'agent JURIDIQUE ;
`/signaler` : MODÉRATION).

**Modération** — lien « Modération » (`/admin`) dans la navigation si `rpc('is_moderator')` est vrai. Ce n'est
qu'un raccourci : la page `/admin` doit revérifier côté serveur.

**Pages publiques** — `src/app/(public)/layout.tsx` fournit `PublicHeader` + `<main id="contenu">` + `PublicFooter`.
Une page publique (connexion, pages légales) met son contenu dans un conteneur
`mx-auto max-w-3xl px-4 py-10 sm:px-6` (texte long : `max-w-prose`).

---

## 8. Accessibilité (non négociable)

- **Contraste** : rester dans les tokens (§ 3.5). Jamais d'information portée par la couleur seule
  (une catégorie a toujours son libellé, une erreur son texte et son icône).
- **Clavier** : tout est atteignable au clavier, dans l'ordre visuel. Focus visible partout
  (anneau 3 px `ring`, déjà en base) : ne jamais faire `outline-none` sans remplacement.
- **Lien d'évitement** « Aller au contenu » → `#contenu` (layout racine) ; `<main id="contenu">` fourni par les layouts.
- **Cibles** ≥ 44 × 44 px (boutons `md`, `IconButton md`, chips ; `tap-target` pour les petits éléments).
- **Noms accessibles** : `IconButton label`, `Dialog title`, `TabsNav label`, `RightRail label`, `Avatar name`.
  Une image de membre sans description : `alt=""` + contexte lu par `MediaGrid label`.
- **Titres** : un `h1` par page (`PageHeader`), puis `h2` (sections, cartes, rail), `h3`… sans sauter de niveau.
- **Formulaires** : `Field` (label + erreurs liées). Après un envoi en erreur, place le focus sur le premier champ invalide.
- **Annonces** : toasts en région live ; compteurs lus dans le nom des liens (« Messages, 2 conversations non lues »).
- **Mouvement** : rien qui clignote, pas d'autoplay vidéo, `prefers-reduced-motion` respecté.
- **Langue** : `lang="fr"` ; un texte dans une autre langue → `lang="en"` sur son élément.
- **Zoom** : rien ne casse à 200 % ni en 320 px de large ; pas de hauteur fixe sur du texte.

---

## 9. Ton éditorial et microcopie

### 9.1 La voix
- **Tutoiement**, toujours. Phrases courtes, mots simples, verbes d'action.
- **Chaleureux et motivant, jamais moqueur ni culpabilisant.** Chercher du travail est déjà assez dur :
  on ne rappelle pas l'échec (« toujours sans emploi ? »), on ne met pas la pression (« dépêche-toi »).
- **Concret** : on dit ce qui s'est passé et quoi faire maintenant. Pas de jargon (« erreur 500 », « requête »),
  pas de « Oups ! », pas de « Êtes-vous sûr ? ».
- Familier mais propre : « taff », « bons plans », « potes » oui ; argot appuyé, verlan, émojis dans l'interface non.
- **Écriture inclusive légère** : mot épicène d'abord (« membre », « personne »), sinon point médian (« ami·e »,
  « intéressé·e »). Jamais de « (e) ».
- Typographie française : espace insécable avant `: ; ! ? %` et dans « 21,0 % », apostrophe ’, guillemets « ».
  Marque : **Entre-Deux** dans les textes (le logo s'écrit en minuscules).
- Points d'exclamation : rarement, jamais dans une erreur.

### 9.2 Boutons et liens
Verbe + objet, qui dit exactement ce qui va se passer : « Poster », « Envoyer », « Rejoindre le groupe »,
« Ajouter en ami », « Supprimer le post », « Bloquer Lina », « Voir les offres ». Pas de « OK », « Valider »,
« Cliquer ici ». Le bouton d'annulation dit ce qu'on garde quand c'est utile : « Garder le post ».
Chargement : le verbe au participe + « … » (« Publication… », « Envoi… », « Enregistrement… »).

### 9.3 États vides (titre — texte — action)

| Écran | Titre | Texte | Action |
|---|---|---|---|
| Fil | Ton fil est encore calme | Ajoute des amis ou rejoins un groupe : leurs astuces et bons plans arriveront ici. | Trouver des gens |
| Bons plans (filtres) | Aucun bon plan avec ces filtres | Élargis ta recherche ou repasse plus tard : de nouvelles offres arrivent souvent. | Effacer les filtres |
| Messages | Pas encore de message | Écris à un·e ami·e pour lancer la discussion. | Voir mes amis |
| Amis | Pas encore d'amis ici | Cherche des gens de ta ville ou de ton secteur : on avance mieux à plusieurs. | Trouver des gens |
| Demandes d'ami | Aucune demande en attente | Quand quelqu'un voudra t'ajouter, ça s'affichera ici. | — |
| Notifications | Rien de neuf pour l'instant | On te prévient dès que quelqu'un réagit à tes posts ou t'écrit. | — |
| Groupes | Tu n'as rejoint aucun groupe | Les groupes réunissent des gens qui cherchent la même chose que toi. | Explorer les groupes |
| Mon profil (posts) | Tu n'as encore rien posté | Une question, une astuce, une victoire : ton premier post peut aider quelqu'un. | Poster |
| Profil d'un membre | Lina n'a encore rien posté | — | — |
| Recherche | Aucun résultat pour « boulangerie » | Vérifie l'orthographe ou essaie un mot plus large. | — |

### 9.4 Erreurs
Structure : **ce qui s'est passé** (titre court) + **quoi faire** (une phrase). Jamais la faute de la personne.

| Situation | Message |
|---|---|
| Échec générique (réseau, serveur) | « Ça n'a pas marché » — « Vérifie ta connexion et réessaie dans un instant. » |
| Champ requis | « Indique une ville pour voir les offres près de chez toi. » |
| Pseudo pris | « Ce pseudo est déjà pris. Essaie lina_b2 ou lina_lyon. » |
| Format de pseudo | « 3 à 20 caractères : lettres minuscules, chiffres ou _. » |
| Fichier trop lourd | « Cette vidéo dépasse 50 Mo. Choisis-en une plus courte. » |
| Format refusé | « Ce type de fichier n'est pas accepté. Choisis une photo ou une vidéo. » |
| Trop d'envois (limite de débit) | « Tu vas un peu vite. Attends quelques minutes avant de reposter. » |
| Compte suspendu | « Ton compte est suspendu jusqu'au 12 déc. Tu peux toujours lire la décision et télécharger tes données. » |
| Session expirée | « Ta session a expiré. Reconnecte-toi pour continuer. » |
| Contenu introuvable (404) | « Cette page n'existe pas (ou plus) » — « Le lien est peut-être cassé ou le contenu a été supprimé. » — « Retour au fil » |
| Hors ligne | « Tu es hors ligne. On réessaie dès que la connexion revient. » |

### 9.5 Confirmations (`ConfirmDialog`)

| Action | Titre | Description | Bouton |
|---|---|---|---|
| Supprimer un post | Supprimer ce post ? | Il disparaîtra pour tout le monde, avec ses commentaires. Impossible de revenir en arrière. | Supprimer le post / Garder le post |
| Bloquer | Bloquer Lina ? | Elle ne pourra plus voir ton profil ni t'écrire. Elle ne sera pas prévenue. | Bloquer Lina |
| Retirer un ami | Retirer Yanis de tes amis ? | Vous ne verrez plus vos posts réservés aux amis. Il ne sera pas prévenu. | Retirer de mes amis |
| Quitter un groupe | Quitter « Prépa entretiens » ? | Tu ne verras plus les messages du groupe. | Quitter le groupe |
| Supprimer son compte | Supprimer ton compte ? | Tes posts, messages et photos seront effacés définitivement. Pense à télécharger tes données avant. | Supprimer mon compte |

### 9.6 Toasts de succès
Courts, au passé, sans point final : « Post publié », « Demande envoyée », « Lien copié »,
« Modifications enregistrées », « Tu as rejoint le groupe ». Avec annulation si possible :
« Post supprimé » + action « Annuler ». Signalement : « Signalement envoyé » — « Merci. L'équipe de
modération va regarder ; tu seras prévenu·e de la décision. »

### 9.7 Aides et onboarding
Expliquer **pourquoi** on demande une info : « Ta ville sert à te montrer les bons plans près de chez toi.
Elle reste visible seulement par tes amis. » (à adapter à la règle réelle de visibilité). Toujours dire
ce qui est facultatif. Jamais de faux chiffres, faux avis ou faux témoignages, nulle part.
