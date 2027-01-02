import { Controller, Get, Inject, Param, StreamableFile } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";

import { PracticeService } from "./practice.service.js";

@ApiTags("shares")
@Controller("shares")
export class PublicShareController {
  constructor(
    @Inject(PracticeService) private readonly service: PracticeService,
  ) {}

  @Get(":token/images/:sequence")
  @ApiOperation({ summary: "按分享权限获取指定顺序的练习预览图" })
  async getShareImage(
    @Param("token") token: string,
    @Param("sequence") sequence: string,
  ) {
    return new StreamableFile(
      await this.service.getPublicShareImage(token, sequence),
      { type: "image/jpeg" },
    );
  }

  @Get(":token/summary")
  @ApiOperation({ summary: "查看不含用户图片地址的公开练习分享摘要" })
  getShareSummary(@Param("token") token: string) {
    return this.service.getPublicShareSummary(token);
  }

  @Get(":token")
  @ApiOperation({ summary: "查看未撤销且未过期的公开练习分享" })
  getShare(@Param("token") token: string) {
    return this.service.getPublicShare(token);
  }
}
