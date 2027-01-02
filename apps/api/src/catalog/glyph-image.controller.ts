import { createHash } from "node:crypto";
import {
  Controller,
  Get,
  Header,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  StreamableFile,
} from "@nestjs/common";
import { ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { PrismaService } from "../database/prisma.service.js";
import {
  OBJECT_STORAGE,
  type ObjectStorage,
} from "../upload/object-storage.js";
import { masterImageKey, masterSelect } from "./prisma-catalog.repository.js";

const limit = 10 * 1024 * 1024;

@ApiTags("catalog")
@Controller("content/glyphs")
export class GlyphImageController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  @Get(":glyphId/:filename")
  @Header("Cache-Control", "private, no-store")
  @Header("Cross-Origin-Resource-Policy", "cross-origin")
  @ApiOkResponse({
    description: "仅返回当前授权的已发布裁图",
    content: { "image/webp": { schema: { type: "string", format: "binary" } } },
  })
  async image(
    @Param("glyphId", new ParseUUIDPipe()) glyphId: string,
    @Param("filename") filename: string,
  ) {
    if (filename !== "glyph.webp" && filename !== "thumbnail.webp")
      throw new NotFoundException();
    const key = `content/glyphs/${glyphId}/${filename}`;
    const currentChecksum = async () => {
      const glyph = await this.prisma.glyph.findUnique({
        where: { id: glyphId },
        select: masterSelect,
      });
      if (!glyph || masterImageKey(glyph) !== key)
        throw new NotFoundException();
      const asset = glyph.assets.find(
        (row) =>
          row.objectKey === key &&
          row.kind === (filename === "glyph.webp" ? "GLYPH_CROP" : "THUMBNAIL"),
      );
      if (!asset) throw new NotFoundException();
      return asset.checksum;
    };
    const checksum = await currentChecksum();
    const bytes = await this.storage
      .readPrivateObject(key, limit)
      .catch(() => null);
    if (
      !bytes?.length ||
      bytes.length > limit ||
      createHash("sha256").update(bytes).digest("hex") !== checksum ||
      (await currentChecksum()) !== checksum
    )
      throw new NotFoundException();
    return new StreamableFile(bytes, { type: "image/webp" });
  }
}
