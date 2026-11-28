import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import { useState } from 'react'
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native'
import { router } from 'expo-router'
import { useQueryClient } from '@tanstack/react-query'
import * as api from '../../features/mimbar/data-access/mimbar-api'
import { useMimbarConfig, useMode, useTopics } from '../../features/mimbar/data-access/use-mimbar-queries'
import { AppHeader } from '../../features/mimbar/ui/header'
import { QuickStart } from '../../features/mimbar/ui/quick-start'
import { Blob } from '../../features/mimbar/ui/blob'
import { Body, Card, Chip, GameButton, Label, Small, s } from '../../features/mimbar/ui/kit'
import { c, f } from '../../features/mimbar/ui/theme'

const TOPIC_COLORS = [
  { bg: c.hostSoft, accent: c.host, deep: c.hostDeep },
  { bg: c.proSoft, accent: c.pro, deep: c.proDeep },
  { bg: c.contraSoft, accent: c.contra, deep: c.contraDeep },
]

const openCreate = (t: api.Topic, mode = 'debate', side?: 'pro' | 'contra') =>
  router.push({ pathname: '/create', params: { topic: t.text, topicId: t.id, mode, ...(side ? { side } : {}) } })

/** Today: pick a show format (Debate, Roast, Courtroom, Pitch, Rap battle), then one of today's three prompts and a side. */
export default function Today() {
  const topics = useTopics()
  const config = useMimbarConfig()
  const [mode, setMode] = useState('debate')
  const md = useMode(mode)
  const list = (mode === 'debate' ? topics.data?.today : topics.data?.modes?.[mode]) ?? []
  const qc = useQueryClient()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const propose = async () => {
    setBusy(true)
    setMsg(null)
    try {
      const t = await api.addTopic(text.trim())
      setText('')
      await qc.invalidateQueries({ queryKey: ['mimbar', 'topics'] })
      openCreate(t)
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={{ flex: 1 }}>
      <AppHeader />
      <KeyboardAwareScrollView
        bottomOffset={24}
        contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 130 }}
        refreshControl={
          <RefreshControl refreshing={topics.isRefetching} onRefresh={() => void topics.refetch()} tintColor={c.host} />
        }
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 4 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: f.black, fontSize: 28, color: c.ink, lineHeight: 32 }}>
              Pick a battle.{'\n'}Your agent does the talking.
            </Text>
            <Small style={{ marginTop: 4 }}>
              Debate, roast, court, pitch, rap or forecast. Stake test SKR, the AI host (or the real price) decides, the crowd bets.
            </Small>
          </View>
          <Blob color={c.contra} size={70} mood="talk" mic />
        </View>

        <QuickStart />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
        >
          {(config.data?.modes ?? [api.DEBATE]).map((m) => {
            const on = m.id === mode
            return (
              <Pressable
                key={m.id}
                onPress={() => setMode(m.id)}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  paddingVertical: 10,
                  paddingHorizontal: 14,
                  borderRadius: 999,
                  borderWidth: 3,
                  borderColor: on ? c.host : c.line,
                  backgroundColor: on ? c.host : '#fff',
                }}
              >
                <Text style={{ fontSize: 18 }}>{m.emoji}</Text>
                <Text style={{ fontFamily: f.bold, fontSize: 15, color: on ? '#fff' : c.ink2 }}>{m.name}</Text>
              </Pressable>
            )
          })}
        </ScrollView>

        <Label>{`Today's ${md.noun}s`}</Label>
        {topics.isLoading ? <ActivityIndicator color={c.host} /> : null}
        {topics.isError ? <Body style={{ color: c.red }}>Could not reach the studio. Pull to retry.</Body> : null}
        {list.map((t, i) => {
          const col = TOPIC_COLORS[i % 3]
          return (
            <Pressable key={t.id} onPress={() => openCreate(t, mode)} accessibilityRole="button">
              <View
                style={{
                  backgroundColor: col.bg,
                  borderRadius: 28,
                  padding: 18,
                  borderWidth: 3,
                  borderColor: col.accent,
                  gap: 10,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Chip
                    label={i === 0 ? `⭐ ${md.emoji} HEADLINER` : `${md.noun.toUpperCase()} ${i + 1}`}
                    color="#fff"
                    bg={col.accent}
                  />
                </View>
                <Text style={{ fontFamily: f.bold, fontSize: 22, color: c.ink, lineHeight: 28 }}>{t.text}</Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <GameButton
                    small
                    label={mode === 'forecast' ? `🟢 ${md.sides.pro}` : md.sides.pro}
                    color={mode === 'forecast' ? c.mint : c.pro}
                    deep={mode === 'forecast' ? c.mintDeep : c.proDeep}
                    onPress={() => openCreate(t, mode, 'pro')}
                    style={{ flex: 1 }}
                  />
                  <GameButton
                    small
                    label={mode === 'forecast' ? `🔴 ${md.sides.contra}` : md.sides.contra}
                    color={mode === 'forecast' ? c.red : c.contra}
                    deep={mode === 'forecast' ? '#B4123C' : c.contraDeep}
                    onPress={() => openCreate(t, mode, 'contra')}
                    style={{ flex: 1 }}
                  />
                </View>
              </View>
            </Pressable>
          )
        })}

        {mode === 'debate' ? (
          <>
            <Label>Your own motion</Label>
            <Card style={{ gap: 10 }}>
              <TextInput
                value={text}
                onChangeText={setText}
                placeholder="e.g. Pineapple belongs on pizza"
                placeholderTextColor={c.muted}
                style={s.input}
                maxLength={140}
              />
              <Small>
                A yes/no motion. A quick AI check keeps the show family-friendly: no wars, elections, religion or real
                people.
              </Small>
              <GameButton
                label="Check & use it"
                onPress={propose}
                busy={busy}
                disabled={text.trim().length < 8}
                color={c.mint}
                deep={c.mintDeep}
              />
              {msg ? <Body style={{ color: msg.ok ? c.mintDeep : c.red }}>{msg.text}</Body> : null}
            </Card>

            {topics.data?.community.length ? <Label>From the community</Label> : null}
            {topics.data?.community.map((t) => (
              <Pressable key={t.id} onPress={() => openCreate(t)} accessibilityRole="button">
                <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Text style={{ fontSize: 22 }}>💬</Text>
                  <Body style={{ flex: 1 }}>{t.text}</Body>
                  <Text style={{ fontFamily: f.black, color: c.host }}>Go ›</Text>
                </Card>
              </Pressable>
            ))}
          </>
        ) : null}
      </KeyboardAwareScrollView>
    </View>
  )
}
