import { ref } from 'vue'

/**
 * 장소 또는 축제 상세 드로어의 선택 상태를 관리한다.
 * DOM 렌더링과 포커스 제어는 UI 컴포넌트에 맡기고 선택 항목만 보관한다.
 *
 * @returns {{
 *   selectedItem: import('vue').Ref<(import('@/types/types.js').NormalizedPlace & { category?: string })|import('@/types/types.js').NormalizedFestival|null>,
 *   openDetail: (item: (import('@/types/types.js').NormalizedPlace & { category?: string })|import('@/types/types.js').NormalizedFestival) => void,
 *   closeDetail: () => void,
 * }} 상세 드로어 상태와 제어 함수
 */
export function useDetailDrawer() {
  const selectedItem = ref(null)

  function openDetail(item) {
    selectedItem.value = item
  }

  function closeDetail() {
    selectedItem.value = null
  }

  return { selectedItem, openDetail, closeDetail }
}
