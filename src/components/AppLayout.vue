<script setup>
// 전역 앱 셸: 상단 네비게이션 + 본문 슬롯 + 푸터. (라우트 화면을 감싼다)
import LanguageSelector from '@/components/LanguageSelector.vue'
import { useLocale } from '@/composables/useLocale.js'

const { t } = useLocale()
</script>

<template>
  <div class="app-shell">
    <header class="topbar">
      <RouterLink class="brand" to="/">
        <!-- 새 SVG 아이콘: 파란색 베이스, 브랜드 텍스트 색과 동일 -->
        <span class="brand-icon" aria-hidden="true">
          <svg
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            focusable="false"
            role="img"
          >
            <defs>
              <linearGradient
                id="brandGradient"
                x1="0"
                y1="0"
                x2="24"
                y2="24"
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0" stop-color="#4f46e5" />
                <stop offset="1" stop-color="#ec4899" />
              </linearGradient>
            </defs>
            <!-- 그라데이션 베이스 -->
            <rect x="1" y="1" width="22" height="22" rx="6" fill="url(#brandGradient)" />
            <!-- 흰색 심볼(위치 핀 + 하트) -->
            <path
              d="M12 7.5C10.62 7.5 9.5 8.62 9.5 10C9.5 11.38 10.62 12.5 12 12.5C13.38 12.5 14.5 11.38 14.5 10C14.5 8.62 13.38 7.5 12 7.5Z"
              fill="#ffffff"
            />
            <path
              d="M12 13.2C9.8 11.4 6 8.2 6 6.2C6 3.9 8 2 10.3 2C11.3 2 12.1 2.4 12.6 3.1C13.1 2.4 13.9 2 14.9 2C17.2 2 19.2 3.9 19.2 6.2C19.2 8.2 15.4 11.4 13.2 13.2C12.7 13.6 12.1 13.6 12 13.2Z"
              fill="rgba(255,255,255,0.95)"
            />
          </svg>
        </span>
        <span class="brand-text">LocalHub</span>
      </RouterLink>
      <div class="topbar-actions">
        <nav class="nav-links" :aria-label="t('layout.primaryNav')">
          <RouterLink to="/">{{ t('layout.nav.home') }}</RouterLink>
          <RouterLink to="/community">{{ t('layout.nav.community') }}</RouterLink>
          <RouterLink to="/places">{{ t('layout.nav.places') }}</RouterLink>
          <RouterLink to="/festivals">{{ t('layout.nav.festivals') }}</RouterLink>
          <RouterLink to="/chatbot">{{ t('layout.nav.chatbot') }}</RouterLink>
        </nav>
        <LanguageSelector />
      </div>
    </header>

    <div class="main-content">
      <slot />
    </div>

    <footer class="footer">
      <p>{{ t('layout.footer') }}</p>
    </footer>
  </div>
</template>

<style scoped>
.app-shell {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  background: transparent;
  color: #1f2430;
}
.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  padding: 12px 20px;
  background: rgba(255, 255, 255, 0.9);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid var(--glass-border);
  box-shadow: var(--shadow-sm);
  position: sticky;
  top: 0;
  z-index: 100;
}

/* 브랜드: 아이콘 + 텍스트 */
.brand {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-weight: 800;
  font-size: 1.15rem;
  text-decoration: none;
}
.brand-icon {
  display: inline-flex;
  width: 28px;
  height: 28px;
  align-items: center;
  justify-content: center;
  filter: drop-shadow(0 4px 10px rgba(79, 70, 229, 0.35));
}
.brand-text {
  line-height: 1;
  background: var(--gradient-primary);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}
.topbar-actions {
  flex: 1 1 auto;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  flex-wrap: wrap;
}

/* 네비게이션 */
.nav-links {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.nav-links a {
  padding: 6px 12px;
  border-radius: 999px;
  text-decoration: none;
  color: #51607a;
  font-size: 0.9rem;
  font-weight: 600;
  transition:
    background var(--transition-fast),
    color var(--transition-fast);
}
.nav-links a:hover {
  background: rgba(79, 70, 229, 0.1);
  color: var(--primary);
}
/* Vue Router 가 현재 경로 링크에 부여하는 클래스로 활성 메뉴를 표시한다. */
.nav-links a.router-link-active {
  background: var(--gradient-primary);
  color: #fff;
  box-shadow: var(--shadow-button);
}
.nav-links a:focus-visible,
.brand:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: 2px;
}
.main-content {
  flex: 1 1 auto;
  width: 100%;
  max-width: 960px;
  margin: 0 auto;
  padding: 24px 20px;
  box-sizing: border-box;
}
.footer {
  padding: 16px 20px;
  border-top: 1px solid #e2e6ec;
  background: #fff;
  color: #8b94a3;
  font-size: 0.82rem;
  text-align: center;
}
.footer p {
  margin: 0;
}
@media (max-width: 760px) {
  .topbar {
    align-items: flex-start;
  }
  .topbar-actions {
    flex-basis: 100%;
    justify-content: space-between;
  }
  .nav-links {
    flex: 1 1 240px;
  }
}
</style>
