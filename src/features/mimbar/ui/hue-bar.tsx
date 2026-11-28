import { useState } from 'react'
import { View } from 'react-native'
import * as Haptics from 'expo-haptics'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'
import { hslHex, hueOf } from './colour'

/**
 * A rainbow bar: drag (or tap) anywhere along it to pick a hue. Saturation and lightness are fixed to the candy
 * range, so every pick looks like a Mimbar blob and stays readable on the cream background and the 3D stage.
 */
const STOPS = [0, 30, 60, 90, 120, 160, 200, 240, 280, 320, 360]

export function HueBar({ value, onChange, height = 44 }: { value: string; onChange: (hex: string) => void; height?: number }) {
  const [width, setWidth] = useState(0)
  const [lastStep, setLastStep] = useState(-1)
  const hue = hueOf(value)
  const pick = (x: number) => {
    if (!width) return
    const h = Math.max(0, Math.min(359, (x / width) * 360))
    // A little tick every 30 degrees, like a dial.
    const step = Math.floor(h / 30)
    if (step !== lastStep) {
      setLastStep(step)
      void Haptics.selectionAsync()
    }
    onChange(hslHex(h))
  }
  const thumb = height + 8
  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => pick(e.nativeEvent.locationX)}
      onResponderMove={(e) => pick(e.nativeEvent.locationX)}
      accessibilityRole="adjustable"
      accessibilityLabel="Colour"
      accessibilityValue={{ min: 0, max: 360, now: Math.round(hue) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => onChange(hslHex((hue + (e.nativeEvent.actionName === 'increment' ? 20 : 340)) % 360))}
      style={{ height: thumb, justifyContent: 'center' }}
    >
      <View pointerEvents="none" style={{ height, borderRadius: height / 2, overflow: 'hidden', borderWidth: 3, borderColor: '#fff' }}>
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id="hue" x1="0" y1="0" x2="1" y2="0">
              {STOPS.map((h) => (
                <Stop key={h} offset={h / 360} stopColor={hslHex(h)} />
              ))}
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#hue)" />
        </Svg>
      </View>
      {width ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: Math.max(0, Math.min(width - thumb, (hue / 360) * width - thumb / 2)),
            width: thumb,
            height: thumb,
            borderRadius: thumb / 2,
            backgroundColor: value,
            borderWidth: 5,
            borderColor: '#fff',
            shadowColor: '#2D2150',
            shadowOpacity: 0.25,
            shadowRadius: 6,
            shadowOffset: { width: 0, height: 3 },
            elevation: 5,
          }}
        />
      ) : null}
    </View>
  )
}
