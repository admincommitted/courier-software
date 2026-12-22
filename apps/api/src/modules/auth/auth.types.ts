/** The signed-in user, set on req.user by the authenticate middleware (re-read from the database on every request). */
export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: string;
  permissions: string[];
  hubIds: string[];
  customerId: string | null;
  /** service modes (AIR / SURFACE / OCEAN) this user may book; empty or missing = all */
  serviceModes?: string[];
}
