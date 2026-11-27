import { Tabs } from 'expo-router'
import * as Haptics from 'expo-haptics'
import { Pressable, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { c, f } from '../../features/mimbar/ui/theme'

const TABS: Record<string, { icon: string; label: string }> = {
  index: { icon: '🎤', label: 'Today' },
  rooms: { icon: '🚪', label: 'Rooms' },
  live: { icon: '📺', label: 'Live' },
  me: { icon: '🙂', label: 'Me' },
}

/** A floating candy tab bar: the active tab pops up on a grape pill. */
export default function TabsLayout() {
  const insets = useSafeAreaInsets()
  return (
    <Tabs
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.bg } }}
      tabBar={({ state, navigateToTab }) => (
        <View style={{ position: 'absolute', left: 14, right: 14, bottom: insets.bottom + 10, flexDirection: 'row', backgroundColor: '#fff', borderRadius: 28, borderWidth: 3, borderColor: c.line, padding: 6, gap: 4, shadowColor: c.ink, shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 8 }}>
          {state.routes.map((route, i) => {
            const on = state.index === i
            const t = TABS[route.name] ?? { icon: '•', label: route.name }
            return (
              <Pressable
                key={route.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                accessibilityLabel={t.label}
                onPress={() => {
                  void Haptics.selectionAsync()
                  if (!on) navigateToTab(route.key)
                }}
                style={{ flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 22, backgroundColor: on ? c.host : 'transparent' }}
              >
                <Text style={{ fontSize: on ? 22 : 20 }}>{t.icon}</Text>
                <Text style={{ fontFamily: f.bold, fontSize: 12, color: on ? '#fff' : c.muted }}>{t.label}</Text>
              </Pressable>
            )
          })}
        </View>
      )}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="rooms" />
      <Tabs.Screen name="live" />
      <Tabs.Screen name="me" />
    </Tabs>
  )
}
