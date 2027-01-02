# 本地基础设施

`compose.yaml` 定义 PostgreSQL、Redis 和 S3 兼容对象存储，仅用于本地开发。

```powershell
Copy-Item .env.example .env
docker compose up -d
pnpm --filter @calligraphy/api db:generate
pnpm --filter @calligraphy/api db:migrate
pnpm --filter @calligraphy/api db:seed
```

`db:migrate` 使用 `prisma migrate deploy`，不会创建迁移或要求重置已有数据库。开发新 schema 迁移时才使用 `db:migrate:dev`，并确保目标是允许重建的开发库。

当前工作机已安装 Docker 29.6.2；PostgreSQL 17、Redis 8、MinIO、22 组迁移、seed 和 17 项跨服务冒烟均已验证。`compose.override.yaml` 将 PostgreSQL/Redis 映射到 15432/16379，避免与其他本地工程冲突。

对象存储的 `latest` 镜像只用于本地开发；确定生产供应商后必须使用受支持、可审计的固定版本或托管服务。

## 生产镜像

`infrastructure/docker` 包含 API、Worker、AI、公开 Web 和管理后台的多阶段镜像。Web 与后台的 API 地址在构建时写入：

```powershell
docker build -f infrastructure/docker/Dockerfile.api -t calligraphy-api:local .
docker build -f infrastructure/docker/Dockerfile.worker -t calligraphy-worker:local .
docker build -f infrastructure/docker/Dockerfile.ai -t calligraphy-ai:local .
docker build --build-arg NEXT_PUBLIC_API_BASE_URL=https://api.example.com/api/v1 -f infrastructure/docker/Dockerfile.web -t calligraphy-web:local .
docker build --build-arg NEXT_PUBLIC_API_BASE_URL=https://api.example.com/api/v1 -f infrastructure/docker/Dockerfile.admin -t calligraphy-admin:local .
```

2026-08-06 五个镜像已在本机 Docker 29.6.2 实际构建通过，AI 运行层另完成应用导入冒烟；CI Linux 镜像矩阵也有通过记录。本地构建不替代 Registry 推送、签名、部署平台和生产运行验收。

隔离数据库和版本化对象误删恢复可运行 `pnpm recovery:local`；该命令只操作随机临时资源，边界和基线见 `docs/local-recovery-baseline.md`。

生产迁移、备份、回滚和上线门禁见 `infrastructure/OPERATIONS.md`。
