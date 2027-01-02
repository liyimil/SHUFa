import { Module } from "@nestjs/common";

import { DatabaseModule } from "../database/database.module.js";
import { CatalogController } from "./catalog.controller.js";
import { CATALOG_REPOSITORY } from "./catalog.repository.js";
import { CatalogService } from "./catalog.service.js";
import { PrismaCatalogRepository } from "./prisma-catalog.repository.js";
import { GlyphController } from "./glyph.controller.js";
import { GlyphImageController } from "./glyph-image.controller.js";
import { UploadModule } from "../upload/upload.module.js";

@Module({
  controllers: [CatalogController, GlyphController, GlyphImageController],
  imports: [DatabaseModule, UploadModule],
  providers: [
    CatalogService,
    {
      provide: CATALOG_REPOSITORY,
      useClass: PrismaCatalogRepository,
    },
  ],
})
export class CatalogModule {}
