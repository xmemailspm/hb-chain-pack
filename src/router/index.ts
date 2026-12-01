import { createRouter, createWebHashHistory } from 'vue-router'

const router = createRouter({
  history: createWebHashHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      alias: '/homepack',
      name: 'home',
      component: () => import('../views/HomeView.vue')
    },
    {
      path: '/packet/details',
      name: 'packet-details',
      component: () => import('../views/PacketDetailsView.vue')
    },
    {
      path: '/leaderboard',
      name: 'leaderboard',
      component: () => import('../views/LeaderboardView.vue')
    }
  ]
})

export default router
