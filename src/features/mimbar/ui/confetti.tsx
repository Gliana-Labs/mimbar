import { useEffect, useRef, useState } from 'react'
import { Animated, Dimensions, Easing, StyleSheet, View } from 'react-native'
import { c } from './theme'

const COLORS = [c.pro, c.contra, c.gold, c.host, c.mint]

/** A burst of falling confetti, for wins and claims. Pointer-transparent; mount it with a new `key` to replay. */
export function Confetti({ count = 46 }: { count?: number }) {
  const { width, height } = Dimensions.get('window')
  // Random once, at mount (state initialiser), not on every render.
  const [pieces] = useState(
    () =>
      Array.from({ length: count }, (_, i) => ({
        x: Math.random() * width,
        drift: (Math.random() - 0.5) * 120,
        delay: Math.random() * 400,
        spin: (Math.random() - 0.5) * 6,
        size: 8 + Math.random() * 8,
        color: COLORS[i % COLORS.length],
        round: Math.random() > 0.5,
        v: new Animated.Value(0),
      })),
  )
  const done = useRef(false)
  useEffect(() => {
    if (done.current) return
    done.current = true
    Animated.stagger(
      8,
      pieces.map((p) => Animated.timing(p.v, { toValue: 1, duration: 1800 + Math.random() * 900, delay: p.delay, easing: Easing.out(Easing.quad), useNativeDriver: true })),
    ).start()
  }, [pieces])
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {pieces.map((p, i) => (
        <Animated.View
          key={i}
          style={{
            position: 'absolute',
            left: p.x,
            top: -20,
            width: p.size,
            height: p.round ? p.size : p.size * 0.5,
            borderRadius: p.round ? p.size : 2,
            backgroundColor: p.color,
            opacity: p.v.interpolate({ inputRange: [0, 0.85, 1], outputRange: [1, 1, 0] }),
            transform: [
              { translateY: p.v.interpolate({ inputRange: [0, 1], outputRange: [0, height * 0.9] }) },
              { translateX: p.v.interpolate({ inputRange: [0, 1], outputRange: [0, p.drift] }) },
              { rotate: p.v.interpolate({ inputRange: [0, 1], outputRange: ['0rad', `${p.spin * 6}rad`] }) },
            ],
          }}
        />
      ))}
    </View>
  )
}
