import { ApiProperty } from '@nestjs/swagger';

export class TokenResponseDto {
  @ApiProperty({ description: 'JWT Access Token (개발 환경에서만 반환, 운영은 쿠키로 전달)', required: false })
  accessToken?: string;

  @ApiProperty({ description: '사용자 ID' })
  userId: string;

  @ApiProperty({ description: '이메일' })
  email: string;
}
