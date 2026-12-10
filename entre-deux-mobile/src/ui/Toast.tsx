import CircleAlert from 'lucide-react-native/icons/circle-alert'
import CircleCheck from 'lucide-react-native/icons/circle-check'
import Info from 'lucide-react-native/icons/info'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AccessibilityInfo, Animated, Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { space, useReduceMotion, useTheme } from '@/theme'
import { GlassSurface } from './GlassSurface'
import { Text } from './Text'

export type ToastTone = 'info' | 'success' | 'danger'
export type ToastOptions = { message: string; tone?: ToastTone; /** Durée d'affichage en ms (défaut 3 500). */ duration?: number }

type ToastContextValue = { show: (options: ToastOptions | string) => void; hide: () => void }

const ToastContext = createContext<ToastContextValue | null>(null)

/**
 * Messages brefs (« Post publié », « Copié »). Une seule notification à la fois, en haut de
 * l'écran, sur une surface verre (repli opaque, voir GlassSurface). Toujours annoncée par
 * VoiceOver. Toucher la notification la ferme.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<(ToastOptions & { id: number }) | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const counter = useRef(0)

  const hide = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    setToast(null)
  }, [])

  const show = useCallback(
    (options: ToastOptions | string) => {
      const next = typeof options === 'string' ? { message: options } : options
      counter.current += 1
      if (timer.current) clearTimeout(timer.current)
      setToast({ ...next, id: counter.current })
      AccessibilityInfo.announceForAccessibility(next.message)
      timer.current = setTimeout(hide, next.duration ?? 3500)
    },
    [hide],
  )

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])

  const value = useMemo(() => ({ show, hide }), [show, hide])
  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast ? <ToastView key={toast.id} message={toast.message} tone={toast.tone ?? 'info'} onPress={hide} /> : null}
    </ToastContext.Provider>
  )
}

function ToastView({ message, tone, onPress }: { message: string; tone: ToastTone; onPress: () => void }) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const reduceMotion = useReduceMotion()
  const [progress] = useState(() => new Animated.Value(reduceMotion ? 1 : 0))
  useEffect(() => {
    if (reduceMotion) return
    Animated.spring(progress, { toValue: 1, useNativeDriver: true, speed: 18, bounciness: 4 }).start()
  }, [progress, reduceMotion])

  const Icon = tone === 'success' ? CircleCheck : tone === 'danger' ? CircleAlert : Info
  const iconColor = tone === 'success' ? colors.success : tone === 'danger' ? colors.danger : colors.ink
  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.host,
        { top: insets.top + space[2] },
        { opacity: progress, transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [-16, 0] }) }] },
      ]}
    >
      <Pressable accessibilityRole="alert" accessibilityLabel={message} accessibilityHint="Touche pour fermer" onPress={onPress}>
        <GlassSurface purpose="text" style={styles.toast}>
          <View style={styles.row}>
            <Icon color={iconColor} size={20} aria-hidden />
            <Text variant="bodyStrong" style={styles.text}>
              {message}
            </Text>
          </View>
        </GlassSurface>
      </Pressable>
    </Animated.View>
  )
}

export function useToast(): ToastContextValue {
  const value = useContext(ToastContext)
  if (!value) throw new Error('useToast() doit être utilisé sous <ToastProvider>.')
  return value
}

const styles = StyleSheet.create({
  host: { position: 'absolute', left: space[4], right: space[4], zIndex: 1000 },
  toast: { paddingHorizontal: space[4], paddingVertical: space[3], borderRadius: 22 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  text: { flex: 1 },
})
