import bcrypt from 'bcryptjs';
import { UnauthorizedError } from '../../core/http';
import { prisma } from '../../lib/prisma';
import { signToken } from '../../utils/jwt';
import { ACTIONS, allPermissionKeys, effectivePermissions, MODULES, SPECIAL_PERMISSIONS } from './permissions';

export class AuthService {
  async login(email: string, password: string) {
    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() }, include: { role: true } });
    // Same message for unknown email and wrong password.
    const ok = user ? await bcrypt.compare(password, user.passwordHash) : false;
    if (!user || !ok || !user.active) throw new UnauthorizedError('Invalid email or password');
    if (user.validTill && user.validTill < new Date()) throw new UnauthorizedError('Login validity expired');
    if (user.onLeave) throw new UnauthorizedError('This user is marked on leave');
    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    return {
      accessToken: signToken({ sub: user.id }),
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role.name,
        permissions: effectivePermissions(user.role.permissions, user.extraPermissions, user.deniedPermissions),
      },
    };
  }

  /** Records the logout time (ITD All Users shows login / logout dates). The token itself expires on its own. */
  async logout(userId: string) {
    await prisma.user.update({ where: { id: userId }, data: { lastLogoutAt: new Date() } });
  }

  permissionCatalogue() {
    return { all: allPermissionKeys(), special: SPECIAL_PERMISSIONS, modules: MODULES, actions: ACTIONS };
  }
}

export const authService = new AuthService();
