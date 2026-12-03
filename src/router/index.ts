import { createRouter, createWebHashHistory } from 'vue-router'
import { getPacketStart, getRankStartGroupId } from '../utils/packetId'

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
    }
  ]
})

let launchHandled = false
router.beforeEach((to) => {
  if (launchHandled) return true
  launchHandled = true
  const explicitGroupId = typeof to.query.groupId === 'string' && to.query.groupId.trim()
  if (to.name === 'leaderboard' && explicitGroupId) return true

  const rankGroupId = getRankStartGroupId(to)
  if (rankGroupId) {
    return { name: 'leaderboard', query: { groupId: rankGroupId }, replace: true }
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
