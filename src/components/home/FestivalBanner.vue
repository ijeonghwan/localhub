<script setup>
import { ref } from 'vue'

const visible = ref(true)

function closeBanner() {
  visible.value = false
}
</script>

<template>
  <div
    v-if="visible"
    class="ad-banner"
    role="region"
    aria-label="2026 N서울타워 글로벌 나이트 워크 광고"
  >
    <div class="ad-overlay" />
    <div class="ad-inner">
      <div class="ad-left">
        <span class="sponsored">광고</span>
        <h2 class="ad-title">2026 N서울타워<br /><span class="accent">글로벌 나이트 워크</span></h2>
        <p class="ad-sub">
          빛과 음악이 어우러진 야간 체험! 특별 전시 · 라이브 퍼포먼스 · 한정 이벤트
        </p>
        <p class="ad-meta">2026.08.01 — 2026.10.31 · N서울타워 전망대 일대</p>
      </div>

      <button class="ad-close" @click="closeBanner" aria-label="배너 닫기">✕</button>
    </div>
  </div>
</template>

<style scoped>
.ad-banner {
  width: 100%;
  border-radius: 12px;
  overflow: hidden;
  position: relative;
  margin: 0 auto 18px;
  box-shadow: 0 6px 24px rgba(2, 6, 23, 0.12);
  animation: slideIn 420ms cubic-bezier(0.2, 0.9, 0.3, 1);
  color: #fff;
  min-height: 100px;
  background-image: url('/banner-nseoultower.jpg');
  background-size: cover;
  background-position: center;
  background-repeat: no-repeat;
  display: flex;
  align-items: center;
}
.ad-overlay {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    90deg,
    rgba(2, 6, 23, 0.55) 0%,
    rgba(2, 6, 23, 0.45) 50%,
    rgba(2, 6, 23, 0.65) 100%
  );
  pointer-events: none;
  z-index: 0;
}
.ad-inner {
  position: relative;
  display: flex;
  gap: 18px;
  align-items: center;
  padding: 8px 20px;
  box-sizing: border-box;
  width: 100%;
  z-index: 2;
}
.ad-left {
  flex: 1 1 720px;
  z-index: 2;
  text-shadow: 0 6px 22px rgba(0, 0, 0, 0.5);
}
.sponsored {
  display: inline-block;
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
  font-size: 0.58rem;
  padding: 6px 8px;
  border-radius: 999px;
  margin-bottom: 6px;
  font-weight: 700;
  letter-spacing: 0.2px;
}
.ad-title {
  margin: 2px 0 6px;
  font-size: 1.25rem;
  line-height: 1.05;
  font-weight: 800;
  letter-spacing: -0.4px;
}
.ad-title .accent {
  color: #ffd166;
  text-shadow: 0 6px 22px rgba(255, 209, 102, 0.12);
}
.ad-sub {
  margin: 0 0 6px;
  color: rgba(255, 255, 255, 0.95);
  font-size: 0.8rem;
}
.ad-meta {
  margin: 0 0 10px;
  color: rgba(255, 255, 255, 0.8);
  font-size: 0.82rem;
}

/* 닫기 버튼 (우측 상단) */
.ad-close {
  position: absolute;
  right: 12px;
  top: 10px;
  z-index: 3;
  background: rgba(0, 0, 0, 0.35);
  color: #fff;
  border: none;
  width: 36px;
  height: 36px;
  border-radius: 999px;
  cursor: pointer;
  font-size: 1rem;
}

@keyframes slideIn {
  from {
    transform: translateY(-8px);
    opacity: 0;
  }
  to {
    transform: translateY(0);
    opacity: 1;
  }
}

@media (max-width: 860px) {
  .ad-inner {
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
    padding: 12px;
  }
  .ad-left {
    width: 100%;
  }
  .ad-title {
    font-size: 1.15rem;
  }
  .ad-sub {
    font-size: 0.95rem;
  }
  .ad-meta {
    font-size: 0.8rem;
  }
  .ad-banner {
    min-height: 160px;
  }
}
</style>
