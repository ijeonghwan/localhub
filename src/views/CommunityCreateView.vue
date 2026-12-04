<script setup>
import { reactive } from 'vue'
import { useRouter } from 'vue-router'
import { useCommunityPosts } from '@/composables/useCommunityPosts.js'

const router = useRouter()
const { createPost, initializeCommunityPosts } = useCommunityPosts()

initializeCommunityPosts()

const form = reactive({
  title: '',
  content: '',
  password: '',
  tagsInput: '',
})

async function handleSubmit() {
  if (!form.title.trim() || !form.content.trim() || !form.password.trim()) {
    alert('제목, 내용, 비밀번호를 모두 입력해주세요.')
    return
  }

  try {
    await createPost({
      title: form.title,
      content: form.content,
      password: form.password,
      tagsInput: form.tagsInput,
    })
  } catch (err) {
    alert(err instanceof Error ? err.message : '게시글을 등록하지 못했습니다.')
    return
  }

  alert('게시글이 등록되었습니다.')
  router.push('/community')
}

function handleCancel() {
  router.go(-1)
}
</script>

<template>
  <section class="form-shell">
    <header class="page-header">
      <div>
        <p class="eyebrow">게시글 등록</p>
        <h1>새 글 작성</h1>
      </div>
    </header>

    <form class="card" @submit.prevent="handleSubmit">
      <label>
        제목
        <input v-model="form.title" placeholder="제목을 입력하세요" />
      </label>

      <label>
        내용
        <textarea v-model="form.content" rows="7" placeholder="내용을 입력하세요" />
      </label>

      <label>
        태그
        <input v-model="form.tagsInput" placeholder="예: 추천, 맛집" />
      </label>

      <label>
        비밀번호
        <input v-model="form.password" type="password" placeholder="수정·삭제용 비밀번호" />
      </label>

      <div class="button-row">
        <button class="primary-button" type="submit">등록</button>
        <button class="ghost-button" type="button" @click="handleCancel">취소</button>
      </div>
    </form>
  </section>
</template>

<style scoped>
.form-shell {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}

.eyebrow {
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--primary);
  margin: 0 0 6px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.card {
  background: #fff;
  border: 1px solid #e9eef9;
  border-radius: 20px;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

label {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-weight: 600;
  color: #334155;
}

input,
textarea {
  border: 1px solid #dfe7ff;
  border-radius: 12px;
  padding: 10px 12px;
}

.button-row {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 4px;
}

.primary-button,
.ghost-button {
  border: 1px solid #dfe7ff;
  border-radius: 8px;
  padding: 10px 16px;
  cursor: pointer;
  font-weight: 600;
  min-width: 88px;
}

.primary-button {
  background: var(--gradient-primary);
  color: #fff;
  box-shadow: var(--shadow-button);
}

.ghost-button {
  background: rgba(79, 70, 229, 0.1);
  color: var(--primary);
}
</style>
