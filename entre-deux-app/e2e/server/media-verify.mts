// Test serveur de src/lib/media/verify.ts contre la pile locale (npm run stack:up d’abord) :
// set -a; . ./.env.e2e; set +a; NODE_OPTIONS=--conditions=react-server npx --yes tsx --tsconfig ./tsconfig.json e2e/server/media-verify.mts
import { createClient } from '@supabase/supabase-js'
import { verifyUploadedMedia, sniffMedia } from '@/lib/media/verify'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const service = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
// Vrai compte : le registre des médias vérifiés (migration 8) référence auth.users.
const { data: created, error: createError } = await service.auth.admin.createUser({
  email: `media-verify.${crypto.randomUUID().slice(0, 8)}@entre-deux.test`,
  email_confirm: true,
})
if (createError || !created.user) throw new Error('createUser ' + createError?.message)
const uid = created.user.id
const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'))
const html = new TextEncoder().encode('<html><script>alert(1)</script></html>')
const mp4 = Uint8Array.from([0,0,0,0x18, ...Buffer.from('ftypisom'), 0,0,2,0, ...Buffer.from('isomiso2')])
const heic = Uint8Array.from([0,0,0,0x18, ...Buffer.from('ftypheic'), 0,0,0,0, ...Buffer.from('mif1heic')])

async function put(ext: string, bytes: Uint8Array, type: string) {
  const path = `${uid}/${crypto.randomUUID()}.${ext}`
  const { error } = await service.storage.from('post-media').upload(path, bytes, { contentType: type })
  if (error) throw new Error('upload ' + error.message)
  return path
}
const check = (label: string, cond: boolean) => { console.log((cond ? 'OK  ' : 'FAIL') + ' ' + label); if (!cond) process.exitCode = 1 }

const p1 = await put('png', png, 'image/png')
const r1 = await verifyUploadedMedia('post-media', p1, uid, 'image')
check('vraie image PNG acceptée', r1.ok && r1.media.mime === 'image/png')

const p2 = await put('png', html, 'image/png')
const r2 = await verifyUploadedMedia('post-media', p2, uid, 'image')
const { data: after } = await service.storage.from('post-media').list(uid)
check('HTML déguisé en PNG refusé', !r2.ok)
check('fichier HTML supprimé du stockage', !(after ?? []).some((f) => p2.endsWith(f.name)))

const p3 = await put('mp4', mp4, 'video/mp4')
check('en-tête MP4 reconnu comme vidéo', (await verifyUploadedMedia('post-media', p3, uid, 'video')).ok)
check('vidéo refusée quand une image est attendue', !(await verifyUploadedMedia('post-media', await put('mp4', mp4, 'video/mp4'), uid, 'image')).ok)
check('chemin hors de son dossier refusé', !(await verifyUploadedMedia('post-media', p1, crypto.randomUUID())).ok)
check('chemin avec ../ refusé', !(await verifyUploadedMedia('post-media', `${uid}/../x.png`, uid)).ok)
check('HEIC non accepté', sniffMedia(heic) === null)
check('avatar GIF refusé (bucket avatars)', !(await (async () => { const p = `${uid}/${crypto.randomUUID()}.gif`; await service.storage.from('avatars').upload(p, Buffer.from('GIF89a\x01\x00\x01\x00'), { contentType: 'image/png' }).catch(()=>{}); return verifyUploadedMedia('avatars', p, uid, 'image') })()).ok)
// Inscrite au registre : le fichier vérifié n'est plus remplaçable, même par le service_role.
const overwrite = await service.storage.from('post-media').upload(p1, html, { contentType: 'image/png', upsert: true })
check('image vérifiée inscrite au registre (écrasement refusé)', overwrite.error !== null)
await service.auth.admin.deleteUser(uid)
