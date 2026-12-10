import Svg, { Circle, G, Rect } from 'react-native-svg'
import { brand } from '@/theme'

/**
 * Symbole d'Entre-Deux (point, trait d'union, point), repris de src/components/ui/logo.tsx du
 * site : carré corail arrondi, motif encre indigo incliné.
 */
export function LogoMark({ size = 44, tilt = -6 }: { size?: number; tilt?: number }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      style={{ transform: [{ rotate: `${tilt}deg` }] }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Rect width={48} height={48} rx={15} fill={brand.coral} />
      <G rotation={-16} origin="24, 24" fill={brand.stickerInk}>
        <Circle cx={10} cy={24} r={4.5} />
        <Rect x={16.5} y={19.5} width={15} height={9} rx={4.5} />
        <Circle cx={38} cy={24} r={4.5} />
      </G>
    </Svg>
  )
}
