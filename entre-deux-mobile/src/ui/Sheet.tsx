import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { ActionSheetIOS, Alert, Modal, Platform, Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { MIN_TOUCH, radii, space, useTheme } from '@/theme'
import { Divider } from './feedback'
import { Text } from './Text'

/* ---------- Panneau du bas (repli JS, contenu libre) ---------- */

export type SheetProps = {
  visible: boolean
  onClose: () => void
  title?: string
  message?: string
  children?: ReactNode
}

/**
 * Panneau qui monte du bas, en JS. Sur iPhone, préférer les présentations NATIVES :
 * - menus d'actions (signaler, bloquer, supprimer) : `useActionSheet()` (ActionSheetIOS) ;
 * - formulaire dans une feuille : route Expo Router avec
 *   `presentation: 'formSheet'` et `sheetAllowedDetents` (voir app/_layout.tsx, `mon-espace`).
 * Ce composant sert de repli (web) et pour un contenu qui n'a pas d'équivalent natif.
 */
export function Sheet({ visible, onClose, title, message, children }: SheetProps) {
  const { colors, shadows } = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.modalRoot}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Fermer"
          onPress={onClose}
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]}
        />
        <View
          accessibilityViewIsModal
          style={[
            styles.panel,
            { backgroundColor: colors.surface, borderColor: colors.line, paddingBottom: insets.bottom + space[4], boxShadow: shadows.pop },
          ]}
        >
          <View style={[styles.grabber, { backgroundColor: colors.lineStrong }]} />
          {title ? (
            <Text variant="heading" align="center">
              {title}
            </Text>
          ) : null}
          {message ? (
            <Text variant="meta" align="center">
              {message}
            </Text>
          ) : null}
          {children}
        </View>
      </View>
    </Modal>
  )
}

/* ---------- Menu d'actions (natif sur iOS) ---------- */

export type ActionSheetAction = {
  label: string
  onPress: () => void
  /** Affiché en rouge par iOS (supprimer, bloquer). */
  destructive?: boolean
}

export type ActionSheetOptions = {
  title?: string
  message?: string
  actions: ActionSheetAction[]
  /** Libellé du bouton d'annulation (défaut « Annuler »). */
  cancelLabel?: string
}

type ActionSheetContextValue = { showActionSheet: (options: ActionSheetOptions) => void }

const ActionSheetContext = createContext<ActionSheetContextValue | null>(null)

/** Fournit `useActionSheet()`. Monté une fois dans app/_layout.tsx. */
export function ActionSheetProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<ActionSheetOptions | null>(null)
  const { colors } = useTheme()

  const showActionSheet = useCallback((options: ActionSheetOptions) => {
    if (Platform.OS === 'ios') {
      const labels = [...options.actions.map((action) => action.label), options.cancelLabel ?? 'Annuler']
      const destructive = options.actions.flatMap((action, index) => (action.destructive ? [index] : []))
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: options.title,
          message: options.message,
          options: labels,
          cancelButtonIndex: labels.length - 1,
          destructiveButtonIndex: destructive.length > 0 ? destructive : undefined,
        },
        (index) => {
          if (index < options.actions.length) options.actions[index].onPress()
        },
      )
      return
    }
    setCurrent(options)
  }, [])

  const close = useCallback(() => setCurrent(null), [])
  const value = useMemo(() => ({ showActionSheet }), [showActionSheet])

  return (
    <ActionSheetContext.Provider value={value}>
      {children}
      <Sheet visible={current !== null} onClose={close} title={current?.title} message={current?.message}>
        <View style={styles.actions}>
          {current?.actions.map((action, index) => (
            <View key={action.label}>
              {index > 0 ? <Divider /> : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={action.label}
                onPress={() => {
                  close()
                  action.onPress()
                }}
                style={({ pressed }) => [styles.action, pressed && { backgroundColor: colors.surface2 }]}
              >
                <Text variant="bodyStrong" align="center" tone={action.destructive ? 'danger' : 'ink'}>
                  {action.label}
                </Text>
              </Pressable>
            </View>
          ))}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={current?.cancelLabel ?? 'Annuler'}
            onPress={close}
            style={({ pressed }) => [styles.action, styles.cancel, { backgroundColor: pressed ? colors.surface3 : colors.surface2 }]}
          >
            <Text variant="bodyStrong" align="center">
              {current?.cancelLabel ?? 'Annuler'}
            </Text>
          </Pressable>
        </View>
      </Sheet>
    </ActionSheetContext.Provider>
  )
}

/**
 * Menu d'actions : feuille d'actions NATIVE d'iOS (ActionSheetIOS), panneau `Sheet` ailleurs.
 *
 *   const { showActionSheet } = useActionSheet()
 *   showActionSheet({ actions: [{ label: 'Signaler', onPress: … }, { label: 'Bloquer', destructive: true, onPress: … }] })
 */
export function useActionSheet(): ActionSheetContextValue {
  const value = useContext(ActionSheetContext)
  if (!value) throw new Error('useActionSheet() doit être utilisé sous <ActionSheetProvider>.')
  return value
}

/* ---------- Confirmation ---------- */

export type ConfirmOptions = {
  title: string
  message?: string
  /** Libellé du bouton de confirmation (défaut « Confirmer »). */
  confirmLabel?: string
  cancelLabel?: string
  /** Action destructive : bouton rouge (style `destructive` d'iOS). */
  destructive?: boolean
}

/**
 * Demande de confirmation avec l'alerte NATIVE d'iOS (Alert). Renvoie vrai si la personne
 * confirme. Sur le web (tests), `window.confirm`.
 *
 *   if (await confirm({ title: 'Supprimer ce post ?', confirmLabel: 'Supprimer', destructive: true })) …
 */
export function confirm({ title, message, confirmLabel = 'Confirmer', cancelLabel = 'Annuler', destructive = false }: ConfirmOptions): Promise<boolean> {
  if (Platform.OS === 'web') {
    const ask = (globalThis as { confirm?: (text: string) => boolean }).confirm
    return Promise.resolve(ask ? ask(message ? `${title}\n\n${message}` : title) : false)
  }
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: cancelLabel, style: 'cancel', onPress: () => resolve(false) },
        { text: confirmLabel, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    )
  })
}

const styles = StyleSheet.create({
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  panel: {
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    borderWidth: 1,
    paddingHorizontal: space[4],
    paddingTop: space[2],
    gap: space[3],
  },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, marginBottom: space[2] },
  actions: { gap: space[2] },
  action: { minHeight: MIN_TOUCH + 8, justifyContent: 'center', borderRadius: radii.field, paddingHorizontal: space[4] },
  cancel: { marginTop: space[2] },
})
