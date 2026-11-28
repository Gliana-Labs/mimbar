/**
 * Pick how much to boost (USDC): 0.50, 1, 2, 5 or your own amount (0.50 to 1000, the program's limits). Boosted rooms
 * and sponsors are ordered by how much was boosted, so a bigger boost sits higher.
 */
import { useState } from 'react'
import { Pressable, Text, TextInput, View } from 'react-native'
import { s } from './kit'
import { c, f } from './theme'

export const BOOST_MIN = 0.5
export const BOOST_MAX = 1000
const PRESETS = [0.5, 1, 2, 5]

export function BoostAmount({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [custom, setCustom] = useState('')
  const isPreset = PRESETS.includes(value) && !custom
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {PRESETS.map((v) => {
          const on = isPreset && value === v
          return (
            <Pressable key={v} onPress={() => { setCustom(''); onChange(v) }} accessibilityRole="radio" accessibilityState={{ selected: on }} style={{ flex: 1 }}>
              <View style={{ paddingVertical: 10, borderRadius: 14, borderWidth: 3, alignItems: 'center', borderColor: on ? c.goldDeep : c.line, backgroundColor: on ? c.goldSoft : '#fff' }}>
                <Text style={{ fontFamily: f.bold, color: on ? c.ink : c.ink2 }}>{v.toFixed(2)}</Text>
              </View>
            </Pressable>
          )
        })}
      </View>
      <TextInput
        value={custom}
        onChangeText={(t) => {
          const clean = t.replace(/[^0-9.]/g, '').slice(0, 7)
          setCustom(clean)
          const n = Number(clean)
          if (n >= BOOST_MIN && n <= BOOST_MAX) onChange(Math.round(n * 100) / 100)
        }}
        keyboardType="decimal-pad"
        placeholder="Or your own amount (0.50 to 1000)"
        placeholderTextColor={c.muted}
        style={s.input}
        accessibilityLabel="Your own boost amount in USDC"
      />
    </View>
  )
}
