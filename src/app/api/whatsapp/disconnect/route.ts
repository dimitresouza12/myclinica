import { NextResponse } from 'next/server'
import { requireClinicConnector } from '@/lib/whatsapp/auth'
import { rejectIfDemo } from '@/lib/demoGuard'
import { getConnection, stopConnection } from '@/lib/whatsapp/connection'
import { failure } from '../_shared'

export async function POST(req: Request) {
  const ctx = await requireClinicConnector(req)
  if (ctx instanceof NextResponse) return ctx
  const demo = await rejectIfDemo(ctx.clinicId)
  if (demo) return demo
  try {
    // a recepção só cancela um pareamento em andamento (o QR aberto); desconectar uma conexão ativa é do admin
    if (!ctx.isAdmin && (await getConnection(ctx.clinicId)).status !== 'aguardando_qr') {
      return NextResponse.json({ error: 'Somente o administrador da clínica pode desconectar o WhatsApp' }, { status: 403 })
    }
    return NextResponse.json(await stopConnection(ctx.clinicId))
  } catch (e) {
    return failure(e)
  }
}
