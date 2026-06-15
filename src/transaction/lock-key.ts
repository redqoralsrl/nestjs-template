/**
 * Advisory Lock 키 중앙 관리.
 * 도메인별 상수와 런타임 ID를 포함한 동적 키를 타입 안전하게 제공합니다.
 *
 * @example
 * LockKey.USER.REGISTER              // 'lock:user:register'
 * LockKey.USER.UPDATE('user-uuid')   // 'lock:user:update:user-uuid'
 * LockKey.for('payment', invoiceId)  // 'lock:payment:<invoiceId>'
 */
export const LockKey = {
  USER: {
    REGISTER: 'lock:user:register',
    UPDATE: (userId: string) => `lock:user:update:${userId}`,
  },

  for: (...parts: (string | number)[]): string => `lock:${parts.join(':')}`,
} as const;
