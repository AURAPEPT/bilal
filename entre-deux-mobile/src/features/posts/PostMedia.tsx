/**
 * Médias d'un post : 1 à 4 photos en grille (touchées : visionneuse plein écran) ou 1 vidéo
 * (expo-video, commandes natives, pas de lecture automatique). Comme MediaGrid du site.
 * Les URL sont signées (bucket privé `post-media`, 1 h).
 * Propriétaire : MOBILE-FIL.
 */
import { useEvent } from 'expo'
import { Image } from 'expo-image'
import { useVideoPlayer, VideoView } from 'expo-video'
import ImageOff from 'lucide-react-native/icons/image-off'
import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import type { PostMediaView } from '@/shared/posts/types'
import { brand, radii, space, useTheme } from '@/theme'
import { Text } from '@/ui'
import { MediaViewer } from './MediaViewer'

/** Ratio largeur/hauteur borné entre 4:5 (portrait) et 1,91:1 (paysage), comme le site. */
export function mediaRatio(item: Pick<PostMediaView, 'width' | 'height'>, fallback: number): number {
  if (!item.width || !item.height) return fallback
  return Math.min(Math.max(item.width / item.height, 0.8), 1.91)
}

function Unavailable({ ratio }: { ratio?: number }) {
  const { colors } = useTheme()
  return (
    <View
      style={[styles.unavailable, { backgroundColor: colors.surface2 }, ratio ? { aspectRatio: ratio } : styles.fill]}
      accessible
      accessibilityLabel="Média indisponible"
    >
      <ImageOff color={colors.muted} size={24} aria-hidden />
      <Text variant="meta">Média indisponible</Text>
    </View>
  )
}

function PostVideo({ item, label }: { item: PostMediaView; label: string }) {
  const player = useVideoPlayer(item.url, (p) => {
    p.loop = false
  })
  const { status } = useEvent(player, 'statusChange', { status: player.status })
  const ratio = mediaRatio(item, 16 / 9)
  if (status === 'error') return <Unavailable ratio={ratio} />
  return (
    <View style={[styles.video, { aspectRatio: ratio }]}>
      <VideoView
        player={player}
        nativeControls
        contentFit="contain"
        allowsPictureInPicture={false}
        style={styles.fill}
        accessibilityLabel={label}
      />
    </View>
  )
}

export type PostMediaProps = {
  media: PostMediaView[]
  /** Contexte lu avec chaque média, ex. « Photo de Lina ». */
  authorName: string
}

export function PostMedia({ media, authorName }: PostMediaProps) {
  const { colors } = useTheme()
  const [viewerIndex, setViewerIndex] = useState<number | null>(null)
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set())

  const video = media.find((item) => item.kind === 'video')
  if (video) {
    return (
      <View style={[styles.frame, { borderColor: colors.line }]}>
        <PostVideo item={video} label={`Vidéo de ${authorName}`} />
      </View>
    )
  }

  const images = media.filter((item) => item.kind === 'image').slice(0, 4)
  const n = images.length
  if (n === 0) return null

  const tile = (image: PostMediaView, index: number, style: object) =>
    failed.has(image.url) ? (
      <View key={image.id} style={style}>
        <Unavailable />
      </View>
    ) : (
      <Pressable
        key={image.id}
        accessibilityRole="imagebutton"
        accessibilityLabel={`Agrandir : photo de ${authorName}${n > 1 ? ` (${index + 1} sur ${n})` : ''}`}
        onPress={() => setViewerIndex(index)}
        style={({ pressed }) => [style, pressed ? styles.pressed : null]}
      >
        <Image
          source={{ uri: image.url }}
          style={styles.fill}
          contentFit="cover"
          transition={150}
          recyclingKey={image.id}
          accessibilityIgnoresInvertColors
          onError={() => setFailed((previous) => new Set(previous).add(image.url))}
        />
      </Pressable>
    )

  let grid
  if (n === 1) {
    grid = tile(images[0], 0, { width: '100%', aspectRatio: mediaRatio(images[0], 4 / 3) })
  } else if (n === 2) {
    grid = (
      <View style={[styles.row, styles.multi]}>
        {tile(images[0], 0, styles.cell)}
        {tile(images[1], 1, styles.cell)}
      </View>
    )
  } else if (n === 3) {
    grid = (
      <View style={[styles.row, styles.multi]}>
        {tile(images[0], 0, styles.cell)}
        <View style={[styles.column, styles.cell]}>
          {tile(images[1], 1, styles.cell)}
          {tile(images[2], 2, styles.cell)}
        </View>
      </View>
    )
  } else {
    grid = (
      <View style={[styles.column, styles.multi]}>
        <View style={[styles.row, styles.cell]}>
          {tile(images[0], 0, styles.cell)}
          {tile(images[1], 1, styles.cell)}
        </View>
        <View style={[styles.row, styles.cell]}>
          {tile(images[2], 2, styles.cell)}
          {tile(images[3], 3, styles.cell)}
        </View>
      </View>
    )
  }

  return (
    <>
      <View style={[styles.frame, { borderColor: colors.line, backgroundColor: colors.line }]}>{grid}</View>
      <MediaViewer
        images={images.map((image) => image.url)}
        index={viewerIndex}
        onClose={() => setViewerIndex(null)}
        label={`Photo de ${authorName}`}
      />
    </>
  )
}

const GAP = 2

const styles = StyleSheet.create({
  frame: { borderRadius: radii.card - 8, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  fill: { flex: 1, width: '100%', height: '100%' },
  multi: { width: '100%', aspectRatio: 4 / 3, gap: GAP },
  row: { flexDirection: 'row', gap: GAP },
  column: { flexDirection: 'column', gap: GAP },
  cell: { flex: 1 },
  pressed: { opacity: 0.85 },
  video: { width: '100%', backgroundColor: brand.night },
  unavailable: { alignItems: 'center', justifyContent: 'center', gap: space[2], minHeight: 120 },
})
