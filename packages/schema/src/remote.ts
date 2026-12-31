import { z } from 'zod'
import { SceneDocumentSchema } from './document.js'

// Pairing credentials stay outside the scene DSL, including exports and autosave.
export const REMOTE_PAIRING_MINUTES = 30
export const RemotePairingSchema = z.object({
  ownerToken: z.string().regex(/^[a-f0-9]{64}$/),
  clientToken: z.string().regex(/^[a-f0-9]{64}$/),
  expiresAt: z.number().int().positive(),
})
export type RemotePairing = z.infer<typeof RemotePairingSchema>

export const RemoteCreateSchema = z.object({ doc: SceneDocumentSchema }).strict()
export const RemoteRevisionSchema = z.object({
  revision: z.number().int().nonnegative(),
})
export const RemoteSnapshotSchema = RemoteCreateSchema.extend(RemoteRevisionSchema.shape)
export type RemoteSnapshot = z.infer<typeof RemoteSnapshotSchema>
