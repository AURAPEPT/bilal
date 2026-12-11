import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import type { ReactElement } from 'react'
import type { OfferView } from '@/shared/offers/types'
import { ThemeProvider } from '@/theme'
import { ActionSheetProvider, ToastProvider } from '@/ui'
import type { OfferFormValues } from '../offerForm'
import { offerKeys } from '../keys'
import { NewOfferForm } from '../NewOfferForm'
import { OfferCard } from '../OfferCard'

const mockSetInterest = jest.fn<(userId: string, offerId: string, interested: boolean) => Promise<void>>()
const mockCreateOffer = jest.fn<(userId: string, values: OfferFormValues) => Promise<string>>()
const mockBack = jest.fn()
const mockImpact = jest.fn<() => Promise<void>>(async () => undefined)
let mockSuspended = false

jest.mock('../api', () => ({
  ...jest.requireActual<typeof import('../api')>('../api'),
  setOfferInterest: (userId: string, offerId: string, interested: boolean) => mockSetInterest(userId, offerId, interested),
  createOffer: (userId: string, values: OfferFormValues) => mockCreateOffer(userId, values),
}))
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { id: 'moi' }, profile: null, isSuspended: mockSuspended }) }))
jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn(), navigate: jest.fn(), back: mockBack, canGoBack: () => true, replace: jest.fn() }),
}))
jest.mock('expo-haptics', () => ({
  notificationAsync: () => Promise.resolve(),
  impactAsync: () => mockImpact(),
  selectionAsync: () => Promise.resolve(),
  NotificationFeedbackType: { Success: 'success', Error: 'error' },
  ImpactFeedbackStyle: { Light: 'light' },
}))
jest.mock('react-native-safe-area-context', () => jest.requireActual<{ default: unknown }>('react-native-safe-area-context/jest/mock').default)

const OFFER: OfferView = {
  id: '0b6f5d1e-6c4f-4a57-9d7e-1f2a3b4c5d6e',
  contract: 'cdd',
  title: 'Vendeur·se en boulangerie',
  company: 'Boulangerie Martin',
  city: 'Lyon',
  salary: null,
  url: null,
  url_domain: null,
  description: 'Vente et accueil.',
  contact: null,
  created_at: new Date(Date.now() - 2 * 3_600_000).toISOString(),
  expires_at: new Date(Date.now() + 20 * 86_400_000).toISOString(),
  interest_count: 2,
  interested_by_me: false,
  is_mine: false,
  author: null,
}

async function renderWithProviders(ui: ReactElement, client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } })) {
  const result = await render(
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <ToastProvider>
          <ActionSheetProvider>{ui}</ActionSheetProvider>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  )
  await act(async () => {})
  return result
}

/** Carte branchée sur le cache, comme dans la liste. */
function CachedCard() {
  const { data } = useQuery<OfferView | null>({ queryKey: offerKeys.detail(OFFER.id), queryFn: () => null, enabled: false })
  return data ? <OfferCard offer={data} favorite={false} onToggleFavorite={() => {}} onOpenMenu={() => {}} /> : null
}

beforeEach(() => {
  mockSuspended = false
  mockSetInterest.mockReset().mockResolvedValue(undefined)
  mockCreateOffer.mockReset().mockResolvedValue('nouvelle-offre')
})

