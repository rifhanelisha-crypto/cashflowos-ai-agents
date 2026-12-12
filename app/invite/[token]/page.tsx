import { supabase, supabaseConfigured } from '@/lib/supabase'
import { sha256 } from '@/lib/auth'
import { ROLE_LABEL, type Role } from '@/lib/roles'
import SetPasswordForm from './SetPasswordForm'
import Mascot from '@/app/_components/Mascot'

export const dynamic = 'force-dynamic'

// The page a new person opens from their invite (or reset) link.
export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  let user: { name: string; email: string; role: Role; status: string } | null = null
  if (supabaseConfigured && token) {
    const { data } = await supabase
      .from('app_users')
      .select('name, email, role, status, token_expires_at')
      .eq('token_hash', sha256(token))
      .maybeSingle()
    if (data && data.status !== 'disabled' && data.token_expires_at && new Date(data.token_expires_at).getTime() > Date.now()) {
      user = data as any
    }
  }

  return (
    <div className="login-wrap">
      <div className="login-stack">
      <Mascot mood={user ? 'celebrate' : 'worried'} size={104} say={user ? 'Yay, a new teammate! 🎉' : 'Uh-oh, this link is broken'} />
      <div className="login-card">
        <div className="brand" style={{ marginBottom: 8 }}>
          <img className="logo" src="/icons/logo.svg" alt="" /> Elisha
        </div>
        {user ? (
          <>
            <h1 className="ph" style={{ fontSize: 18 }}>
              {user.status === 'invited' ? `Welcome, ${user.name} 👋` : `Reset your password`}
            </h1>
            <p className="cap" style={{ margin: '4px 0 16px' }}>
              {user.email} · <b>{ROLE_LABEL[user.role]}</b>. Choose a password (at least 8 characters).
            </p>
            <SetPasswordForm token={token} />
          </>
        ) : (
          <>
            <h1 className="ph" style={{ fontSize: 18 }}>This link doesn&apos;t work</h1>
            <p className="cap" style={{ margin: '4px 0 0' }}>
              It may have expired (links last 7 days), already been used, or the account was turned off.
              Ask the owner to send you a new link.
            </p>
          </>
        )}
      </div>
      </div>
    </div>
  )
}
