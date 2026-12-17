// Propriétaire : MOBILE-SOCIAL
/**
 * Photo d'un message en plein écran (pincer pour zoomer : ScrollView natif d'iOS), bouton
 * « Fermer ». Comme la Lightbox du site.
 */
import { Image } from 'expo-image'
import X from 'lucide-react-native/icons/x'
import { Modal, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { brand, space } from '@/theme'
import { IconButton } from '@/ui'

export function ImageViewer({ url, label, onClose }: { url: string | null; label: string; onClose: () => void }) {
  const { width, height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  return (
    <Modal visible={url !== null} animationType="fade" presentationStyle="overFullScreen" transparent onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root} accessibilityViewIsModal>
        {url ? (
          <ScrollView
            style={StyleSheet.absoluteFill}
            contentContainerStyle={{ width, height }}
            maximumZoomScale={4}
            minimumZoomScale={1}
            centerContent
            showsHorizontalScrollIndicator={false}
            showsVerticalScrollIndicator={false}
          >
            <Image source={{ uri: url }} style={{ width, height }} contentFit="contain" accessibilityLabel={label} accessible />
          </ScrollView>
        ) : null}
        <View style={[styles.close, { top: insets.top + space[2] }]}>
          <IconButton icon={X} accessibilityLabel="Fermer la photo" variant="filled" onPress={onClose} testID="image-viewer-close" />
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: brand.night },
  close: { position: 'absolute', right: space[4] },
})
