import { NextResponse } from 'next/server'
import { getPushConfig, requireTeamUser } from '@/lib/teamChat/pushServer'

// Diz ao navegador se o aviso com o sistema fechado está ligado neste servidor e dá a chave pública (VAPID).
// A chave pública não é segredo, mas só quem está logado a recebe.
export async function GET(req: Request) {
  const ctx = await requireTeamUser(req)
  if (ctx instanceof NextResponse) return ctx
  const cfg = getPushConfig()
  return NextResponse.json(cfg ? { enabled: true, publicKey: cfg.publicKey } : { enabled: false })
}
