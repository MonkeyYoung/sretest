# API SRE Monitor

基于 `React + Express + PostgreSQL` 的 API 可用性、延迟、实时看板与开发者工具平台。

## 默认启动方式

项目默认使用 **Docker Compose 后台启动**，并以 **离线镜像 + 本地增量构建** 的方式运行：

- `postgres` 直接使用离线镜像
- `api` 基于离线后端镜像覆盖当前本地 `dist`
- `web` 基于离线前端镜像覆盖当前本地 `dist`

这样既满足 `docker build + docker run`，也不依赖外网拉取基础镜像。

## 环境要求

- Docker
- Docker Compose
- Node.js 20（仅用于在宿主机先生成最新 `dist`）

验证命令：

```bash
docker --version
docker compose version
node -v
```

## 离线镜像包

当前机器默认使用这 3 个离线镜像包：

- `/root/docker/sre_pg.tar`
- `/root/docker/sre_api.tar`
- `/root/docker/sre_web.tar`

首次使用时先导入并打标签：

```bash
docker load -i /root/docker/sre_pg.tar
docker load -i /root/docker/sre_api.tar
docker load -i /root/docker/sre_web.tar

docker tag sha256:20edbde7749f822887a1a022ad526fde0a47d6b2be9a8364433605cf65099416 apitest-postgres:offline
docker tag sha256:f34df0a260feb08e26bdbf2f6a56a2b55be07bc55291fa4947f2766fbc83292c apitest-api:offline
docker tag sha256:160d88f1cf7b6b67a9f4ff59622f9a43f4c35f7c81539d09d46902d22375236e apitest-web:offline
```

## 开发环境镜像发布策略

开发环境不再直接运行固定的 `apitest-api:local` / `apitest-web:local`。

默认规则：

- 每次本地发布都生成一组新的开发镜像 tag
- tag 格式固定为 `YYYYMMDD-00x`
- `api` 和 `web` 使用同一个发布号，例如：
  - `apitest-api:20260324-001`
  - `apitest-web:20260324-001`
- Compose 通过 `.compose-images.env` 读取本次实际运行的镜像 tag

这样做的目的只有一个：避免容器名没变，但实际还在跑旧镜像。

### 开发环境发布命令

在项目根目录执行：

```bash
npm run docker:release:dev
```

这条命令会自动完成：

- 构建最新 `server` 和 `web` 的 `dist`
- 计算当天的下一个 tag，例如 `20260324-001`
- 构建：
  - `apitest-api:YYYYMMDD-00x`
  - `apitest-web:YYYYMMDD-00x`
- 生成 `.compose-images.env`
- 用本次 tag 启动 `docker compose`

发布完成后，正式入口仍然是：

- 前端：`http://localhost:8080`
- 后端健康检查：`http://localhost:4000/health`
- 通过前端反代访问健康检查：`http://localhost:8080/health`

默认账号：

- `admin / 123456`
- `viewer / 123456`

### 当前运行版本查看

查看本次 Compose 使用的镜像 tag：

```bash
cat .compose-images.env
```

查看容器实际运行的镜像：

```bash
docker inspect -f '{{.Config.Image}}' apitest-api
docker inspect -f '{{.Config.Image}}' apitest-web
```

## 启动步骤

### 推荐方式

开发环境默认使用版本化镜像发布：

```bash
npm run docker:release:dev
```

### 兼容方式

如果只是临时验证 Compose 配置，仍然可以手动执行：

```bash
npm run build -w @apitest/server
npm run build -w @apitest/web

docker compose up --build -d
```

但这条命令只适合临时验证，不作为开发环境正式发布策略。

### 前端更新排查

如果容器已经重建，但浏览器页面看起来还是旧代码，优先检查这 3 项：

1. 直接看当前入口 HTML 是否已经指向最新 bundle：

```bash
curl -s http://localhost:8080 | head -20
```

2. 再看容器里的静态资源版本：

```bash
docker exec apitest-web sh -lc 'cat /usr/share/nginx/html/index.html'
```

3. 只要上面两处都已经是新 hash，页面仍像旧代码，通常就是浏览器缓存了旧的 `index.html`。当前 `nginx` 已对 SPA HTML 壳关闭缓存；重建前端后刷新页面即可拿到新 bundle。

如果浏览器工具或桌面 Chrome 仍然执着地显示旧页面壳，可以临时带一个查询参数做一次确认：

```bash
http://localhost:8080/boards?v=20260324
```

只要带时间戳的地址已经加载到新 bundle，就说明服务端镜像没问题，剩下的是浏览器对旧页面壳的复用。

如果页面资源已经是新 bundle，但接口行为仍像旧代码，继续检查 API 容器里的构建产物：

```bash
docker exec apitest-api sh -lc 'grep -n "Invalid board order payload\\|Invalid board payload" /app/packages/server/dist/app.js | head -20'
```

如果需要单独刷新后端镜像，优先按下面顺序执行：

```bash
npm run build -w @apitest/server
docker build -f packages/server/Dockerfile.offline -t apitest-api:local .
docker compose up -d api
```

## 常用命令

按开发环境发布策略启动：

```bash
npm run docker:release:dev
```

清理旧的开发镜像 tag，默认每个服务保留最近 5 个版本，并自动保留当前运行版本：

```bash
npm run docker:prune:dev
```

如果要修改保留数量：

```bash
npm run docker:prune:dev -- 8
```

兼容方式后台启动：

```bash
docker compose up --build -d
```

查看容器状态：

```bash
docker compose ps
```

查看日志：

```bash
docker compose logs -f
```

只看后端日志：

```bash
docker compose logs -f api
```

只看前端日志：

```bash
docker compose logs -f web
```

停止服务：

```bash
docker compose down
```

停止并删除数据库数据卷：

