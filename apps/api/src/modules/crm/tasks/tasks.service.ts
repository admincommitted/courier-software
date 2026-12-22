import { ForbiddenError, NotFoundError } from '../../../core/http';
import { prisma, type Prisma } from '../../../lib/prisma';
import type { AuthUser } from '../../auth/auth.types';
import { assertStaff, manages, userBrief } from '../crm.helpers';
import type { TaskCreateBody, TaskListQuery, TaskUpdateBody } from './tasks.validation';

/** To-dos given to staff (by themselves or by a manager). */
export class TasksService {
  async create(b: TaskCreateBody, user: AuthUser) {
    const assignedToId = b.assignedToId ?? user.id;
    if (assignedToId !== user.id) await assertStaff(assignedToId);
    return prisma.task.create({ data: { ...b, assignedToId, createdById: user.id }, include: { assignedTo: userBrief } });
  }

  async list(q: TaskListQuery, user: AuthUser) {
    const now = new Date();
    // Without crm:update you see tasks given to you or by you.
    const who: Prisma.TaskWhereInput = q.mine
      ? { assignedToId: user.id }
      : q.createdByMe
        ? { createdById: user.id }
        : !manages(user)
          ? { OR: [{ assignedToId: user.id }, { createdById: user.id }] }
          : q.assignedToId
            ? { assignedToId: q.assignedToId }
            : {};
    const rows = await prisma.task.findMany({
      where: { AND: [who, q.status ? { status: { in: q.status } } : {}] },
      orderBy: [{ status: 'asc' }, { dueAt: { sort: 'asc', nulls: 'last' } }],
      take: 500,
      include: { assignedTo: userBrief },
    });
    return rows.map((t) => ({ ...t, overdue: !!t.dueAt && t.dueAt < now && (t.status === 'TODO' || t.status === 'IN_PROGRESS') }));
  }

  async update(id: string, b: TaskUpdateBody, user: AuthUser) {
    const t = await prisma.task.findUnique({ where: { id } });
    if (!t) throw new NotFoundError('Task not found');
    if (t.assignedToId !== user.id && t.createdById !== user.id && !manages(user)) throw new ForbiddenError('Not your task');
    if (b.assignedToId && b.assignedToId !== t.assignedToId) await assertStaff(b.assignedToId);
    const doneAt = b.status === 'DONE' ? (t.doneAt ?? new Date()) : b.status ? null : undefined;
    return prisma.task.update({ where: { id }, data: { ...b, doneAt }, include: { assignedTo: userBrief } });
  }
}

export const tasksService = new TasksService();
