import type { Metadata } from 'next'

import { SettingsWorkspace } from '@/components/os/SettingsWorkspace'

export const metadata: Metadata = { title: 'Settings' }

export default function Page() {
  return <SettingsWorkspace />
}
