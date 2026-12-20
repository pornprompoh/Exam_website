import { Outlet } from 'react-router-dom'
import Navbar from '../shared/components/Navbar'

/**
 * Persistent Layout for Student / User tabs (คลังข้อสอบ, สถิติการสอบ, คลังข้อผิดพลาด, โปรไฟล์).
 * Keeps a single mounted <Navbar /> instance across tab switches to eliminate
 * remount flicker, auth re-fetching jitter, and horizontal layout shift.
 */
export default function UserLayout() {
  return (
    <div className="min-h-[calc(100dvh-4rem)] bg-[#f8f8f9] dark:bg-[#000000] text-zinc-900 dark:text-zinc-100 font-sans overflow-x-clip transition-colors duration-200">
      <Navbar showNavPills={true} />
      <Outlet />
    </div>
  )
}
