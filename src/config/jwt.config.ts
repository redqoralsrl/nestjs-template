import { registerAs } from '@nestjs/config';

function parseExpiryMs(expiry: string): number {
  const match = expiry.match(/^(\d+)([smhd])$/);
  if (!match) return 15 * 60 * 1000;
  const n = parseInt(match[1], 10);
  const multipliers: Record<string, number> = {
    s: 1_000,
    m: 60_000,
    h: 3_600_000,
    d: 86_400_000,
  };
  return n * multipliers[match[2]];
}

export const jwtConfig = registerAs('jwt', () => {
  const accessExpiry = process.env.JWT_ACCESS_EXPIRY || '15m';
  return {
    accessSecret: process.env.JWT_ACCESS_SECRET || '',
    accessExpiry,
    accessExpiryMs: parseExpiryMs(accessExpiry),
  };
});
