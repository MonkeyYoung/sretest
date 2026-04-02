# API Test K8s Deployment Guide

这是一版适合当前项目结构的 K8s 部署方法，拆分为：

- 前端：`apitest-web`
- 后端：`apitest-api`
- 数据库：`postgres:16-alpine`

当前清单按 **Traefik Ingress Controller** 适配，而不是 Nginx Ingress。

## 1. 镜像构建

在项目根目录执行：

```bash
export APITEST_VERSION=20260320-001
export APITEST_REGISTRY=registry.example.com

docker build \
  -f packages/web/Dockerfile \
  --build-arg VITE_API_BASE_URL= \
  -t ${APITEST_REGISTRY}/apitest-web:${APITEST_VERSION} \
  .

docker build \
  -f packages/server/Dockerfile \
  -t ${APITEST_REGISTRY}/apitest-api:${APITEST_VERSION} \
  .
```

说明：

- 当前项目默认通过同域 `/api` 反代访问后端，所以 `VITE_API_BASE_URL` 建议保持为空
- 不要再把它构建成 `/api`，否则前端可能会出现双 `/api/api/...` 请求

## 2. 推送镜像

```bash
docker push ${APITEST_REGISTRY}/apitest-web:${APITEST_VERSION}
docker push ${APITEST_REGISTRY}/apitest-api:${APITEST_VERSION}
```

## 3. 部署前需要修改的文件

### 修改镜像地址

编辑：

- `/home/monkey/superpowers/apitest/k8s/web-deployment.yaml`
- `/home/monkey/superpowers/apitest/k8s/api-deployment.yaml`

把：

- `registry.example.com/apitest-web:20260320-001`
- `registry.example.com/apitest-api:20260320-001`

改成你的真实镜像仓库地址。

推荐做法是每次发布都替换成新的版本号，不要继续使用 `latest`。

### 修改域名

编辑：

- `/home/monkey/superpowers/apitest/k8s/ingress.yaml`

把：

- `apitest.example.com`

改成你的测试环境域名。

这个域名需要解析到你集群里承载 Traefik 的节点 IP，或前置 VIP / LB。

### 修改数据库密码

编辑：

- `/home/monkey/superpowers/apitest/k8s/secret.yaml`

把：

- `POSTGRES_PASSWORD`
- `API_MONITOR_DATABASE_URL`

里的密码改掉。

### 调整性能相关配置

编辑：

- `/home/monkey/superpowers/apitest/k8s/configmap.yaml`

当前建议默认值：

- `PG_POOL_MAX=20`
- `PG_POOL_IDLE_TIMEOUT_MS=30000`
- `PG_POOL_CONNECTION_TIMEOUT_MS=5000`
- `PG_STATEMENT_TIMEOUT_MS=10000`
- `SCHEDULER_MONITOR_CONCURRENCY=4`
- `SCHEDULER_BOARD_ITEM_CONCURRENCY=4`

说明：

- 连接池参数用于避免数据库连接等待和长尾查询拖住 API
- 调度器并发上限用于避免同一秒内把所有到期探针一次性打出去

## 4. 部署顺序

建议按下面顺序执行：

```bash
kubectl apply -f k8s/namespace.yaml
kubectl apply -f k8s/configmap.yaml
kubectl apply -f k8s/secret.yaml
kubectl apply -f k8s/postgres-statefulset.yaml
kubectl apply -f k8s/api-deployment.yaml
kubectl apply -f k8s/web-deployment.yaml
kubectl apply -f k8s/ingress.yaml
```

## 5. 部署后检查

```bash
kubectl get pods -n apitest
kubectl get svc -n apitest
kubectl get ingress -n apitest
kubectl logs -n apitest deploy/apitest-api
kubectl logs -n apitest deploy/apitest-web
```

后端健康检查：

```bash
kubectl port-forward -n apitest svc/apitest-api 4000:4000
curl http://127.0.0.1:4000/health/live
curl http://127.0.0.1:4000/health/ready
```

## 6. 资源说明

### 前端

- `Deployment`
- `2` 副本
- Nginx 提供静态页面
- 通过 Traefik Ingress 对外暴露

### 后端

- `Deployment`
- 当前清单里默认 `2` 副本
- 注意：后端内置 scheduler，多副本会产生重复探测；如果测试环境先以稳定性优先，可以临时保留 `2` 副本验证 API 响应，但正式方案仍建议把 scheduler 从 API 进程里拆出，或将 API 副本先维持为 `1`

### 数据库

- `StatefulSet`
- `10Gi` PVC
- 使用官方 `postgres:16-alpine`

## 7. 日志与持久化

当前建议：

- 应用日志直接输出到 stdout/stderr
- 数据库使用 PVC 持久化

不建议给前端/后端单独挂日志盘，除非你的测试环境没有集群日志系统。

## 8. 下一步建议

后续如果要正式上生产，建议继续补：

- `TLS` 证书
- `imagePullSecrets`
- PostgreSQL 备份策略
- 后端 scheduler 拆分成独立 worker
- 更细的资源限制与 HPA

## 9. Traefik 说明

当前 `/home/monkey/superpowers/apitest/k8s/ingress.yaml` 使用的是：

- `traefik.ingress.kubernetes.io/router.entrypoints: web`

也就是走 Traefik 的 `web` 入口。

如果你后面要切 HTTPS，可以把 Ingress 注解改成：

```yaml
annotations:
  traefik.ingress.kubernetes.io/router.entrypoints: websecure
```

如果同时要 HTTP 和 HTTPS，再按你集群里的 Traefik 规范继续补证书和中间件。