```bash
docker compose down -v
```

## 容器关系

- 前端容器会将 `/api/*` 和 `/health` 反向代理到后端容器
- 后端容器使用：

```text
postgres://postgres:postgres@postgres:5432/apitest
```

连接 PostgreSQL 容器

## 端口说明

- `8080` -> 前端容器 `80`
- `4000` -> 后端容器 `4000`
- PostgreSQL 仅在 Docker 网络内使用，默认不直接暴露宿主机端口

## 数据持久化

PostgreSQL 数据使用 Docker volume：

- `postgres-data`

查看 volume：

```bash
docker volume ls | grep postgres-data
```

## 故障排查

检查健康检查：

```bash
curl http://localhost:4000/health
curl http://localhost:8080/health
```

检查 API 登录接口：

```bash
curl -i -X POST http://localhost:8080/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"123456"}'
```

进入 PostgreSQL 容器：

```bash
docker compose exec postgres psql -U postgres -d apitest
```

进入后端容器：

```bash
docker compose exec api sh
```

进入前端容器：

```bash
docker compose exec web sh
```

## 开发环境旧镜像清理策略

开发环境镜像清理只处理以下 tag：

- `apitest-api:YYYYMMDD-00x`
- `apitest-web:YYYYMMDD-00x`

不会删除：

- 当前运行中的镜像 tag
- 每个服务最近 `5` 个开发 tag
- `apitest-api:offline`
- `apitest-web:offline`

执行命令：

```bash
npm run docker:prune:dev
```

如果你一天内发版很多次，建议在确认版本稳定后执行一次，避免后面又误用旧镜像。

## 构建原理

- `packages/server/Dockerfile.offline`
  - 以 `apitest-api:offline` 为基础镜像
  - 覆盖当前本地 `packages/server/dist`

- `packages/web/Dockerfile.offline`
  - 以 `apitest-web:offline` 为基础镜像
  - 覆盖当前本地 `packages/web/dist`
  - 同时更新 `nginx.conf`

这意味着：开发环境代码改动后，优先执行：

```bash
npm run docker:release:dev
```

如果只是排查 Dockerfile 或 compose 变更，再使用：

```bash
docker compose up --build -d
```

## 测试环境镜像构建与发布

测试环境推荐使用**版本化 tag**，不要继续使用 `latest`。

### 1. 先构建最新产物

```bash
npm run build -w @apitest/server
npm run build -w @apitest/web
```

### 2. 选择一个版本号

例如：

```bash
export APITEST_VERSION=20260320-001
export APITEST_REGISTRY=registry-qktest.docker.io/spring-boot
```

### 3. 构建测试环境镜像

```bash
docker build \
  -f packages/server/Dockerfile \
  -t ${APITEST_REGISTRY}/apitest-api:${APITEST_VERSION} \
  .

docker build \
  -f packages/web/Dockerfile \
  --build-arg VITE_API_BASE_URL= \
  -t ${APITEST_REGISTRY}/apitest-web:${APITEST_VERSION} \
  .
```

说明：

- 前端这里默认使用同源 `/api` 代理，所以 `VITE_API_BASE_URL` 保持为空
- 不要再传 `/api`，否则可能会把请求拼成双 `/api/api/...`
- 前端镜像内的 `nginx` 在测试环境/K8s 中必须反代到 `apitest-api:4000`
- 如果测试环境 `apitest-web` 出现 `CrashLoopBackOff`，优先检查是否仍在使用旧的 web 镜像，旧镜像里可能还写着 `proxy_pass http://api:4000`

### 4. 推送镜像

```bash
docker push ${APITEST_REGISTRY}/apitest-api:${APITEST_VERSION}
docker push ${APITEST_REGISTRY}/apitest-web:${APITEST_VERSION}
```

### 5. 更新 K8s 清单里的镜像 tag

编辑：

- [/home/monkey/superpowers/apitest/k8s/api-deployment.yaml](/home/monkey/superpowers/apitest/k8s/api-deployment.yaml)
- [/home/monkey/superpowers/apitest/k8s/web-deployment.yaml](/home/monkey/superpowers/apitest/k8s/web-deployment.yaml)

把镜像改成这次发布的版本号，例如：

```yaml
image: registry.example.com/apitest-api:20260320-001
image: registry.example.com/apitest-web:20260320-001
```

建议改成你这次发布的真实版本，例如：

```yaml
image: registry-qktest.docker.io/spring-boot/sre-test-api:20260321-02
image: registry-qktest.docker.io/spring-boot/sre-test-web:20260321-02
```

### 6. 发布到测试环境

```bash
kubectl apply -f k8s/namespace.yaml
kubectl apply -f k8s/configmap.yaml
kubectl apply -f k8s/secret.yaml
kubectl apply -f k8s/postgres-statefulset.yaml
kubectl apply -f k8s/api-deployment.yaml
kubectl apply -f k8s/web-deployment.yaml
kubectl apply -f k8s/ingress.yaml
```

### 7. 发布后检查

```bash
kubectl get pods -n apitest -o wide
kubectl get svc -n apitest
kubectl get ingress -n apitest
kubectl rollout status deployment/apitest-api -n apitest
kubectl rollout status deployment/apitest-web -n apitest
```

如果需要快速验证：

```bash
curl http://你的域名/health
curl -i -X POST http://你的域名/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"123456"}'
```

如果 `apitest-web` 启动失败，再额外检查：

```bash
kubectl describe pod -n apitest -l app=apitest-web
kubectl logs -n apitest deploy/apitest-web --tail=100
```

常见原因：

- 前端镜像版本没有更新，仍然使用了旧的 `nginx.conf`
- `nginx` 反代目标仍然写成 `api:4000`，而不是 K8s Service `apitest-api:4000`
