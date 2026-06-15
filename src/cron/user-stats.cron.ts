import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { UserService } from '../user/user.service';

@Injectable()
export class UserStatsCron {
  private readonly logger = new Logger(UserStatsCron.name);

  constructor(private readonly userService: UserService) {}

  @Cron('0 1 * * *', { name: 'daily-stats' })
  async handleDailyStats(): Promise<void> {
    this.logger.log('[CronJob] 일별 신규 가입자 집계 시작');

    try {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const from = new Date(yesterday.setHours(0, 0, 0, 0));
      const to = new Date(yesterday.setHours(23, 59, 59, 999));

      const count = await this.userService.countNewUsers(from, to);
      this.logger.log(`[CronJob] 일별 신규 가입자: ${count}명`);
    } catch (error) {
      this.logger.error(
        '[CronJob] 일별 신규 가입자 집계 실패',
        (error as Error).stack,
      );
    }
  }

  @Cron('0 2 * * 1', { name: 'weekly-stats' })
  async handleWeeklyStats(): Promise<void> {
    this.logger.log('[CronJob] 주별 신규 가입자 집계 시작');

    try {
      const to = new Date();
      const from = new Date();
      from.setDate(from.getDate() - 7);

      const count = await this.userService.countNewUsers(from, to);
      this.logger.log(`[CronJob] 주별 신규 가입자: ${count}명`);
    } catch (error) {
      this.logger.error(
        '[CronJob] 주별 신규 가입자 집계 실패',
        (error as Error).stack,
      );
    }
  }

  @Cron('0 3 1 * *', { name: 'monthly-stats' })
  async handleMonthlyStats(): Promise<void> {
    this.logger.log('[CronJob] 월별 신규 가입자 집계 시작');

    try {
      const now = new Date();
      const from = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const to = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);

      const count = await this.userService.countNewUsers(from, to);
      this.logger.log(`[CronJob] 월별 신규 가입자: ${count}명`);
    } catch (error) {
      this.logger.error(
        '[CronJob] 월별 신규 가입자 집계 실패',
        (error as Error).stack,
      );
    }
  }
}
