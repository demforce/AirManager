export type PilotAccountAction = { personId: string; userId: string; nextActive: boolean };

export function matchesAccountAction(
  action: PilotAccountAction,
  pilot: { id: string; user: { id: string; isActive: boolean } | null },
): boolean {
  return pilot.id === action.personId && pilot.user?.id === action.userId && pilot.user.isActive !== action.nextActive;
}
