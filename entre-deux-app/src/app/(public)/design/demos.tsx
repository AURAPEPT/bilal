'use client'

import { useState } from 'react'
import { Flag, Link2, Pencil, Trash2, UserX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog, Dialog, Sheet } from '@/components/ui/dialog'
import { DropdownMenu } from '@/components/ui/dropdown-menu'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Chip, CATEGORY_ICONS, CATEGORY_LABELS, type PostCategory } from '@/components/ui/badge'
import { Tab, TabList, TabPanel, Tabs } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/components/ui/toast'

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Fenêtres, panneaux, confirmations, menus et toasts. */
export function OverlayDemos() {
  const [dialogOpen, setDialogOpen] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const { success, error, info, toast } = useToast()

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="secondary" onClick={() => setDialogOpen(true)}>
        Ouvrir une fenêtre
      </Button>
      <Button variant="secondary" onClick={() => setSheetOpen(true)}>
        Ouvrir un panneau
      </Button>
      <Button variant="danger" icon={Trash2} onClick={() => setConfirmOpen(true)}>
        Supprimer…
      </Button>
      <DropdownMenu
        label="Options du post"
        items={[
          { label: 'Copier le lien', icon: Link2, onSelect: () => success('Lien copié') },
          { label: 'Modifier', icon: Pencil, onSelect: () => info('Mode édition', 'Exemple de menu.') },
          { separator: true },
          { label: 'Signaler', icon: Flag, onSelect: () => info('Merci pour ton signalement', 'On regarde ça vite.') },
          { label: 'Bloquer Lina', icon: UserX, tone: 'danger', onSelect: () => error('Exemple', 'Action destructive (démo).') },
        ]}
      />
      <Button variant="ghost" onClick={() => success('Post publié', 'Il est visible dans le fil.')}>
        Toast succès
      </Button>
      <Button variant="ghost" onClick={() => error("Ça n'a pas marché", 'Vérifie ta connexion et réessaie dans un instant.')}>
        Toast erreur
      </Button>
      <Button
        variant="ghost"
        onClick={() =>
          toast({ title: 'Post supprimé', description: 'Il a disparu du fil.', action: { label: 'Annuler', onClick: () => info('Post restauré') } })
        }
      >
        Toast + action
      </Button>

      <Dialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title="Nouveau groupe de discussion"
        description="Donne-lui un nom, tu pourras inviter des amis juste après."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialogOpen(false)}>
              Annuler
            </Button>
            <Button
              onClick={() => {
                setDialogOpen(false)
                success('Groupe créé', 'Invite tes amis pour lancer la discussion.')
              }}
            >
              Créer le groupe
            </Button>
          </>
        }
      >
        <Field label="Nom du groupe" hint="50 caractères maximum" required>
          <Input name="title" maxLength={50} placeholder="Ex. Prépa entretiens" />
        </Field>
      </Dialog>

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen} title="Filtrer les bons plans" description="Choisis ce qui t’intéresse.">
        <div className="flex flex-wrap gap-2">
          <Chip selected tone="cdi">
            CDI
          </Chip>
          <Chip tone="alternance">Alternance</Chip>
          <Chip tone="interim">Intérim</Chip>
          <Chip tone="saisonnier">Saisonnier</Chip>
          <Chip tone="cdd">CDD</Chip>
        </div>
        <Field label="Ville" className="mt-5" optional>
          <Input placeholder="Ex. Lyon" />
        </Field>
        <Button block className="mt-6" onClick={() => setSheetOpen(false)}>
          Voir les offres
        </Button>
      </Sheet>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Supprimer ce post ?"
        description="Il disparaîtra pour tout le monde, avec ses commentaires. Impossible de revenir en arrière."
        confirmLabel="Supprimer le post"
        cancelLabel="Garder le post"
        onConfirm={async () => {
          await wait(900)
          success('Post supprimé')
        }}
      />
    </div>
  )
}

/** Onglets ARIA + filtres de catégorie (boutons bascule). */
export function TabsDemo() {
  const [categories, setCategories] = useState<PostCategory[]>(['tip'])
  const toggle = (category: PostCategory) =>
    setCategories((list) => (list.includes(category) ? list.filter((c) => c !== category) : [...list, category]))

  return (
    <Tabs defaultValue="posts">
      <TabList label="Contenu du profil">
        <Tab value="posts">Posts</Tab>
        <Tab value="offres" count={3}>
          Bons plans
        </Tab>
        <Tab value="groupes">Groupes</Tab>
      </TabList>
      <TabPanel value="posts" className="mt-4">
        <div role="group" aria-label="Filtrer par catégorie" className="flex flex-wrap gap-2">
          {(Object.keys(CATEGORY_LABELS) as PostCategory[]).map((category) => (
            <Chip
              key={category}
              tone={category}
              icon={CATEGORY_ICONS[category]}
              selected={categories.includes(category)}
              onClick={() => toggle(category)}
            >
              {CATEGORY_LABELS[category]}
            </Chip>
          ))}
        </div>
      </TabPanel>
      <TabPanel value="offres" className="mt-4">
        <p className="text-muted">Les bons plans partagés par ce membre apparaissent ici.</p>
      </TabPanel>
      <TabPanel value="groupes" className="mt-4">
        <p className="text-muted">Les communautés publiques de ce membre.</p>
      </TabPanel>
    </Tabs>
  )
}

/** Zone de texte contrôlée avec compteur. */
export function ComposerDemo() {
  const [value, setValue] = useState('')
  return (
    <Field label="Ton message" hint="Reste bienveillant·e : on est tous passés par là.">
      <Textarea
        value={value}
        onChange={(event) => setValue(event.target.value)}
        maxLength={1000}
        showCount
        rows={3}
        placeholder="Une astuce, une question, un coup de mou…"
      />
    </Field>
  )
}
