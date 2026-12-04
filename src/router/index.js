import { createRouter, createWebHistory } from 'vue-router'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'home',
      component: () => import('@/views/HomeView.vue'),
    },
    {
      path: '/community',
      name: 'community',
      component: () => import('@/views/CommunityView.vue'),
    },
    {
      path: '/community/new',
      name: 'community-create',
      component: () => import('@/views/CommunityCreateView.vue'),
    },
    {
      path: '/community/:id',
      name: 'community-detail',
      component: () => import('@/views/CommunityDetailView.vue'),
    },
    {
      path: '/community/:id/edit',
      name: 'community-edit',
      component: () => import('@/views/CommunityEditView.vue'),
    },
    {
      path: '/places',
      name: 'places',
      component: () => import('@/views/PlacesView.vue'),
    },
    {
      path: '/festivals',
      name: 'festivals',
      // 축제 캘린더 페이지는 해당 경로에 진입할 때 불러온다.
      component: () => import('@/views/FestivalCalendarView.vue'),
    },
    {
      path: '/chatbot',
      name: 'chatbot',
      component: () => import('@/views/ChatbotView.vue'),
    },
  ],
})

export default router