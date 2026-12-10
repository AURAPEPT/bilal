import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { humanizeError } from '@/lib/errors'
import { createClient } from '@/lib/supabase/server'

/*
 * « Télécharger mes données » (RGPD, droits d'accès et à la portabilité ; propriétaire :
 * agent COMPTES). Export JSON de la RPC export_my_data, avec la session de l'utilisateur.
 */

const NO_STORE = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }

function textResponse(message: string, status: number) {
  return new NextResponse(message, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', ...NO_STORE } })
}

export async function GET() {
  const user = await getSessionUser()
  if (!user) return textResponse('Connecte-toi pour télécharger tes données.', 401)

  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc('export_my_data')
    if (error) return textResponse(humanizeError(error), 500)

    const day = new Date().toISOString().slice(0, 10)
    return new NextResponse(JSON.stringify(data, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="entre-deux-mes-donnees-${day}.json"`,
        ...NO_STORE,
      },
    })
  } catch (error) {
    return textResponse(humanizeError(error), 500)
  }
}
