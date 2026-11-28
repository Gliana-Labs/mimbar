/**
 * Help & support (from Me): write to the Gliana Labs team without leaving the app. Messages go through the GlianaAI
 * gateway's contact relay (POST https://api.glianalabs.com/v1/contact) to the team's Telegram; replies come back to the
 * same conversation (GET /v1/contact/<conv>), polled while this screen is open. The conversation id lives on this
 * phone only (AsyncStorage). Email and community links sit below.
 */
import { useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import { router } from 'expo-router'
import { openURL } from 'expo-linking'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { Body, Card, GameButton, Label, Small, s } from '../features/mimbar/ui/kit'
import { c, f } from '../features/mimbar/ui/theme'

const RELAY = 'https://api.glianalabs.com/v1/contact'
const KEY = 'mimbar:support:conv'
/** Where else to reach the team and the community. */
const LINKS: { label: string; url: string }[] = [
  { label: '💬 Discord: Gliana Labs server', url: 'https://discord.gg/uZVBYsEww' },
  { label: '✈️ Telegram: Gliana Labs group', url: 'https://t.me/glianalabs' },
  { label: '✉️ contact@glianalabs.com', url: 'mailto:contact@glianalabs.com?subject=Mimbar' },
]

type Msg = { from: 'visitor' | 'team'; text: string; at: number }

export default function SupportScreen() {
  const insets = useSafeAreaInsets()
  const { account } = useMobileWallet()
  const [conv, setConv] = useState<string | null>(null)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [text, setText] = useState('')
  const [contact, setContact] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // The conversation from an earlier visit, then its messages every 10 seconds while the screen is open.
  useEffect(() => {
    void AsyncStorage.getItem(KEY).then(setConv)
  }, [])
  useEffect(() => {
    if (!conv) return
    const load = () =>
      fetch(`${RELAY}/${conv}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { msgs?: Msg[] } | null) => j?.msgs && setMsgs(j.msgs))
        .catch(() => undefined)
    void load()
    const t = setInterval(load, 10_000)
    return () => clearInterval(t)
  }, [conv])

  const send = async () => {
    const message = text.trim()
    if (message.length < 3) return
    setBusy(true)
    setError(null)
    try {
      const r = await fetch(RELAY, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message: account ? `${message}\n\n(Mimbar app · wallet ${account.address})` : message, contact: contact.trim() || undefined, conv: conv ?? undefined, page: 'Mimbar app' }),
      })
      const j = (await r.json().catch(() => ({}))) as { conv?: string; detail?: string }
      if (!r.ok || !j.conv) throw new Error(j.detail ?? 'Could not send. Try email instead.')
      if (j.conv !== conv) {
        setConv(j.conv)
        await AsyncStorage.setItem(KEY, j.conv)
      }
      setMsgs((m) => [...m, { from: 'visitor', text: message, at: Date.now() }])
      setText('')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingTop: insets.top + 10, gap: 14, paddingBottom: 60, backgroundColor: c.bg, flexGrow: 1 }}>
      <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
        <Text style={{ fontFamily: f.black, fontSize: 28, color: c.ink }}>‹</Text>
      </Pressable>
      <Text style={{ fontFamily: f.black, fontSize: 28, color: c.ink }}>💬 Help & support</Text>
      <Body>Something broken, a question, or an idea? Write to the Gliana Labs team. Replies show up here.</Body>

      {msgs.length ? (
        <View style={{ gap: 8 }}>
          {msgs.map((m, i) => (
            <View key={i} style={{ alignSelf: m.from === 'visitor' ? 'flex-end' : 'flex-start', maxWidth: '85%', padding: 12, borderRadius: 18, backgroundColor: m.from === 'visitor' ? c.hostSoft : '#fff', borderWidth: 3, borderColor: m.from === 'visitor' ? c.host : c.line }}>
              <Small style={{ fontFamily: f.bold }}>{m.from === 'visitor' ? 'You' : 'Gliana Labs'}</Small>
              <Body>{m.text.replace(/\n\n\(Mimbar app · wallet [^)]+\)$/, '')}</Body>
            </View>
          ))}
        </View>
      ) : null}

      <Card style={{ gap: 10 }}>
        <TextInput value={text} onChangeText={setText} maxLength={2000} multiline placeholder="Your message" placeholderTextColor={c.muted} style={[s.input, { minHeight: 100, textAlignVertical: 'top' }]} />
        {!conv ? <TextInput value={contact} onChangeText={setContact} maxLength={200} autoCapitalize="none" placeholder="Email or Telegram, for a reply outside the app (optional)" placeholderTextColor={c.muted} style={s.input} /> : null}
        <GameButton label={busy ? 'Sending…' : 'Send'} busy={busy} disabled={text.trim().length < 3} onPress={() => void send()} />
        {error ? <Body style={{ color: c.red }}>{error}</Body> : null}
        {busy ? <ActivityIndicator color={c.host} /> : null}
      </Card>

      <Label>Other ways</Label>
      {LINKS.map((l) => (
        <Pressable key={l.url} onPress={() => void openURL(l.url)} accessibilityRole="link">
          <Card style={{ paddingVertical: 14 }}>
            <Text style={{ fontFamily: f.bold, color: c.hostDeep }}>{l.label}</Text>
          </Card>
        </Pressable>
      ))}
    </KeyboardAwareScrollView>
  )
}
