import { Module } from '@nestjs/common';
import { UserModule } from '../user/user.module';
import { UserStatsCron } from './user-stats.cron';

@Module({
  imports: [UserModule],
  providers: [UserStatsCron],
})
export class CronModule {}
