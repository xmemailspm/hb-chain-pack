# 群接龙红包

基于 Vue 3、TypeScript、Vue Router 和 Vite 的最小前端项目。仓库不包含业务页面、接口和第三方平台接入，可在此基础上开始新项目。

## 环境

- Node.js >= 20.15.0
- pnpm >= 10.30.2

## 开发

```bash
pnpm install
pnpm dev
```

开发服务默认运行在 `http://localhost:4321`。

## 检查与构建

```bash
pnpm lint
pnpm build
pnpm preview
```

## 目录

```text
src/
  assets/       全局样式
  router/       路由配置
  views/        页面组件
  App.vue       应用根组件
  main.ts       应用入口
```

页面从 `src/views/HomeView.vue` 开始。新增页面后，在 `src/router/index.ts` 中注册路由。项目使用 hash 路由，构建产物位于 `dist/`。

## 红包解锁接口

打开 `/#/homepack?packId=123` 时，页面从 `packId` 参数读取红包 ID，并从 `Telegram.WebApp.initData` 读取 Telegram 原始验证字符串。输入六位支付密码后，请求 `POST /app/hbjl/unlock`，请求体包含 `packId`、`pwd` 和 `initData`。接口确认成功后才展示开红包封面；缺少红包 ID 或 Telegram 验证字符串时不会发起请求。

Telegram 启动链接的 `startapp=hbjl_records_123` 和 `startapp=hbjl_7` 分别解析为红包 ID `123` 和 `7`。页面优先读取显式 `packId`，随后依次读取 Telegram `initData` 中的 `start_param`、`initDataUnsafe.start_param` 以及页面 URL 中的 `tgWebAppStartParam` 或 `startapp`。只有真实的 `initData` 存在时才会提交解锁请求。

开发和生产构建分别从 `.env.development`、`.env.production` 中读取 `VITE_GLOBAL_API_URL`，当前均为 `https://hbbootapi.fina.icu`。前端直接请求 `${VITE_GLOBAL_API_URL}/app/hbjl/unlock`，不使用 Vite 代理。修改环境变量后需要重新启动开发服务器或重新构建。跨域请求需要接口服务允许实际页面来源；当前接口对本地 `http://127.0.0.1:4323` 的预检请求返回 403。

点击「开」时，页面从同一基础地址请求 `POST /app/hbjl/claim`，请求体为 `packId` 和原始 `Telegram.WebApp.initData`。请求与金币动画并行；成功后将接口返回的 `amount`、`claimedCount` 和 `totalCount` 展示在领取详情页，失败时留在红包封面并允许重试。目前目标域名对 `/app/hbjl/claim` 的空参数 POST 和本地预检请求返回 nginx 404；真实领取需要服务端部署该路径并允许页面来源。
