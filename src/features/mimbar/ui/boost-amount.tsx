/**
 * Pick how much to boost (USDC): 0.50, 1, 2, 5 or your own amount (0.50 or more, no upper limit). Boosted rooms and
 * sponsors are ordered by how much was boosted, so a bigger boost sits higher. Above BOOST_CONFIRM the app asks first.
 */
import { useState } from 'react'
import { Alert, Modal, Pressable, Text, TextInput, View } from 'react-native'
import { GameButton, s } from './kit'
import { c, f } from './theme'

export const BOOST_MIN = 0.5
/** Boosts above this many USDC ask for a confirmation first (a typo guard, since there is no upper limit). */
export const BOOST_CONFIRM = 1000

/** Resolves true when the amount is small, or the player confirms a big one. */
export const confirmBoost = (amount: number) =>
  amount <= BOOST_CONFIRM
    ? Promise.resolve(true)
    : new Promise<boolean>((resolve) =>
        Alert.alert(`Boost ${amount.toFixed(2)} USDC?`, 'That is a big boost. Check the amount before your wallet opens.', [
          { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
          { text: `Boost ${amount.toFixed(2)}`, onPress: () => resolve(true) },
        ], { cancelable: true, onDismiss: () => resolve(false) }),
      )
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
          const clean = t.replace(/[^0-9.]/g, '').slice(0, 10)
          setCustom(clean)
          const n = Number(clean)
          if (n >= BOOST_MIN) onChange(Math.round(n * 100) / 100)
        }}
        keyboardType="decimal-pad"
        placeholder="Or your own amount (0.50 or more)"
        placeholderTextColor={c.muted}
        style={s.input}
        accessibilityLabel="Your own boost amount in USDC"
      />
    </View>
  )
}

/**
 * The boost sheet: opened from a ⚡ Boost button next to what is being boosted (a room, a sponsor listing), so the
 * amount is chosen right there. Big amounts are confirmed by the caller (confirmBoost) before the wallet opens.
 */
export function BoostSheet({
  title,
  note,
  balance,
  busy,
  retry,
  onClose,
  onBoost,
}: {
  /** What is being boosted, e.g. the room's topic or the sponsor's message; null hides the sheet. */
  title: string | null
  /** What the boost does for this target (rooms and sponsor listings differ). */
  note?: string
  balance: number
  busy: boolean
  /** A paid boost the server has not applied yet: the button retries it instead of paying again. */
  retry: boolean
  onClose: () => void
  onBoost: (amount: number) => void
}) {
  const [amount, setAmount] = useState(0.5)
  return (
    <Modal visible={title !== null} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(45,33,80,0.45)' }} onPress={onClose} accessibilityLabel="Close" />
      <View style={{ backgroundColor: c.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 36, gap: 12 }}>
        <Text style={{ fontFamily: f.black, fontSize: 22, color: c.ink }}>⚡ Boost</Text>
        <Text style={{ fontFamily: f.bold, color: c.ink2 }} numberOfLines={2}>{title ?? ''}</Text>
        <BoostAmount value={amount} onChange={setAmount} />
        <Text style={{ fontFamily: f.medium, fontSize: 13, color: c.muted }}>
          {note ?? 'On top for an hour, the biggest boost first.'} You have {balance.toFixed(2)} USDC.
        </Text>
        <GameButton
          label={busy ? 'Working…' : retry ? 'Send again (already paid)' : `Boost · ${amount.toFixed(2)} USDC`}
          busy={busy}
          disabled={!retry && balance < amount}
          color={c.gold}
          deep={c.goldDeep}
          textColor={c.ink}
          onPress={() => onBoost(amount)}
        />
      </View>
    </Modal>
  )
}

/**
 * A confirmation sheet in the app's style (instead of the plain system dialog), for actions that cannot be undone,
 * e.g. taking a sponsor listing down.
 */
export function ConfirmSheet({
  open,
  title,
  body,
  confirmLabel,
  danger,
  busy,
  onConfirm,
  onClose,
}: {
  open: boolean
  title: string
  body: string
  confirmLabel: string
  danger?: boolean
  busy?: boolean
  onConfirm: () => void
  onClose: () => void
}) {
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(45,33,80,0.45)' }} onPress={onClose} accessibilityLabel="Close" />
      <View style={{ backgroundColor: c.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 36, gap: 12 }}>
        <Text style={{ fontFamily: f.black, fontSize: 22, color: c.ink }}>{title}</Text>
        <Text style={{ fontFamily: f.medium, fontSize: 16, color: c.ink2, lineHeight: 22 }}>{body}</Text>
        <GameButton label={busy ? 'Working…' : confirmLabel} busy={busy} color={danger ? c.red : c.host} deep={danger ? '#B4123C' : c.hostDeep} onPress={onConfirm} />
        <GameButton label="Keep it" color="#fff" deep={c.line} textColor={c.ink} onPress={onClose} />
      </View>
    </Modal>
  )
}
