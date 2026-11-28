import { Pressable, Text, View } from 'react-native'
import { router } from 'expo-router'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { short } from '../data-access/mimbar-chain'
import { useLookOptions, useMyLook, useMyProfile } from '../data-access/use-mimbar-queries'
import { Blob } from './blob'
import { c, colorFor, f } from './theme'

/**
 * You, as you appear on stage: your character (colour, hat, skin…) and its stage name, from your profile. No name to
 * type when opening or joining a room; "Edit" goes to the character screen.
 */
export function MeOnStage() {
  const { account } = useMobileWallet()
  const look = useMyLook()
  const profile = useMyProfile()
  const options = useLookOptions()
  if (!account) return null
  const l = look.data
  // The voice that will speak: their own (on-chain) unless they picked a house voice in their character.
  const own = profile.data?.voice && !l?.useHouse ? profile.data.voice : null
  const voiceName = own ? own.name : options.data?.voices.find((v) => v.id === l?.voice)?.name
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Blob color={l?.color ?? colorFor(account.address)} size={44} hat={l?.hat} skin={l?.skin} eyes={l?.eyes} effect={l?.effect} bounce={false} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: f.bold, fontSize: 17, color: c.ink }}>{l?.name || short(account.address)}</Text>
        <Text style={{ fontFamily: f.medium, fontSize: 12, color: c.muted }}>{l?.name ? `Your character${voiceName ? ` · voice: ${voiceName}` : ''}` : 'No character yet: make one'}</Text>
      </View>
      <Pressable onPress={() => router.push('/character')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Edit my character">
        <Text style={{ fontFamily: f.black, color: c.host, fontSize: 15 }}>Edit ›</Text>
      </Pressable>
    </View>
  )
}
