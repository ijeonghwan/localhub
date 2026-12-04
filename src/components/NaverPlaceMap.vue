<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { useLocale } from '@/composables/useLocale.js'
import {
  loadNaverMaps,
  NAVER_MAP_LOADER_ERROR_CODES,
  subscribeNaverMapAuthFailure,
} from '@/services/naverMapLoader.js'
import { isValidSeoulCoordinate } from '@/utils/naverMap.js'

const props = defineProps({
  title: { type: String, required: true },
  lat: { type: [Number, String], required: true },
  lng: { type: [Number, String], required: true },
})

const { locale, t } = useLocale()
const mapContainer = ref(null)
const state = ref('idle')
const clientId = import.meta.env.VITE_NAVER_MAP_CLIENT_ID?.trim() ?? ''

let isMounted = false
let initializationId = 0
let mapsApi = null
let map = null
let marker = null
let unsubscribeAuthFailure = () => {}

function getCoordinates() {
  return {
    lat: Number(props.lat),
    lng: Number(props.lng),
  }
}

function clearMap() {
  marker?.setMap?.(null)

  if (map && mapsApi?.Event?.clearInstanceListeners) {
    mapsApi.Event.clearInstanceListeners(map)
  }

  map?.destroy?.()
  marker = null
  map = null
  mapsApi = null
  mapContainer.value?.replaceChildren()
}

function resolveMapsApi(loadedSdk) {
  if (loadedSdk?.Map) return loadedSdk
  if (loadedSdk?.maps?.Map) return loadedSdk.maps
  return globalThis.window?.naver?.maps ?? null
}

async function initializeMap() {
  const currentInitializationId = ++initializationId
  const coordinates = getCoordinates()

  clearMap()

  if (!isValidSeoulCoordinate(coordinates.lat, coordinates.lng)) {
    state.value = 'unavailable'
    return
  }

  if (!clientId) {
    state.value = 'auth-error'
    return
  }

  state.value = 'loading'
  await nextTick()

  try {
    const loadedSdk = await loadNaverMaps({
      clientId,
      language: locale.value,
    })

    if (!isMounted || currentInitializationId !== initializationId || !mapContainer.value) return

    mapsApi = resolveMapsApi(loadedSdk)
    if (!mapsApi?.Map || !mapsApi?.LatLng || !mapsApi?.Marker) {
      throw new Error('Naver Maps SDK is unavailable')
    }

    const position = new mapsApi.LatLng(coordinates.lat, coordinates.lng)
    const mapOptions = {
      center: position,
      zoom: 16,
      zoomControl: true,
    }

    if (mapsApi.Position?.TOP_RIGHT) {
      mapOptions.zoomControlOptions = { position: mapsApi.Position.TOP_RIGHT }
    }

    map = new mapsApi.Map(mapContainer.value, mapOptions)
    marker = new mapsApi.Marker({
      map,
      position,
      title: props.title,
    })
    state.value = 'ready'
  } catch (error) {
    if (isMounted && currentInitializationId === initializationId) {
      clearMap()
      state.value =
        error?.code === NAVER_MAP_LOADER_ERROR_CODES.authenticationFailed ||
        error?.code === NAVER_MAP_LOADER_ERROR_CODES.missingClientId
          ? 'auth-error'
          : 'unavailable'
    }
  }
}

onMounted(() => {
  isMounted = true
  unsubscribeAuthFailure = subscribeNaverMapAuthFailure(() => {
    if (!isMounted) return
    initializationId += 1
    clearMap()
    state.value = 'auth-error'
  })
  initializeMap()
})

watch([locale, () => props.title, () => props.lat, () => props.lng], () => {
  if (isMounted) initializeMap()
})

onBeforeUnmount(() => {
  isMounted = false
  initializationId += 1
  unsubscribeAuthFailure()
  clearMap()
})
</script>

<template>
  <section
    class="naver-place-map"
    role="region"
    :aria-label="t('map.ariaLabel', { title })"
    :aria-busy="state === 'loading'"
  >
    <div ref="mapContainer" class="map-canvas"></div>

    <div v-if="state !== 'ready'" class="map-state">
      <p v-if="state === 'loading' || state === 'idle'" role="status">
        {{ t('map.loading') }}
      </p>
      <p v-else-if="state === 'auth-error'" role="alert">
        {{ t('map.authError') }}
      </p>
      <p v-else role="alert">
        {{ t('map.unavailable') }}
      </p>
      <button
        v-if="state === 'unavailable'"
        type="button"
        class="retry-button"
        @click="initializeMap"
      >
        {{ t('map.retry') }}
      </button>
    </div>
  </section>
</template>

<style scoped>
.naver-place-map {
  position: relative;
  min-height: 240px;
  overflow: hidden;
  border: 1px solid #e1e5eb;
  border-radius: 12px;
  background: #f2f4f7;
}

.map-canvas {
  width: 100%;
  min-height: 240px;
}

.map-state {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 24px;
  background: #f2f4f7;
  color: #596579;
  text-align: center;
}

.map-state p {
  margin: 0;
  font-size: 0.9rem;
  line-height: 1.6;
}

.retry-button {
  min-height: 40px;
  padding: 0 14px;
  border: 1px solid #1a56db;
  border-radius: 8px;
  background: #fff;
  color: #1a56db;
  font: inherit;
  font-size: 0.85rem;
  font-weight: 700;
  cursor: pointer;
}

.retry-button:focus-visible {
  outline: 3px solid rgba(26, 86, 219, 0.3);
  outline-offset: 2px;
}

@media (max-width: 560px) {
  .naver-place-map,
  .map-canvas {
    min-height: 210px;
  }
}
</style>
