/**
 * Member roles: a member's roles in the current workspace together with that
 * workspace's permission switches, as `useOrganizationRoles()` hands them out.
 *
 * Pure (no `.client` suffix, no server imports) so the client validator and
 * the shared navigation modules (`admin-areas.ts`) read the switches the same
 * way.
 *
 * @see {@link file://../../hooks/use-organization-roles.ts}
 * @see {@link file://./permission.validator.client.ts}
 */
import type { OrganizationRoles } from "@prisma/client";
import { PermissionAction, PermissionEntity } from "./permission.data";
import type { WorkspaceGrantSettings } from "./role-access";

/**
 * A role array carrying the workspace's permission switches. Still a plain
 * role array to every other reader; a copy (`[...roles]`, `.filter`) drops
 * the switches and reads as all-off, the safe direction.
 */
export type MemberRoles = OrganizationRoles[] & {
  readonly workspaceGrants?: WorkspaceGrantSettings;
  /**
   * `true` for a guest-link session: the roles answer only reads, and nothing
   * at all on the entities in `VIEW_ONLY_HIDDEN_ENTITIES`.
   */
  readonly viewOnly?: boolean;
};

/**
 * Entities a view-only (guest-link) session never sees, not even to read.
 * The guest request rules send their pages back to Assets, so the UI hides
 * every link and button that leads to them.
 */
export const VIEW_ONLY_HIDDEN_ENTITIES: readonly PermissionEntity[] = [
  PermissionEntity.booking,
  PermissionEntity.audit,
];

/**
 * Whether a view-only session may take these actions on this entity: reads
 * only, and never on a hidden entity.
 *
 * @param entity - The entity being checked
 * @param actions - The actions being checked; any one allowed is enough
 * @returns `true` when a view-only session may take one of the actions
 */
export function viewOnlyAllows(
  entity: PermissionEntity,
  actions: readonly PermissionAction[]
): boolean {
  if (VIEW_ONLY_HIDDEN_ENTITIES.includes(entity)) return false;
  return actions.includes(PermissionAction.read);
}

/**
 * Attaches the workspace's permission switches to a role array.
 *
 * @param roles - The member's roles in the current workspace
 * @param workspaceGrants - That workspace's permission switches
 * @param viewOnly - `true` for a guest-link session
 * @returns A new role array carrying the switches
 */
export function withWorkspaceGrants(
  roles: readonly OrganizationRoles[],
  workspaceGrants: WorkspaceGrantSettings,
  viewOnly = false
): MemberRoles {
  return Object.assign([...roles], { workspaceGrants, viewOnly });
}

/**
 * Whether a role array belongs to a view-only (guest-link) session.
 *
 * @param roles - Roles from `useOrganizationRoles()`, or any plain role array
 * @returns `true` only for roles marked view-only
 */
export function isViewOnly(
  roles: readonly OrganizationRoles[] | MemberRoles | undefined
): boolean {
  return (roles as MemberRoles | undefined)?.viewOnly === true;
}

/**
 * The switches a role array carries, for `roleHasPermission`'s `workspace`.
 *
 * @param roles - Roles from `useOrganizationRoles()`, or any plain role array
 * @returns The switches, or `undefined` (all off) for a plain array
 */
export function workspaceGrantsOf(
  roles: readonly OrganizationRoles[] | MemberRoles | undefined
): WorkspaceGrantSettings | undefined {
  return (roles as MemberRoles | undefined)?.workspaceGrants;
}
