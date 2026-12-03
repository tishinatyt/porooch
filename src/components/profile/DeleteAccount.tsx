import { useState } from 'react'
import { supabase } from '@/lib/supabase'

/**
 * Self-service account deletion: removes the person's photos, then the account itself
 * (profile, their events, participation and messages go with it). Two steps so it is never an accident.
 */
export default function DeleteAccount({ userId, onDeleted }: { userId: string; onDeleted: () => void | Promise<void> }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function deleteEverything() {
    setBusy(true); setError(null)
    try {
      // Photos live in the person's own folder; list and remove them first (best effort).
      try {
        const bucket = supabase.storage.from('avatars')
        const { data } = await bucket.list(userId, { limit: 100 })
        const paths = (data ?? []).filter(item => item.name).map(item => `${userId}/${item.name}`)
        if (paths.length) await bucket.remove(paths)
      } catch { /* The account is deleted anyway; files are unreachable without it. */ }
      const { error: rpcError } = await supabase.rpc('poruch_delete_my_account')
      if (rpcError) throw rpcError
      await onDeleted()
    } catch {
      setError('Не вдалося видалити акаунт. Спробуйте ще раз або напишіть нам.')
      setBusy(false)
    }
  }

  if (!confirming) return (
    <button type="button" onClick={() => setConfirming(true)} className="mt-3 h-10 w-full rounded-xl text-brand-ink-muted transition hover:text-red-600">
      <span className="text-xs font-bold">Видалити акаунт</span>
    </button>
  )

  return (
    <section role="alertdialog" aria-labelledby="delete-account-title" aria-describedby="delete-account-text" className="mt-3 rounded-2xl border border-red-200 bg-red-50/70 p-4">
      <h2 id="delete-account-title" className="text-sm font-extrabold text-red-700">Видалити акаунт назавжди?</h2>
      <p id="delete-account-text" className="mt-1.5 text-xs leading-5 text-red-900/80">Зникнуть профіль і фото, ваші події (учасники отримають повідомлення про скасування), участь у подіях і повідомлення в чатах. Відновити не вийде.</p>
      {error && <p role="alert" className="mt-2 text-xs font-bold text-red-700">{error}</p>}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" disabled={busy} onClick={() => setConfirming(false)} className="h-10 rounded-xl border border-brand-border bg-white text-brand-ink transition hover:bg-brand-bg disabled:opacity-60"><span className="text-xs font-bold">Скасувати</span></button>
        <button type="button" disabled={busy} onClick={() => { void deleteEverything() }} className="h-10 rounded-xl bg-red-600 text-white transition hover:bg-red-700 disabled:cursor-wait disabled:opacity-60"><span className="text-xs font-extrabold">{busy ? 'Видаляємо…' : 'Так, видалити'}</span></button>
      </div>
    </section>
  )
}
