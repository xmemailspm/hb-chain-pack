# 群接龙红包

基于 Vue 3、TypeScript、Vue Router 和 Vite 的 Telegram 群接龙红包前端，包含红包领取、排行榜、历史明细和个人设置。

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

`npm run build:test` 使用 `.env.development` 的接口配置，将测试包输出到 `dist-test/`。测试环境支持 `VITE_API_ENCRYPT=false`。

`npm run build` 使用 `.env.production`，将生产包输出到 `dist/`。生产构建要求 `VITE_API_ENCRYPT=true`，并且构建环境需提供有效的 `VITE_API_PUBLIC_KEY`。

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

打开 `/#/homepack?packId=123` 时，页面从 `packId` 参数读取红包 ID，并从 `Telegram.WebApp.initData` 读取 Telegram 原始验证字符串。输入 4 至 20 位支付密码后，请求 `POST /app/hbjl/unlock`，请求体包含 `packId`、`pwd` 和 `initData`。接口确认成功后才展示开红包封面；缺少红包 ID 或 Telegram 验证字符串时不会发起请求。

Telegram 快捷入口 `startapp=hbjl_records_123` 会进入 `/#/redpack?packId=123` 查看领取详情；`startapp=hbjl_7` 会进入 `/#/homepack?packId=7` 查看红包封面。分享入口 `startapp=hbjl_f_207_5` 也会进入红包封面，并将第一个数字 `207` 作为 `packId`。查询到本人已领取或红包已完结时自动进入对应领取详情。旧详情路径 `/#/packet/details` 会跳转到 `/#/redpack` 并保留查询参数。首次进入时，红包启动参数决定页面与 `packId`，即使初始 URL 留有旧的 `packId`；页面请求始终使用 SDK 提供的原始 `initData`。

开发和生产构建分别从 `.env.development`、`.env.production` 中读取 `VITE_GLOBAL_API_URL`，当前均为 `https://hbbootapi.fina.icu`。前端直接请求 `${VITE_GLOBAL_API_URL}/app/hbjl/unlock`，不使用 Vite 代理。修改环境变量后需要重新启动开发服务器或重新构建。跨域请求需要接口服务允许实际页面来源；当前接口对本地 `http://127.0.0.1:4323` 的预检请求返回 403。

点击「开」时，页面从同一基础地址请求 `POST /app/hbjl/claim`，请求体为 `packId` 和原始 `Telegram.WebApp.initData`。请求与金币动画并行；成功后将接口返回的 `amount`、`claimedCount` 和 `totalCount` 展示在领取详情页，失败时留在红包封面并允许重试。目前目标域名对 `/app/hbjl/claim` 的空参数 POST 和本地预检请求返回 nginx 404；真实领取需要服务端部署该路径并允许页面来源。

## 排行榜接口

排行榜机器人入口 `https://t.me/hbjlg_bot/c?startapp=hbjl_rank_2` 进入 `/#/leaderboard?groupId=2`。即使初始页面地址仍是 `/redpack`，排行榜启动参数也优先分流；进入排行榜后切换群聊写入的 `groupId` 在刷新时保留。排行榜请求 `POST /app/hbjl/rank`，发送群业务 ID 和 Telegram 原始 `initData`；群、日期或榜单切换时从第一页查询。玩家列表使用 `nextCursor` 追加分页，群选择器使用独立的 `nextGroupCursor` 加载更多群聊。

## 个人设置与红包详情返回

个人设置入口 `startapp=hbjl_settings_<groupId>_<robotId>` 进入 `/#/settings?groupId=...&robotId=...`。设置查询、通知偏好及自动抢包更新、官方群同步均传群业务 ID、机器人 ID 和 Telegram 原始 `initData`。通知偏好与一键停止对本人所有群生效。领取详情使用 `POST /app/hbjl/packContext` 根据红包 `packId` 和 `initData` 查询所属群和机器人，获得两个 ID 后才允许返回个人设置。

## 历史明细

排行榜标题右侧的「历史明细」进入 `/#/history?groupId=...`，沿用排行榜当前群和日期。五个 Tab（全部、发包明细、领包明细、发包反水、群主分成）通过 `POST /app/hbjl/history` 查询真实数据。首屏与续页均传 `groupId`、北京时间日期 `date`、原始 Telegram `initData` 及类型 `type`，续页额外传服务端返回的 `cursor`。顶部汇总使用首屏 `summary`，续页追加记录而不重新计算金额；切换标签或日期时重新查询。需要在 Telegram 小程序中打开以获取有效凭证。
