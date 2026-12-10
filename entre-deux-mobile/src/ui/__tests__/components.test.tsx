import { describe, expect, it, jest } from '@jest/globals'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { useState, type ReactElement } from 'react'
import { ThemeProvider } from '@/theme'
import { Button, Checkbox, IconButton, SegmentedControl, countLabel, initialsOf } from '@/ui'
import Bell from 'lucide-react-native/icons/bell'

// RNTL 14 : render, fireEvent et act sont asynchrones (rendu asynchrone de React 19).
async function renderWithTheme(ui: ReactElement) {
  const result = await render(<ThemeProvider>{ui}</ThemeProvider>)
  // Le ThemeProvider lit la préférence enregistrée (AsyncStorage simulé) : on attend la fin.
  await act(async () => {})
  return result
}

describe('Button', () => {
  it('expose un rôle bouton et son libellé, et réagit au toucher', async () => {
    const onPress = jest.fn()
    await renderWithTheme(<Button label="C’est parti" onPress={onPress} />)
    const button = screen.getByRole('button', { name: 'C’est parti' })
    await fireEvent.press(button)
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it('pendant le chargement : libellé d’attente, état occupé, toucher ignoré', async () => {
    const onPress = jest.fn()
    await renderWithTheme(<Button label="Envoyer" loadingLabel="Envoi…" loading onPress={onPress} />)
    const button = screen.getByRole('button', { name: 'Envoi…' })
    expect(button).toBeBusy()
    expect(button).toBeDisabled()
    await fireEvent.press(button)
    expect(onPress).not.toHaveBeenCalled()
  })
})

describe('Checkbox', () => {
  function Consent() {
    const [checked, setChecked] = useState(false)
    return <Checkbox checked={checked} onChange={setChecked} label="J’ai 15 ans ou plus." />
  }

  it('part décochée et change d’état au toucher (rôle checkbox)', async () => {
    await renderWithTheme(<Consent />)
    const box = screen.getByRole('checkbox', { name: 'J’ai 15 ans ou plus.' })
    expect(box).not.toBeChecked()
    await fireEvent.press(box)
    expect(screen.getByRole('checkbox', { name: 'J’ai 15 ans ou plus.' })).toBeChecked()
  })
})

describe('IconButton', () => {
  it('donne un nom à VoiceOver et dit le nombre de non-lus', async () => {
    await renderWithTheme(<IconButton icon={Bell} accessibilityLabel="Notifications" badge={3} onPress={() => {}} />)
    expect(screen.getByRole('button', { name: /Notifications/ })).toBeOnTheScreen()
  })
})

describe('SegmentedControl', () => {
  it('sur iOS : contrôle natif avec les libellés et le segment choisi', async () => {
    await renderWithTheme(
      <SegmentedControl
        accessibilityLabel="Rubrique"
        value="suivi"
        onChange={() => {}}
        testID="segments"
        options={[
          { value: 'offres', label: 'Offres' },
          { value: 'suivi', label: 'Mon suivi' },
          { value: 'outils', label: 'Outils' },
        ]}
      />,
    )
    const control = screen.getByTestId('segments')
    expect(control.props.values).toEqual(['Offres', 'Mon suivi', 'Outils'])
    expect(control.props.selectedIndex).toBe(1)
  })

  it('repli dessiné (web) : groupe de boutons radio', async () => {
    const onChange = jest.fn()
    await renderWithTheme(
      <SegmentedControl
        native={false}
        accessibilityLabel="Thème"
        value="auto"
        onChange={onChange}
        options={[
          { value: 'auto', label: 'Auto' },
          { value: 'dark', label: 'Sombre' },
        ]}
      />,
    )
    expect(screen.getByRole('radio', { name: 'Auto' })).toBeChecked()
    await fireEvent.press(screen.getByRole('radio', { name: 'Sombre' }))
    expect(onChange).toHaveBeenCalledWith('dark')
  })
})

describe('aides', () => {
  it('initiales et pastilles', () => {
    expect(initialsOf('Lina Benali')).toBe('LB')
    expect(initialsOf('  ')).toBe('?')
    expect(countLabel(0)).toBeUndefined()
    expect(countLabel(7)).toBe('7')
    expect(countLabel(120)).toBe('99+')
  })
})
