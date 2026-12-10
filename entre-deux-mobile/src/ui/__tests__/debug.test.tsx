import { act, render, screen } from '@testing-library/react-native'
import { ThemeProvider } from '@/theme'
import { Button } from '@/ui'
it('debug', async () => {
  render(<ThemeProvider><Button label="X" onPress={() => {}} /></ThemeProvider>)
  await act(async () => {})
  screen.debug()
})
