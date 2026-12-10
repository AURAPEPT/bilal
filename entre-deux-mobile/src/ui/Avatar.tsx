import { Image } from 'expo-image'
import { useState } from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { avatarUrl } from '@/lib/avatar'
import { brand, fonts, squircleRadius, useTheme } from '@/theme'
import { hashString, initialsOf } from './helpers'
import { Text } from './Text'

/** Couleurs des initiales (comme le site : stickers + corail), choisies de façon stable. */
const HUES = [brand.sun, brand.mint, brand.sky, brand.lilac, brand.rose, brand.tangerine, brand.coral] as const

export type AvatarProps = {
  /** `avatar_path` (bucket public `avatars`) : l'URL publique est calculée ici. */
  path?: string | null
  /** Ou une URL déjà prête (photo locale pendant l'envoi, URL signée…). */
  uri?: string | null
  /** Nom affiché : initiales et texte lu par VoiceOver. */
  name: string
  /** Graine de la couleur (le pseudo, pour rester stable si le nom change). */
  seed?: string
  /** Côté en points (défaut 40). */
  size?: number
  /** Vrai (défaut) quand le nom est écrit juste à côté : VoiceOver ne lit pas l'avatar. */
  decorative?: boolean
  style?: StyleProp<ViewStyle>
}

/** Avatar « squircle » (rayon 35 %) : photo, sinon initiales sur une couleur sticker. */
export function Avatar({ path, uri, name, seed, size = 40, decorative = true, style }: AvatarProps) {
  const { colors } = useTheme()
  const source = uri ?? avatarUrl(path)
  const [failed, setFailed] = useState<string | null>(null)
  const showImage = Boolean(source) && source !== failed
  const radius = squircleRadius(size)
  return (
    <View
      accessible={!decorative}
      accessibilityRole={decorative ? undefined : 'image'}
      accessibilityLabel={decorative ? undefined : `Photo de ${name}`}
      accessibilityElementsHidden={decorative}
      importantForAccessibility={decorative ? 'no-hide-descendants' : 'yes'}
      style={[
        styles.base,
        { width: size, height: size, borderRadius: radius, backgroundColor: showImage ? colors.surface2 : HUES[hashString(seed ?? name) % HUES.length] },
        style,
      ]}
    >
      {showImage && source ? (
        <Image
          source={{ uri: source }}
          style={{ width: size, height: size }}
          contentFit="cover"
          transition={120}
          onError={() => setFailed(source)}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <Text
          style={{ fontFamily: fonts.display, fontSize: Math.round(size * 0.38), lineHeight: Math.round(size * 0.46), color: brand.stickerInk }}
          maxFontSizeMultiplier={1}
        >
          {initialsOf(name)}
        </Text>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  base: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
})
