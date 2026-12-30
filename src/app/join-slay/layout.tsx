import { SlayScroll } from '@/components/slay/slay-scroll'
import { anton } from './anton'
import './slay.css'

export default function JoinSlayLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${anton.variable} slay-page min-h-svh overflow-x-clip bg-slay-ink text-copy-white`}>
      <SlayScroll />
      {children}
    </div>
  )
}
