import type { ContextCapsule } from '@contextbridge/shared';

export interface Tombstone {
  id: string;
  deletedAt: string;
  ownerEmail: string;
}

export interface MergePlan {
  /** Incoming copies that are new or newer than the local ones. */
  save: ContextCapsule[];
  /** Local copies the other side should receive, because they are newer. */
  sendBack: ContextCapsule[];
  /** Capsules deleted here that the other side still has. */
  deleteRemote: string[];
}

/**
 * Decides, capsule by capsule, which copy wins. The latest edit wins, and a deletion wins
 * over any copy that was not edited after it.
 */
export function planMerge(
  local: readonly ContextCapsule[],
  incoming: readonly ContextCapsule[],
  tombstones: readonly Tombstone[],
): MergePlan {
  const localById = new Map(local.map((c) => [c.id, c]));
  const deletedById = new Map(tombstones.map((t) => [t.id, t]));
  const plan: MergePlan = { save: [], sendBack: [], deleteRemote: [] };

  for (const capsule of incoming) {
    const deleted = deletedById.get(capsule.id);
    if (deleted && Date.parse(deleted.deletedAt) >= Date.parse(capsule.updatedAt)) {
      plan.deleteRemote.push(capsule.id);
      continue;
    }
    const mine = localById.get(capsule.id);
    if (!mine) {
      plan.save.push(capsule);
      continue;
    }
    const difference = Date.parse(capsule.updatedAt) - Date.parse(mine.updatedAt);
    if (difference > 0) plan.save.push(capsule);
    else if (difference < 0) plan.sendBack.push(mine);
  }
  return plan;
}
