import { useState } from 'react'
import { ActivityIndicator, Pressable, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { WebView } from 'react-native-webview'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { MIMBAR_URL } from '../../features/mimbar/data-access/mimbar-api'
import { Blob } from '../../features/mimbar/ui/blob'
import { c, f } from '../../features/mimbar/ui/theme'

/**
 * The 3D show, full screen. The stage is the same three.js scene Byte embeds on stream (server/src/watch.ts), so
 * players on the phone and viewers on Byte watch the exact same show. Sound plays without a tap here: the WebView
 * is allowed to autoplay.
 */
export default function Stage() {
  const { id, replay } = useLocalSearchParams<{ id: string; replay?: string }>()
  const insets = useSafeAreaInsets()
  const [loading, setLoading] = useState(true)
  return (
    <View style={{ flex: 1, backgroundColor: '#1B1240' }}>
      <WebView
        source={{ uri: `${MIMBAR_URL}/watch/${id}?app=1${replay ? '&replay=1' : ''}` }}
        style={{ flex: 1, backgroundColor: '#1B1240' }}
        mediaPlaybackRequiresUserAction={false}
        allowsInlineMediaPlayback
        javaScriptEnabled
        domStorageEnabled
        onLoadEnd={() => setLoading(false)}
      />
      {loading ? (
        <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: '#1B1240' }}>
          <Blob color={c.pro} size={80} mood="talk" mic />
          <Text style={{ fontFamily: f.bold, color: '#fff', fontSize: 16 }}>Setting up the stage…</Text>
          <ActivityIndicator color="#fff" />
        </View>
      ) : null}
      <Pressable
        onPress={() => router.back()}
        accessibilityRole="button"
        accessibilityLabel="Close the stage"
        style={{ position: 'absolute', top: insets.top + 8, left: 12, backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: 999, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
      >
        <Text style={{ fontFamily: f.black, fontSize: 22, color: c.ink }}>✕</Text>
      </Pressable>
    </View>
  )
}
