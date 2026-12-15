import type { PlatformDashboard } from '@bookmyboxcricket/shared';
import { listRecentAuditLogs } from '../audit-logs/audit-logs.service.js';
import { Business } from '../businesses/businesses.model.js';
import { toUserDto, USER_POPULATE, type UserLean } from '../users/users.mapper.js';
import { User } from '../users/users.model.js';

const RECENT_USERS_LIMIT = 5;
const RECENT_ACTIVITY_LIMIT = 10;

export async function getPlatformDashboard(): Promise<PlatformDashboard> {
  const [totalBusinesses, totalUsers, activeUsers, disabledUsers, recentUsers, recentActivity] = await Promise.all([
    Business.countDocuments(),
    User.countDocuments(),
    User.countDocuments({ status: 'active' }),
    User.countDocuments({ status: 'disabled' }),
    User.find().sort({ createdAt: -1, _id: -1 }).limit(RECENT_USERS_LIMIT).populate(USER_POPULATE).lean<UserLean[]>(),
    listRecentAuditLogs(RECENT_ACTIVITY_LIMIT),
  ]);

  return {
    totalBusinesses,
    totalUsers,
    activeUsers,
    disabledUsers,
    recentUsers: recentUsers.map(toUserDto),
    recentActivity,
  };
}
