import type { PlatformDashboard } from '@bookmyboxcricket/shared';
import { listRecentAuditLogs } from '../audit-logs/audit-logs.service.js';
import { toUserDto, USER_POPULATE, type UserLean } from '../users/users.mapper.js';
import { User } from '../users/users.model.js';

const RECENT_USERS_LIMIT = 5;
const RECENT_ACTIVITY_LIMIT = 10;

export async function getPlatformDashboard(): Promise<PlatformDashboard> {
  const [totalUsers, activeUsers, disabledUsers, recentUsers, recentActivity] = await Promise.all([
    User.countDocuments(),
    User.countDocuments({ status: 'active' }),
    User.countDocuments({ status: 'disabled' }),
    User.find().sort({ createdAt: -1, _id: -1 }).limit(RECENT_USERS_LIMIT).populate(USER_POPULATE).lean<UserLean[]>(),
    listRecentAuditLogs(RECENT_ACTIVITY_LIMIT),
  ]);

  return {
    // Businesses are not modelled yet: report "unknown", never a made-up zero.
    totalBusinesses: null,
    totalUsers,
    activeUsers,
    disabledUsers,
    recentUsers: recentUsers.map(toUserDto),
    recentActivity,
  };
}
