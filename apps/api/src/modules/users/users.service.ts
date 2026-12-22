import bcrypt from 'bcryptjs';
import { BadRequestError, NotFoundError } from '../../core/http';
import { prisma, toJson } from '../../lib/prisma';
import { audit, auditChange } from '../../utils/audit';
import { fieldErrors } from '../../utils/validators';
import type { AuthUser } from '../auth/auth.types';
import { allPermissionKeys, effectivePermissions } from '../auth/permissions';
import { checkKyc } from '../shipments/validation';
import { storageService } from '../storage/storage.service';
import type { CreateUserBody, ListUsersQuery, UpdateUserBody } from './users.validation';

const BCRYPT_ROUNDS = 12;

const userSelect = {
  id: true, email: true, name: true, phone: true, active: true, validTill: true, lastLoginAt: true, lastLogoutAt: true, customerId: true, createdAt: true,
  companyId: true, birthDate: true, joiningDate: true, kycType: true, kycNo: true, kycDocPath: true, photoPath: true, onLeave: true, awbServiceTypes: true,
  extraPermissions: true, deniedPermissions: true,
  role: { select: { id: true, name: true, permissions: true } }, hubs: { select: { hubId: true } },
} as const;

type Listed = { kycDocPath: string | null; photoPath: string | null; role: { permissions: unknown }; extraPermissions: unknown; deniedPermissions: unknown };

/** Files are served by their own endpoint; only say whether they exist. */
const shape = <T extends Listed>(u: T) => {
  const { kycDocPath, photoPath, ...rest } = u;
  return { ...rest, hasKycDoc: !!kycDocPath, hasPhoto: !!photoPath, effectivePermissions: effectivePermissions(u.role.permissions, u.extraPermissions, u.deniedPermissions) };
};

/** KYC number must match its type (Aadhaar 12 digits, PAN ABCDE1234F...). Driving licence is free text. */
function checkKycNumber(b: { kycType?: string | null; kycNo?: string | null }) {
  if (!b.kycType || !b.kycNo || b.kycType === 'DL') return;
  const r = checkKyc(b.kycType === 'VOTER' ? 'VOTER_ID' : b.kycType, b.kycNo);
  if (!r.ok) throw fieldErrors([{ path: 'kycNo', message: r.error }]);
  b.kycNo = r.value;
}

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : '');

export class UsersService {
  async list(q: ListUsersQuery) {
    const rows = await prisma.user.findMany({
      where: {
        roleId: q.roleId,
        hubs: q.hubId ? { some: { hubId: q.hubId } } : undefined,
        active: q.status === 'active' ? true : q.status === 'inactive' ? false : undefined,
        onLeave: q.status === 'leave' ? true : undefined,
        customerId: q.staff === 'staff' ? null : q.staff === 'portal' ? { not: null } : undefined,
        OR: q.q ? [{ name: { contains: q.q } }, { email: { contains: q.q.toLowerCase() } }, { phone: { contains: q.q } }] : undefined,
      },
      select: userSelect,
      orderBy: { name: 'asc' },
    });
    return rows.map(shape);
  }

  async get(id: string) {
    const u = await prisma.user.findUnique({ where: { id }, select: userSelect });
    if (!u) throw new NotFoundError('User not found');
    return shape(u);
  }

  /** Rows of the users CSV (header first). */
  async exportRows(q: ListUsersQuery): Promise<unknown[][]> {
    const [rows, hubs] = await Promise.all([this.list(q), prisma.hub.findMany({ select: { id: true, code: true } })]);
    const hubCode = new Map(hubs.map((h) => [h.id, h.code]));
    return [
      ['Name', 'Email', 'Phone', 'Role', 'Hubs', 'Status', 'On leave', 'Login valid till', 'Birth date', 'Joining date', 'KYC type', 'KYC no.', 'Last login', 'Last logout', 'Created'],
      ...rows.map((u) => [
        u.name, u.email, u.phone ?? '', u.role.name, u.hubs.map((h) => hubCode.get(h.hubId) ?? '').join(' '), u.active ? 'Active' : 'Inactive', u.onLeave ? 'Yes' : '',
        day(u.validTill), day(u.birthDate), day(u.joiningDate), u.kycType ?? '', u.kycNo ?? '', u.lastLoginAt?.toISOString() ?? '', u.lastLogoutAt?.toISOString() ?? '', day(u.createdAt),
      ]),
    ];
  }

  /** ITD "Export Permission": one row per user, one column per right (Y when they have it). */
  async permissionRows(q: ListUsersQuery): Promise<unknown[][]> {
    const rows = await this.list(q);
    const keys = allPermissionKeys();
    return [
      ['Name', 'Email', 'Role', ...keys],
      ...rows.map((u) => [u.name, u.email, u.role.name, ...keys.map((k) => (u.effectivePermissions.includes('*') || u.effectivePermissions.includes(k) ? 'Y' : ''))]),
    ];
  }