describe('OfferCard', () => {
  it('affiche contrat, titre, entreprise, ville et compteur', async () => {
    await renderWithProviders(<OfferCard offer={OFFER} favorite onToggleFavorite={() => {}} onOpenMenu={() => {}} />)
    expect(screen.getByText('Vendeur·se en boulangerie')).toBeTruthy()
    expect(screen.getByText('Boulangerie Martin')).toBeTruthy()
    expect(screen.getByText('Lyon')).toBeTruthy()
    expect(screen.getByText(/CDD/)).toBeTruthy()
    expect(screen.getByTestId(`offer-favorite-${OFFER.id}`).props.accessibilityState).toMatchObject({ checked: true })
  })

  it('« Je suis intéressé·e » : affichage immédiat, retour haptique, envoi au serveur', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity }, mutations: { gcTime: Infinity } } })
    client.setQueryData(offerKeys.detail(OFFER.id), OFFER)
    await renderWithProviders(<CachedCard />, client)
    const button = screen.getByTestId(`offer-interest-${OFFER.id}`)
    expect(button.props.accessibilityState).toMatchObject({ checked: false })
    await fireEvent.press(button)
    await act(async () => {})
    expect(screen.getByTestId(`offer-interest-${OFFER.id}`).props.accessibilityState).toMatchObject({ checked: true })
    expect(client.getQueryData<OfferView>(offerKeys.detail(OFFER.id))?.interest_count).toBe(3)
    expect(mockImpact).toHaveBeenCalledTimes(1)
    expect(mockSetInterest).toHaveBeenCalledWith('moi', OFFER.id, true)
  })

  it('refus du serveur : retour à l’état précédent', async () => {
    mockSetInterest.mockRejectedValue({ code: '42501', message: 'permission denied' })
    const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity }, mutations: { gcTime: Infinity } } })
    client.setQueryData(offerKeys.detail(OFFER.id), OFFER)
    await renderWithProviders(<CachedCard />, client)
    await fireEvent.press(screen.getByTestId(`offer-interest-${OFFER.id}`))
    await act(async () => {})
    expect(client.getQueryData<OfferView>(offerKeys.detail(OFFER.id))).toMatchObject({ interested_by_me: false, interest_count: 2 })
  })
})

describe('NewOfferForm', () => {
  async function fillValidForm() {
    await fireEvent.press(screen.getByTestId('new-offer-contract-cdi'))
    await fireEvent.changeText(screen.getByTestId('new-offer-title'), 'Vendeur·se')
    await fireEvent.changeText(screen.getByTestId('new-offer-company'), 'Boulangerie Martin')
    await fireEvent.changeText(screen.getByTestId('new-offer-city'), 'Lyon')
    await fireEvent.changeText(screen.getByTestId('new-offer-description'), 'Vente et accueil des clients.')
    await fireEvent.press(screen.getByTestId('new-offer-certify'))
  }

  it('champs manquants : messages du site, rien n’est envoyé', async () => {
    await renderWithProviders(<NewOfferForm />)
    await fireEvent.press(screen.getByTestId('new-offer-submit'))
    expect(screen.getByText('Vérifie les champs signalés.')).toBeTruthy()
    expect(screen.getByText('Coche la case pour certifier ton offre avant de la publier.')).toBeTruthy()
    expect(mockCreateOffer).not.toHaveBeenCalled()
  })

  it('texte refusé par le filtre de contenu : message clair, le formulaire reste rempli', async () => {
    mockCreateOffer.mockRejectedValue({ code: 'P0001', message: 'content_filtered' })
    await renderWithProviders(<NewOfferForm />)
    await fillValidForm()
    await fireEvent.press(screen.getByTestId('new-offer-submit'))
    await act(async () => {})
    expect(screen.getByTestId('new-offer-error')).toHaveTextContent('Ton texte contient un terme refusé par nos règles. Reformule-le.')
    expect(screen.getByTestId('new-offer-title').props.value).toBe('Vendeur·se')
    expect(mockBack).not.toHaveBeenCalled()
  })

  it('publication réussie : envoi des valeurs nettoyées, puis fermeture', async () => {
    await renderWithProviders(<NewOfferForm />)
    await fillValidForm()
    await fireEvent.press(screen.getByTestId('new-offer-submit'))
    await act(async () => {})
    expect(mockCreateOffer).toHaveBeenCalledWith('moi', expect.objectContaining({ contract: 'cdi', title: 'Vendeur·se', city: 'Lyon', salary: null, duration: 30 }))
    expect(mockBack).toHaveBeenCalled()
  })

  it('compte suspendu : pas de formulaire', async () => {
    mockSuspended = true
    await renderWithProviders(<NewOfferForm />)
    expect(screen.queryByTestId('new-offer-submit')).toBeNull()
    expect(screen.getByText(/Ton compte est suspendu/)).toBeTruthy()
  })
})
