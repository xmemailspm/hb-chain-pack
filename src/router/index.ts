import { createRouter, createWebHashHistory, type RouteLocationNormalized } from 'vue-router'
import { getPacketStart, getRankLaunch, getSettingsStart } from '../utils/packetId'

const router = createRouter({
  history: createWebHashHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/homepack',
      alias: '/',
      name: 'home',
      component: () => import('../views/HomeView.vue')
    },
    {
      path: '/redpack',
      name: 'redpack',
      component: () => import('../views/PacketDetailsView.vue')
    },
    {
      path: '/packet/details',
      redirect: to => ({ name: 'redpack', query: to.query, hash: to.hash })
    },
    {
      path: '/leaderboard',
      name: 'leaderboard',
      component: () => import('../views/LeaderboardView.vue')
    },
    {
      path: '/history',
      name: 'history',
      component: () => import('../views/HistoryView.vue')
    },
    {
      path: '/settings',
      name: 'settings',
      component: () => import('../views/SettingsView.vue')
    }
  ]
})

let launchHandled = false

async function waitSettingsStart(to: RouteLocationNormalized) {
  const startedAt = Date.now()
  do {
    const start = getSettingsStart(to)
    if (start) return start
    await new Promise(resolve => window.setTimeout(resolve, 50))
  } while (Date.now() - startedAt < 1500)
}
router.beforeEach(async (to) => {
  if (launchHandled) return true
  launchHandled = true
  const explicitGroupId = typeof to.query.groupId === 'string' && to.query.groupId.trim()
  if (to.name === 'history' && explicitGroupId) return true
  // 冷启动时旧链接中的群编号只是验签入口，只有本群指令显式指定单群。
  if (to.name === 'leaderboard' && explicitGroupId) {
    const start = getRankLaunch(to)
    const entry = start?.id || to.query.entryGroupId || explicitGroupId
    return { name: 'leaderboard', query: { groupId: start?.local ? start.id : '0', entryGroupId: entry }, replace: true }
  }
  if (to.name === 'settings' && typeof to.query.groupId === 'string' && typeof to.query.robotId === 'string') return true

  const settingsStart = await waitSettingsStart(to)
  if (settingsStart) {
    if (to.name === 'settings' && to.query.groupId === settingsStart.groupId && to.query.robotId === settingsStart.robotId) return true
    return { name: 'settings', query: settingsStart, replace: true }
  }
  const rankGroupId = getRankLaunch(to)
  if (rankGroupId) {
    return { name: 'leaderboard', query: { groupId: rankGroupId.local ? rankGroupId.id : "0", entryGroupId: rankGroupId.id }, replace: true }
  }
  const start = getPacketStart(to)
  if (!start) return true
  const destination = start.destination === 'records' ? 'redpack' : 'home'
  if (to.name === destination && to.query.packId === start.packId) return true
  return {
    name: destination,
    query: { packId: start.packId },
    replace: true
  }
})

export default router
