import 'server-only'
import { adminClient } from '@/lib/supabase/admin'
import { storagePathsUnder, type ImageKind } from '@/lib/utils/storage-paths'

const BUCKET = 'stride-assets'

/**
 * Remove the image files a saved row no longer references.
 *
 * Call it only after the row's update has succeeded. Deleting a file while the
 * row still points at it, as the forms once did the moment an image was
 * removed, leaves a broken poster whenever the edit is then abandoned or the
 * save fails.
 *
 * A failed removal is logged and swallowed: the row is already saved, and an
 * orphaned file is harmless where a failed save would not be.
 */
export async function removeDroppedImages(kind: ImageKind, before: readonly string[], after: readonly string[]): Promise<void> {
  const kept = new Set(after)
  const paths = storagePathsUnder(kind, before.filter(url => !kept.has(url)))
  if (paths.length === 0) return

  const { error } = await adminClient.storage.from(BUCKET).remove(paths)
  if (error) console.error('[removeDroppedImages]', kind, error.message)
}

/** A JSON-encoded list of URLs, or an empty list when the value is missing or malformed. */
export function parseUrlList(json: string | null | undefined): string[] {
  try {
    const value: unknown = JSON.parse(json ?? '[]')
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}
