import { KeyboardProvider } from 'react-native-keyboard-controller'
import '../global.css'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import {
  useFonts,
  Fredoka_400Regular,
  Fredoka_500Medium,
  Fredoka_600SemiBold,
  Fredoka_700Bold,
} from '@expo-google-fonts/fredoka'
import { AppIdentity, createSolanaDevnet, MobileWalletProvider } from '@wallet-ui/react-native-kit'
import { View } from 'react-native'
import { NetworkProvider } from '../features/network/network-provider'
import { Blob } from '../features/mimbar/ui/blob'
import { c } from '../features/mimbar/ui/theme'

// Mimbar runs on devnet (test SKR). Localnet stays available for development via `npx solana-mobile localnet`.
const networks = [createSolanaDevnet()]
export const identity: AppIdentity = { name: 'Mimbar', uri: 'https://mimbar.glianalabs.com', icon: 'favicon.png' }
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } })

export default function Layout() {
  const [fontsReady] = useFonts({ Fredoka_400Regular, Fredoka_500Medium, Fredoka_600SemiBold, Fredoka_700Bold })
  if (!fontsReady) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
        <Blob color={c.host} size={96} mood="happy" />
      </View>
    )
  }
  return (
    // KeyboardProvider: focused text fields scroll above the keyboard (Android edge-to-edge needs this library).
    <KeyboardProvider>
      <QueryClientProvider client={queryClient}>
        <NetworkProvider
          networks={networks}
          render={({ selectedNetwork }) => (
            <MobileWalletProvider cluster={selectedNetwork} identity={identity}>
              <StatusBar style="dark" />
              <Stack
                screenOptions={{
                  headerShown: false,
                  contentStyle: { backgroundColor: c.bg },
                  animation: 'slide_from_right',
                }}
              />
            </MobileWalletProvider>
          )}
        />
      </QueryClientProvider>
    </KeyboardProvider>
  )
}
