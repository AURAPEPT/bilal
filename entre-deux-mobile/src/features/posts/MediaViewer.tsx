/**
 * Visionneuse plein écran des photos d'un post : glisser pour passer d'une photo à l'autre,
 * pincer pour zoomer (ScrollView natif d'iOS), bouton « Fermer ». Comme la Lightbox du site.
 * Propriétaire : MOBILE-FIL.
 */
import { Image } from 'expo-image'
import X from 'lucide-react-native/icons/x'
import { useState } from 'react'
import { FlatList, Modal, Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { brand, space } from '@/theme'
import { IconButton, Text } from '@/ui'

export type MediaViewerProps = {
  images: string[]
  /** Photo ouverte (null : visionneuse fermée). */
  index: number | null
  onClose: () => void
  label: string
}

export function MediaViewer({ images, index, onClose, label }: MediaViewerProps) {
  const { width, height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const [current, setCurrent] = useState(0)
  const visible = index !== null && images.length > 0

  return (
    <Modal
      visible={visible}
      animationType="fade"
      presentationStyle="overFullScreen"
      transparent
      onRequestClose={onClose}
      onShow={() => setCurrent(index ?? 0)}
      statusBarTranslucent
    >
      <View style={styles.root} accessibilityViewIsModal>
        {visible ? (
          <FlatList
            data={images}
            keyExtractor={(uri, i) => `${i}-${uri}`}
            horizontal
            pagingEnabled
            initialScrollIndex={Math.min(index ?? 0, images.length - 1)}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={(event) => setCurrent(Math.round(event.nativeEvent.contentOffset.x / width))}
            renderItem={({ item, index: i }) => (
              <ScrollView
                style={{ width, height }}
                contentContainerStyle={styles.page}
                maximumZoomScale={Platform.OS === 'ios' ? 3 : 1}
                minimumZoomScale={1}
                centerContent
                showsHorizontalScrollIndicator={false}
                showsVerticalScrollIndicator={false}
              >
                <Image
                  source={{ uri: item }}
                  style={{ width, height: height - insets.top - insets.bottom }}
                  contentFit="contain"
                  accessible
                  accessibilityLabel={images.length > 1 ? `${label} (${i + 1} sur ${images.length})` : label}
                />
              </ScrollView>
            )}
          />
        ) : null}
        <View style={[styles.bar, { top: insets.top + space[2] }]} pointerEvents="box-none">
          {images.length > 1 ? (
            <Text variant="bodyStrong" style={styles.counter} accessibilityLiveRegion="polite">
              {current + 1} / {images.length}
            </Text>
          ) : (
            <View />
          )}
          <IconButton icon={X} accessibilityLabel="Fermer" onPress={onClose} variant="filled" testID="media-viewer-close" />
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: brand.night },
  page: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  bar: { position: 'absolute', left: space[4], right: space[4], flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  counter: { color: brand.cream },
})