  /** Role, company and hubs exist (checked together, one query each). */
  private async checkRefs(b: { roleId?: string; companyId?: string | null; hubIds?: string[] }) {
    const [role, company, hubCount] = await Promise.all([
      b.roleId ? prisma.role.findUnique({ where: { id: b.roleId }, select: { id: true } }) : true,
      b.companyId ? prisma.company.findUnique({ where: { id: b.companyId }, select: { id: true } }) : true,
      b.hubIds?.length ? prisma.hub.count({ where: { id: { in: b.hubIds } } }) : 0,
    ]);
    if (!role) throw new BadRequestError('Role not found');
    if (!company) throw new BadRequestError('Company not found');
    if (b.hubIds?.length && hubCount !== new Set(b.hubIds).size) throw new BadRequestError('Hub not found');
  }

  async create(b: CreateUserBody, by: AuthUser) {
    await this.checkRefs(b);
    checkKycNumber(b);
    if (await prisma.user.findUnique({ where: { email: b.email }, select: { id: true } })) throw new BadRequestError('A user with this email already exists');
    const { password, hubIds, extraPermissions, deniedPermissions, awbServiceTypes, ...data } = b;
    const user = await prisma.user.create({
      data: {
        ...data,
        passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS),
        hubs: { create: hubIds.map((hubId) => ({ hubId })) },
        extraPermissions: toJson(extraPermissions ?? []),
        deniedPermissions: toJson(deniedPermissions ?? []),
        awbServiceTypes: toJson(awbServiceTypes ?? []),
      },
      select: userSelect,
    });
    await audit(prisma, by.id, 'user', user.id, 'create', { ...b, password: '***' });
    return shape(user);
  }

  async update(id: string, b: UpdateUserBody, by: AuthUser) {
    if (id === by.id && (b.active === false || b.onLeave)) throw new BadRequestError("You can't disable yourself");
    if (id === by.id && (b.deniedPermissions?.length || b.roleId)) throw new BadRequestError("You can't change your own rights");
    await this.checkRefs(b);
    checkKycNumber(b);
    const old = await prisma.user.findUnique({ where: { id }, select: userSelect });
    if (!old) throw new NotFoundError('User not found');
    const { password, hubIds, extraPermissions, deniedPermissions, awbServiceTypes, ...data } = b;
    const passwordHash = password ? await bcrypt.hash(password, BCRYPT_ROUNDS) : undefined;
    const user = await prisma.$transaction(async (tx) => {
      if (hubIds) {
        await tx.userHub.deleteMany({ where: { userId: id } });
        await tx.userHub.createMany({ data: hubIds.map((hubId) => ({ userId: id, hubId })) });
      }
      return tx.user.update({
        where: { id },
        data: { ...data, passwordHash, extraPermissions: toJson(extraPermissions), deniedPermissions: toJson(deniedPermissions), awbServiceTypes: toJson(awbServiceTypes) },
        select: userSelect,
      });
    });
    const view = (x: typeof user) => ({ ...x, role: x.role?.name ?? null, hubs: x.hubs.map((h) => h.hubId).sort().join(',') });
    const after = view(user) as Record<string, unknown>;
    const touched = Object.fromEntries(
      Object.keys(b)
        .map((k) => (k === 'hubIds' ? 'hubs' : k === 'roleId' ? 'role' : k))
        .filter((k) => k in after)
        .map((k) => [k, after[k]]),
    );
    await auditChange(prisma, by.id, 'user', id, view(old), touched, 'update', password ? { passwordReset: true } : undefined);
    return shape(user);
  }

  /** KYC document or profile photo (jpg / png / pdf, 5 MB). */
  async saveFile(id: string, kind: 'kyc' | 'photo', file: Buffer, by: AuthUser) {
    await this.get(id);
    const path = await storageService.save('kyc', file, kind === 'photo' ? ['jpg', 'png'] : ['jpg', 'png', 'pdf']);
    const user = await prisma.user.update({ where: { id }, data: kind === 'kyc' ? { kycDocPath: path } : { photoPath: path }, select: userSelect });
    await audit(prisma, by.id, 'user', id, `upload_${kind}`);
    return shape(user);
  }

  async readFile(id: string, kind: 'kyc' | 'photo') {
    const user = await prisma.user.findUnique({ where: { id }, select: { kycDocPath: true, photoPath: true } });
    const path = kind === 'kyc' ? user?.kycDocPath : user?.photoPath;
    if (!path) throw new NotFoundError('No file');
    return storageService.read(path);
  }

  /** Names of active staff, for assigning pickup sheets and DRS. No emails or permissions. */
  staff() {
    return prisma.user.findMany({
      where: { active: true, customerId: null },
      select: { id: true, name: true, role: { select: { name: true } }, hubs: { select: { hubId: true } } },
      orderBy: { name: 'asc' },
    });
  }
}

export const usersService = new UsersService();
