import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio'

/**
 * One audio player for the whole app: starting a sound stops whatever was playing, so tapping through voice previews
 * never stacks voices on top of each other (seen 2026-11-28: fast taps started a new player before React state had
 * the old one to remove). Screens call stopSound() when they lose focus.
 */
let current: AudioPlayer | null = null

export function stopSound() {
  const p = current
  current = null
  if (!p) return
  try {
    p.pause()
    p.remove()
  } catch {
    /* already released */
  }
}

export async function playSound(uri: string, onEnd?: () => void): Promise<void> {
  stopSound()
  await setAudioModeAsync({ playsInSilentMode: true })
  const p = createAudioPlayer({ uri })
  current = p
  p.addListener('playbackStatusUpdate', (st) => {
    if (!st.didJustFinish) return
    if (current === p) current = null
    try {
      p.remove()
    } catch {
      /* already released */
    }
    onEnd?.()
  })
  p.play()
}
